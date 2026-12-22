import { ProcessEdge, ProcessMap, ProcessNode } from '../types/process';

export interface SubProcessSummary {
  childMapId: string;
  childMapCode: string;
  childMapTitle: string;
  stepCount: number;
  hasExternal: boolean;
  hasSpine: boolean;
  hasInternal: boolean;
  boundaryCrossings: number;
  systemHops: number;
  frictionCount: number;
  touchMinutes: number;
  waitMinutes: number;
  singleRunCostGbp: number;
  annualCostGbp: number;
  annualFrictionCostGbp: number;
  isMissing: boolean;
  isCycle: boolean;
  isManualOverride: boolean;
  childAnalytics: ProcessAnalytics | null;
}

export interface NodeMetrics {
  touchMinutes: number;
  waitMinutes: number;
  /** Effective execution weight across gateway splits & bounded rework loops */
  executionWeight: number;
  singleRunCostGbp: number;
  annualCostGbp: number;
  annualFrictionCostGbp: number;
  subProcess?: SubProcessSummary;
}

export interface ProcessAnalytics {
  monthlyVolume: number;
  totalTouchMinutes: number;
  totalWaitMinutes: number;
  totalLeadMinutes: number;
  efficiencyPct: number;
  singleRunCostGbp: number;
  singleRunFrictionCostGbp: number;
  monthlyCostGbp: number;
  annualCostGbp: number;
  annualFrictionCostGbp: number;
  annualWaitHours: number;
  boundaryCrossings: number;
  subProcessBoundaryCrossings: number;
  systemHops: number;
  handoffTaxScore: number;
  handoffTaxRating: 'Low' | 'Moderate' | 'High';
  frictionCount: number;
  perNode: Map<string, NodeMetrics>;
  orderedNodes: ProcessNode[];
}

/**
 * Formats minutes into concise UK-English operational time strings.
 */
export function formatMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return '0m';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 8); // 8h working day
  const remHours = hours % 8;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Formats GBP amounts cleanly (e.g. £420 or £18.4k).
 */
export function formatCurrencyGbp(amount: number, compact = false): string {
  const rounded = Math.round(amount);
  if (compact && Math.abs(rounded) >= 10000) {
    return `£${(rounded / 1000).toFixed(1)}k`;
  }
  return `£${rounded.toLocaleString('en-GB')}`;
}

/**
 * Infers fallback minutes from a free-text duration string when numeric fields are omitted.
 */
function inferMinutesFromLabel(label: string): number {
  const lower = (label || '').toLowerCase();
  const numMatch = lower.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 0;
  const val = parseFloat(numMatch[1]);
  if (lower.includes('day')) return val * 480;
  if (lower.includes('hr') || lower.includes('h')) return val * 60;
  if (lower.includes('min') || lower.includes('m')) return val;
  return val;
}

export function getNodeTouchMinutes(node: ProcessNode): number {
  if (typeof node.touchMinutes === 'number' && !Number.isNaN(node.touchMinutes)) {
    return Math.max(0, node.touchMinutes);
  }
  if (node.shape === 'terminal') return 0;
  return Math.min(60, inferMinutesFromLabel(node.duration) || 15);
}

export function getNodeWaitMinutes(node: ProcessNode): number {
  if (typeof node.waitMinutes === 'number' && !Number.isNaN(node.waitMinutes)) {
    return Math.max(0, node.waitMinutes);
  }
  if (node.shape === 'terminal') return 0;
  const total = inferMinutesFromLabel(node.duration);
  const touch = getNodeTouchMinutes(node);
  return Math.max(0, total - touch);
}

export function getNodeHourlyRate(node: ProcessNode): number {
  if (typeof node.hourlyRateGbp === 'number' && !Number.isNaN(node.hourlyRateGbp)) {
    return Math.max(0, node.hourlyRateGbp);
  }
  if (node.shape === 'terminal') return 0;
  if (node.lane === 'external') return 45;
  return 65;
}

/**
 * Resolves edge probability weights (0..1) per outgoing edge of every node.
 * For XOR/OR gateways, unset edges evenly split the remaining unallocated share of 100%.
 * For AND gateways and normal sequential edges, unset edges default to 1.0 (100% execution).
 */
export function resolveOutgoingBranchWeights(
  nodes: ProcessNode[],
  edges: ProcessEdge[]
): Map<string, number> {
  const weights = new Map<string, number>();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const bySource = new Map<string, ProcessEdge[]>();

  for (const edge of edges) {
    if (!nodeById.has(edge.sourceId) || !nodeById.has(edge.targetId)) continue;
    const list = bySource.get(edge.sourceId);
    if (list) list.push(edge);
    else bySource.set(edge.sourceId, [edge]);
  }

  bySource.forEach((outEdges, sourceId) => {
    const src = nodeById.get(sourceId);
    const isProbabilisticGate =
      src?.shape === 'decision' && (src.gatewayKind ?? 'xor') !== 'and';

    if (!isProbabilisticGate || outEdges.length <= 1) {
      outEdges.forEach((e) => {
        const w =
          typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)
            ? Math.max(0, Math.min(100, e.probabilityPct)) / 100
            : 1;
        weights.set(e.id, w);
      });
      return;
    }

    let explicitSum = 0;
    let unsetCount = 0;
    outEdges.forEach((e) => {
      if (typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)) {
        explicitSum += Math.max(0, Math.min(100, e.probabilityPct)) / 100;
      } else {
        unsetCount += 1;
      }
    });

    const remainingShare = Math.max(0, 1 - explicitSum);
    const fallbackShare = unsetCount > 0 ? remainingShare / unsetCount : 0;

    outEdges.forEach((e) => {
      if (typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)) {
        weights.set(e.id, Math.max(0, Math.min(100, e.probabilityPct)) / 100);
      } else {
        weights.set(e.id, fallbackShare);
      }
    });
  });

  return weights;
}

/**
 * Formats an edge pill label, appending resolved branch probability only when
 * explicitly set or when an XOR/OR gateway splits traffic below 100%.
 */
export function formatEdgePillLabel(
  edge: ProcessEdge,
  srcNode: ProcessNode | undefined,
  resolvedWeight: number
): string {
  const pct = Math.round(resolvedWeight * 100);
  const showPct =
    typeof edge.probabilityPct === 'number' ||
    (srcNode?.shape === 'decision' && (srcNode.gatewayKind ?? 'xor') !== 'and' && pct < 100);
  if (!showPct) return edge.label;
  return edge.label ? `${edge.label} · ${pct}%` : `${pct}%`;
}

/**
 * Computes end-to-end Lead Time, Process Efficiency %, Boundary Tax (EXT <-> INT + system hops),
 * branch-aware XOR/OR/AND probabilities + parallel critical-path timing, recursive sub-process
 * roll-ups, and annualised GBP ROI.
 */
export function analyseProcessMap(
  map: ProcessMap,
  allMaps: ProcessMap[] = [],
  visitedMapIds: Set<string> = new Set([map.id])
): ProcessAnalytics {
  const monthlyVolume =
    typeof map.monthlyVolume === 'number' && map.monthlyVolume > 0 ? map.monthlyVolume : 24;
  const workspaceMapById = new Map(allMaps.map((m) => [m.id, m]));

  // Canonical progression runs from Point A (lowest canonical y) to Point B (highest canonical y)
  const orderedNodes = [...map.nodes].sort((a, b) => a.y - b.y);
  const rankIndex = new Map(orderedNodes.map((n, idx) => [n.id, idx]));
  const nodeMap = new Map(map.nodes.map((n) => [n.id, n]));
  const edgeWeights = resolveOutgoingBranchWeights(map.nodes, map.edges);

  // Separate forward progression edges from cycle/rework back-edges
  const forwardOut = new Map<string, ProcessEdge[]>();
  const forwardInCount = new Map<string, number>();
  const reworkBonus = new Map<string, number>();

  orderedNodes.forEach((n) => {
    forwardOut.set(n.id, []);
    forwardInCount.set(n.id, 0);
  });

  for (const edge of map.edges) {
    const sIdx = rankIndex.get(edge.sourceId);
    const tIdx = rankIndex.get(edge.targetId);
    if (sIdx === undefined || tIdx === undefined || edge.sourceId === edge.targetId) continue;

    if (tIdx <= sIdx) {
      // Backward rework / friction loop edge: add bounded single extra pass probability
      const explicitProb =
        typeof edge.probabilityPct === 'number' && !Number.isNaN(edge.probabilityPct)
          ? Math.max(0, Math.min(100, edge.probabilityPct)) / 100
          : edge.style === 'friction'
            ? 0.25
            : 0;
      if (explicitProb > 0) {
        reworkBonus.set(
          edge.targetId,
          Math.min(1, (reworkBonus.get(edge.targetId) ?? 0) + explicitProb)
        );
      }
      continue;
    }

    forwardOut.get(edge.sourceId)!.push(edge);
    forwardInCount.set(edge.targetId, (forwardInCount.get(edge.targetId) ?? 0) + 1);
  }

  // Propagate forward reach probability across ordered DAG
  const forwardReach = new Map<string, number>();
  for (const node of orderedNodes) {
    const isRoot = (forwardInCount.get(node.id) ?? 0) === 0;
    const baseProb = isRoot ? 1 : Math.min(1, forwardReach.get(node.id) ?? 0);
    if (isRoot) forwardReach.set(node.id, 1);

    for (const edge of forwardOut.get(node.id) ?? []) {
      const w = edgeWeights.get(edge.id) ?? 1;
      const contrib = baseProb * w;
      forwardReach.set(
        edge.targetId,
        Math.min(1, (forwardReach.get(edge.targetId) ?? 0) + contrib)
      );
    }
  }

  // Compute AND-parallel overlap time savings (AND gateways run branches simultaneously -> critical-path max)
  const reachMap = new Map<string, Set<string>>();
  for (let i = orderedNodes.length - 1; i >= 0; i--) {
    const n = orderedNodes[i];
    const reachable = new Set<string>([n.id]);
    for (const e of forwardOut.get(n.id) ?? []) {
      const childSet = reachMap.get(e.targetId);
      if (childSet) childSet.forEach((id) => reachable.add(id));
    }
    reachMap.set(n.id, reachable);
  }

  const perNode = new Map<string, NodeMetrics>();
  const nodeBaseTouch = new Map<string, number>();
  const nodeBaseWait = new Map<string, number>();

  let totalTouchMinutes = 0;
  let totalWaitMinutes = 0;
  let singleRunCostGbp = 0;
  let singleRunFrictionCostGbp = 0;
  let annualFrictionCostGbp = 0;
  let frictionCount = 0;
  let subProcessBoundaryCrossings = 0;
  let subProcessSystemHops = 0;

  for (const node of orderedNodes) {
    const execWeight = Math.max(
      0,
      Math.min(2, (forwardReach.get(node.id) ?? 1) + (reworkBonus.get(node.id) ?? 0))
    );

    let subProcess: SubProcessSummary | undefined;
    if (node.shape === 'subprocess') {
      const targetId = node.subProcessMapId ?? '';
      const childMap = targetId ? workspaceMapById.get(targetId) : undefined;
      const isCycle = Boolean(childMap && visitedMapIds.has(childMap.id));
      const isMissing = !childMap;
      const isManualOverride = Boolean(node.subProcessManualOverride);

      let childAnalytics: ProcessAnalytics | null = null;
      let hasExternal = false;
      let hasSpine = false;
      let hasInternal = false;

      if (childMap && !isCycle) {
        const nextVisited = new Set(visitedMapIds);
        nextVisited.add(childMap.id);
        childAnalytics = analyseProcessMap(childMap, allMaps, nextVisited);

        for (const cn of childMap.nodes) {
          if (cn.lane === 'external') hasExternal = true;
          else if (cn.lane === 'internal') hasInternal = true;
          else hasSpine = true;

          const nested = childAnalytics.perNode.get(cn.id)?.subProcess;
          if (nested) {
            if (nested.hasExternal) hasExternal = true;
            if (nested.hasSpine) hasSpine = true;
            if (nested.hasInternal) hasInternal = true;
          }
        }
      }

      const rolledTouch = childAnalytics ? childAnalytics.totalTouchMinutes : 0;
      const rolledWait = childAnalytics ? childAnalytics.totalWaitMinutes : 0;
      const rolledSingleRunCost = childAnalytics ? childAnalytics.singleRunCostGbp : 0;
      const rolledSingleRunFriction = childAnalytics ? childAnalytics.singleRunFrictionCostGbp : 0;

      subProcess = {
        childMapId: targetId,
        childMapCode: childMap?.code ?? 'LINK',
        childMapTitle: childMap?.title ?? (isMissing ? 'Unlinked Sub-Process' : node.title),
        stepCount: childMap?.nodes.length ?? 0,
        hasExternal,
        hasSpine,
        hasInternal,
        boundaryCrossings: childAnalytics?.boundaryCrossings ?? 0,
        systemHops: childAnalytics?.systemHops ?? 0,
        frictionCount: childAnalytics?.frictionCount ?? 0,
        touchMinutes: rolledTouch,
        waitMinutes: rolledWait,
        singleRunCostGbp: rolledSingleRunCost * execWeight,
        annualCostGbp: rolledSingleRunCost * execWeight * monthlyVolume * 12,
        annualFrictionCostGbp: rolledSingleRunFriction * execWeight * monthlyVolume * 12,
        isMissing,
        isCycle,
        isManualOverride,
        childAnalytics,
      };
    }

    const useChildRollup = Boolean(
      subProcess && !subProcess.isMissing && !subProcess.isCycle && !subProcess.isManualOverride
    );

    const touch = useChildRollup ? subProcess!.touchMinutes : getNodeTouchMinutes(node);
    const wait = useChildRollup ? subProcess!.waitMinutes : getNodeWaitMinutes(node);
    nodeBaseTouch.set(node.id, touch);
    nodeBaseWait.set(node.id, wait);

    const rate = getNodeHourlyRate(node);
    const touchCost = useChildRollup
      ? subProcess!.singleRunCostGbp
      : ((touch * execWeight) / 60) * rate;
    const weightedTouch = touch * execWeight;
    const weightedWait = wait * execWeight;

    let nodeSingleRunFriction = 0;
    let nodeFrictionUnits = 0;
    if (useChildRollup && subProcess) {
      if (subProcess.frictionCount > 0) {
        nodeSingleRunFriction =
          (subProcess.childAnalytics?.singleRunFrictionCostGbp ?? 0) * execWeight;
        nodeFrictionUnits = subProcess.frictionCount;
      } else if (node.hasFriction) {
        const dragHours = (weightedWait * 0.25 + weightedTouch * 0.5) / 60;
        nodeSingleRunFriction = touchCost * 0.35 + dragHours * rate;
        nodeFrictionUnits = 1;
      }
      if (execWeight > 0) {
        subProcessBoundaryCrossings += subProcess.boundaryCrossings;
        subProcessSystemHops += subProcess.systemHops;
      }
    } else if (node.hasFriction) {
      const frictionDragHours = (weightedWait * 0.25 + weightedTouch * 0.5) / 60;
      nodeSingleRunFriction = touchCost * 0.35 + frictionDragHours * rate;
      nodeFrictionUnits = 1;
    }

    const nodeAnnualCost = touchCost * monthlyVolume * 12;
    const nodeAnnualFriction = nodeSingleRunFriction * monthlyVolume * 12;

    totalTouchMinutes += weightedTouch;
    totalWaitMinutes += weightedWait;
    singleRunCostGbp += touchCost;
    singleRunFrictionCostGbp += nodeSingleRunFriction;
    if (nodeFrictionUnits > 0) {
      frictionCount += nodeFrictionUnits;
      annualFrictionCostGbp += nodeAnnualFriction;
    }

    perNode.set(node.id, {
      touchMinutes: touch,
      waitMinutes: wait,
      executionWeight: execWeight,
      singleRunCostGbp: touchCost,
      annualCostGbp: nodeAnnualCost,
      annualFrictionCostGbp: nodeAnnualFriction,
      ...(subProcess ? { subProcess } : {}),
    });
  }

  // Deduct simultaneous overlap from AND parallel branches so Lead Time reflects the critical path
  for (const gate of orderedNodes) {
    if (gate.shape !== 'decision' || gate.gatewayKind !== 'and') continue;
    const outEdges = forwardOut.get(gate.id) ?? [];
    if (outEdges.length <= 1) continue;

    // Nodes present exclusively in one branch (before converging at any common join node)
    const branchReachSets = outEdges.map((e) => reachMap.get(e.targetId) ?? new Set<string>());
    const nodeBranchCount = new Map<string, number>();
    branchReachSets.forEach((set) => {
      set.forEach((id) => nodeBranchCount.set(id, (nodeBranchCount.get(id) ?? 0) + 1));
    });

    const gateReach = forwardReach.get(gate.id) ?? 1;
    let sumBranchTouch = 0;
    let sumBranchWait = 0;
    let maxBranchTouch = 0;
    let maxBranchWait = 0;
    let maxBranchTotal = -1;

    outEdges.forEach((edge, idx) => {
      const branchFactor = (edgeWeights.get(edge.id) ?? 1) * gateReach;
      let bTouch = 0;
      let bWait = 0;
      branchReachSets[idx].forEach((nid) => {
        if ((nodeBranchCount.get(nid) ?? 0) === 1) {
          bTouch += (nodeBaseTouch.get(nid) ?? 0) * branchFactor;
          bWait += (nodeBaseWait.get(nid) ?? 0) * branchFactor;
        }
      });
      sumBranchTouch += bTouch;
      sumBranchWait += bWait;
      const bTotal = bTouch + bWait;
      if (bTotal > maxBranchTotal) {
        maxBranchTotal = bTotal;
        maxBranchTouch = bTouch;
        maxBranchWait = bWait;
      }
    });

    totalTouchMinutes = Math.max(0, totalTouchMinutes - Math.max(0, sumBranchTouch - maxBranchTouch));
    totalWaitMinutes = Math.max(0, totalWaitMinutes - Math.max(0, sumBranchWait - maxBranchWait));
  }

  let boundaryCrossings = 0;
  let systemHops = 0;

  for (const edge of map.edges) {
    const src = nodeMap.get(edge.sourceId);
    const tgt = nodeMap.get(edge.targetId);
    if (!src || !tgt) continue;

    // Crosses Meridian directly (EXT <-> INT) or hands across boundary via SPINE
    if (src.lane !== tgt.lane) {
      boundaryCrossings += 1;
    }

    // Count system context switch if connected nodes use disjoint system toolsets
    if (src.systems.length > 0 && tgt.systems.length > 0) {
      const sharesSystem = src.systems.some((s) => tgt.systems.includes(s));
      if (!sharesSystem) {
        systemHops += 1;
      }
    }
  }

  const totalBoundaryCrossings = boundaryCrossings + subProcessBoundaryCrossings;
  const totalSystemHops = systemHops + subProcessSystemHops;
  const totalLeadMinutes = totalTouchMinutes + totalWaitMinutes;
  const efficiencyPct =
    totalLeadMinutes > 0 ? Math.round((totalTouchMinutes / totalLeadMinutes) * 100) : 100;
  const monthlyCostGbp = singleRunCostGbp * monthlyVolume;
  const annualCostGbp = monthlyCostGbp * 12;
  const annualWaitHours = Math.round((totalWaitMinutes * monthlyVolume * 12) / 60);
  const handoffTaxScore = totalBoundaryCrossings + totalSystemHops;
  const handoffTaxRating: 'Low' | 'Moderate' | 'High' =
    handoffTaxScore >= 10 ? 'High' : handoffTaxScore >= 5 ? 'Moderate' : 'Low';

  return {
    monthlyVolume,
    totalTouchMinutes,
    totalWaitMinutes,
    totalLeadMinutes,
    efficiencyPct,
    singleRunCostGbp,
    singleRunFrictionCostGbp,
    monthlyCostGbp,
    annualCostGbp,
    annualFrictionCostGbp,
    annualWaitHours,
    boundaryCrossings: totalBoundaryCrossings,
    subProcessBoundaryCrossings,
    systemHops: totalSystemHops,
    handoffTaxScore,
    handoffTaxRating,
    frictionCount,
    perNode,
    orderedNodes,
  };
}
