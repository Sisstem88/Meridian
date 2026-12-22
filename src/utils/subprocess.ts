import { ProcessMap, ProcessNode } from '../types/process';

export const SUBPROCESS_NODE_DIMENSIONS = {
  width: 304,
  height: 84,
} as const;

function createSubUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Generates a unique SUB-XX code that does not collide with existing maps.
 */
export function generateNextSubProcessCode(maps: ProcessMap[]): string {
  const existingCodes = new Set(maps.map((m) => m.code.toUpperCase()));
  let index = maps.filter((m) => m.code.toUpperCase().startsWith('SUB-')).length + 1;
  while (existingCodes.has(`SUB-${String(index).padStart(2, '0')}`)) {
    index += 1;
  }
  return `SUB-${String(index).padStart(2, '0')}`;
}

/**
 * Scaffolds a clean starter child ProcessMap (Start -> Intake Step -> End)
 * inheriting the parent map's flow direction and category.
 */
export function createStarterSubProcessMap(
  parentMap: ProcessMap,
  existingMaps: ProcessMap[],
  title = 'Nested Sub-Process'
): ProcessMap {
  const code = generateNextSubProcessCode(existingMaps);
  const startId = createSubUid('n');
  const stepId = createSubUid('n');
  const endId = createSubUid('n');

  const nodes: ProcessNode[] = [
    {
      id: startId,
      shape: 'terminal',
      eventRole: 'start',
      eventTrigger: 'none',
      lane: 'spine',
      x: 0,
      y: 52,
      width: 68,
      height: 68,
      stepCode: 'A',
      title: 'Entry Handshake',
      description: 'Sub-process entry from parent workflow.',
      owner: 'Process Trigger',
      systems: [],
      duration: 'Trigger',
      touchMinutes: 0,
      waitMinutes: 0,
      hourlyRateGbp: 0,
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    },
    {
      id: stepId,
      shape: 'action',
      taskKind: 'manual',
      lane: 'spine',
      x: 0,
      y: 164,
      width: 296,
      height: 76,
      stepCode: '01',
      title: 'Core Sub-Process Step',
      description: 'Primary nested activity. Drag left for External or right for Internal.',
      owner: 'Sub-Process Owner',
      systems: [],
      duration: '15 mins',
      touchMinutes: 15,
      waitMinutes: 0,
      hourlyRateGbp: 65,
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    },
    {
      id: endId,
      shape: 'terminal',
      eventRole: 'end',
      eventTrigger: 'none',
      lane: 'spine',
      x: 0,
      y: 280,
      width: 68,
      height: 68,
      stepCode: 'B',
      title: 'Return Outcome',
      description: 'Sub-process completion state returning control to parent.',
      owner: 'Completion State',
      systems: [],
      duration: 'Outcome',
      touchMinutes: 0,
      waitMinutes: 0,
      hourlyRateGbp: 0,
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    },
  ];

  return {
    id: createSubUid('map'),
    code,
    title: title.trim() || 'Nested Sub-Process',
    category: parentMap.category || 'Operations',
    description: `Sub-process linked from ${parentMap.code || parentMap.title}.`,
    flowDirection: parentMap.flowDirection,
    monthlyVolume: parentMap.monthlyVolume ?? 24,
    updatedAt: new Date().toISOString(),
    nodes,
    edges: [
      {
        id: createSubUid('e'),
        sourceId: startId,
        sourcePort: 'bottom',
        targetId: stepId,
        targetPort: 'top',
        portMode: 'auto',
        label: 'Enter',
        style: 'solid',
      },
      {
        id: createSubUid('e'),
        sourceId: stepId,
        sourcePort: 'bottom',
        targetId: endId,
        targetPort: 'top',
        portMode: 'auto',
        label: 'Return',
        style: 'solid',
      },
    ],
  };
}

/**
 * Returns true if linking `candidateChildMapId` inside `parentMapId` would form a cycle.
 */
export function wouldCreateSubProcessCycle(
  parentMapId: string,
  candidateChildMapId: string,
  maps: ProcessMap[]
): boolean {
  if (!candidateChildMapId) return false;
  if (parentMapId === candidateChildMapId) return true;

  const mapById = new Map(maps.map((m) => [m.id, m]));
  const visited = new Set<string>();
  const stack = [candidateChildMapId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === parentMapId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const current = mapById.get(currentId);
    if (!current) continue;
    for (const node of current.nodes) {
      if (node.shape === 'subprocess' && node.subProcessMapId) {
        stack.push(node.subProcessMapId);
      }
    }
  }

  return false;
}

/**
 * Lists all workspace maps that can be safely linked as a sub-process inside `parentMapId`
 * without creating circular references.
 */
export function getAvailableSubProcessTargets(
  parentMapId: string,
  maps: ProcessMap[]
): ProcessMap[] {
  return maps.filter((candidate) => !wouldCreateSubProcessCycle(parentMapId, candidate.id, maps));
}

export interface SubProcessHierarchy {
  childrenByParentId: Map<string, string[]>;
  parentsByChildId: Map<string, string[]>;
  rootMapIds: string[];
}

/**
 * Builds parent <-> child map relationships across all `subprocess` nodes in the workspace
 * for tree grouping in Maps Vault and safe deletion indicators.
 */
export function buildSubProcessHierarchy(maps: ProcessMap[]): SubProcessHierarchy {
  const mapIds = new Set(maps.map((m) => m.id));
  const childrenByParentId = new Map<string, string[]>();
  const parentsByChildId = new Map<string, string[]>();

  for (const map of maps) {
    const seenChildren = new Set<string>();
    const children: string[] = [];

    for (const node of map.nodes) {
      if (node.shape !== 'subprocess' || !node.subProcessMapId) continue;
      if (node.subProcessMapId === map.id || !mapIds.has(node.subProcessMapId)) continue;
      if (seenChildren.has(node.subProcessMapId)) continue;
      seenChildren.add(node.subProcessMapId);
      children.push(node.subProcessMapId);

      const parents = parentsByChildId.get(node.subProcessMapId) ?? [];
      if (!parents.includes(map.id)) {
        parents.push(map.id);
        parentsByChildId.set(node.subProcessMapId, parents);
      }
    }

    if (children.length > 0) {
      childrenByParentId.set(map.id, children);
    }
  }

  const rootMapIds = maps
    .filter((m) => (parentsByChildId.get(m.id)?.length ?? 0) === 0)
    .map((m) => m.id);

  // Ensure pure cycle components still have a visible entry root
  if (rootMapIds.length < maps.length) {
    const reachableFromRoots = new Set<string>();
    const stack = [...rootMapIds];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (reachableFromRoots.has(id)) continue;
      reachableFromRoots.add(id);
      for (const childId of childrenByParentId.get(id) ?? []) {
        stack.push(childId);
      }
    }
    for (const map of maps) {
      if (!reachableFromRoots.has(map.id)) {
        rootMapIds.push(map.id);
        const stack2 = [map.id];
        while (stack2.length > 0) {
          const id = stack2.pop()!;
          if (reachableFromRoots.has(id)) continue;
          reachableFromRoots.add(id);
          for (const childId of childrenByParentId.get(id) ?? []) {
            stack2.push(childId);
          }
        }
      }
    }
  }

  return { childrenByParentId, parentsByChildId, rootMapIds };
}
