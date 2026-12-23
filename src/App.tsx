import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { FlowAuditView } from './components/FlowAuditView';
import { Header } from './components/Header';
import { MapDrawer } from './components/MapDrawer';
import { NodeInspector } from './components/NodeInspector';
import { SpineCanvas } from './components/SpineCanvas';
import { StoryModeOverlay } from './components/StoryModeOverlay';
import { SubProcessModal } from './components/SubProcessModal';
import { getThemeById } from './store/themes';
import { useMeridianStore } from './store/useMeridianStore';
import {
  NodeLane,
  PortSide,
  ProcessEdge,
  ProcessMap,
  ProcessNode,
  SelectionTarget,
  ShapeKind,
} from './types/process';
import { analyseProcessMap, formatCurrencyGbp, formatMinutes } from './utils/analytics';
import {
  isTauriDesktop,
  pickWorkflowFile,
  readBrowserFileAsBytes,
  wireDesktopFileOpen,
} from './utils/desktopFile';
import { applyCalibratedTimingsToMap } from './utils/eventLog';
import {
  exportMapAsExecutiveHtml,
  exportMapAsJson,
  exportMapAsMarkdown,
  exportMapAsPng,
  exportMapAsSvg,
  exportWorkspaceAsJson,
  parseImportedMapsJson,
} from './utils/exporters';
import {
  buildPreDragNodesSnapshot,
  inferLaneFromX,
  tidyNodesToSpine,
} from './utils/geometry';
import { buildOfflineMcpConfigSnippet } from './utils/mcpConfig';
import {
  SUBPROCESS_NODE_DIMENSIONS,
  createStarterSubProcessMap,
} from './utils/subprocess';
import {
  exportMapAsBpmnXml,
  exportMapAsMermaid,
  parseBpmnXml,
  parseMermaidFlowchart,
  parseVsdxArrayBuffer,
} from './utils/interchange';

const CompareStudioView = React.lazy(() =>
  import('./components/CompareStudioView').then((m) => ({ default: m.CompareStudioView }))
);
const CsvCalibrationModal = React.lazy(() =>
  import('./components/CsvCalibrationModal').then((m) => ({ default: m.CsvCalibrationModal }))
);
const FrictionHooksModal = React.lazy(() =>
  import('./components/FrictionHooksModal').then((m) => ({ default: m.FrictionHooksModal }))
);
const ThemeStudioModal = React.lazy(() =>
  import('./components/ThemeStudioModal').then((m) => ({ default: m.ThemeStudioModal }))
);

const COALESCE_NODE_TEXT_FIELDS = new Set([
  'stepCode',
  'title',
  'description',
  'owner',
  'duration',
  'frictionNote',
  'touchMinutes',
  'waitMinutes',
  'hourlyRateGbp',
]);

const COALESCE_MAP_TEXT_FIELDS = new Set([
  'code',
  'title',
  'category',
  'description',
  'monthlyVolume',
  'reviewerName',
  'reviewNote',
]);

function createUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const App: React.FC = () => {
  const [selection, setSelectionState] = useState<SelectionTarget>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [vaultSide, setVaultSide] = useState<'left' | 'right' | null>(null);
  const [mapInspectorSide, setMapInspectorSide] = useState<'left' | 'right'>('left');
  const [isThemeStudioOpen, setIsThemeStudioOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [isIssueHooksOpen, setIsIssueHooksOpen] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [storyNodeId, setStoryNodeId] = useState<string | null>(null);
  const [storyBottlenecksOnly, setStoryBottlenecksOnly] = useState(false);
  const [drillStack, setDrillStack] = useState<string[]>([]);
  const [floatingSubModal, setFloatingSubModal] = useState<{
    parentMapId: string;
    nodeId: string;
  } | null>(null);

  const toastTimerRef = React.useRef<number | null>(null);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const {
    maps,
    activeMap,
    activeMapId,
    viewState,
    setViewState,
    customThemes,
    setCustomThemes,
    canUndo,
    canRedo,
    isSyncBridgeActive,
    mutateMapById,
    mutateActiveMap,
    pushSnapshot,
    flushHistoryCoalescing,
    undoForMap,
    redoForMap,
    undo: handleUndo,
    redo: handleRedo,
    selectMap,
    addMaps,
    deleteMap,
    resetToSampleMaps,
  } = useMeridianStore({
    onError: (msg) => showToast(msg, true),
    onNotice: (msg) => showToast(msg, false),
  });

  const setSelection = useCallback(
    (next: SelectionTarget, openInspector?: boolean) => {
      flushHistoryCoalescing();
      setSelectionState(next);
      if (next === null) {
        setIsInspectorOpen(false);
      } else if (openInspector !== undefined) {
        setIsInspectorOpen(openInspector);
      } else if (next.kind === 'map' || next.kind === 'edge') {
        setIsInspectorOpen(true);
      }
    },
    [flushHistoryCoalescing]
  );

  const baselineMap = useMemo(
    () =>
      activeMap.baselineMapId
        ? maps.find((m) => m.id === activeMap.baselineMapId && m.id !== activeMap.id) ?? null
        : null,
    [maps, activeMap.baselineMapId, activeMap.id]
  );

  const isMapApproved = (activeMap.reviewStatus ?? 'draft') === 'approved';

  const mapAnalytics = useMemo(() => analyseProcessMap(activeMap, maps), [activeMap, maps]);

  const spotlightMetrics = useMemo(() => {
    const metrics = new Map<string, string>();
    mapAnalytics.perNode.forEach((m, id) => {
      const parts: string[] = [];
      if (m.waitMinutes > 0) parts.push(`+${formatMinutes(m.waitMinutes)} wait`);
      if (m.annualFrictionCostGbp > 0) {
        parts.push(`${formatCurrencyGbp(m.annualFrictionCostGbp, true)}/yr`);
      }
      if (parts.length > 0) {
        metrics.set(id, parts.join(' · '));
      }
    });
    return metrics;
  }, [mapAnalytics]);

  const effectiveStoryNodeId = useMemo(() => {
    if (viewState.workspaceTab !== 'story') return null;
    if (storyNodeId && activeMap.nodes.some((n) => n.id === storyNodeId)) {
      return storyNodeId;
    }
    return mapAnalytics.orderedNodes[0]?.id ?? activeMap.nodes[0]?.id ?? null;
  }, [viewState.workspaceTab, storyNodeId, activeMap.nodes, mapAnalytics.orderedNodes]);

  useEffect(() => {
    const preset = getThemeById(viewState.themeId, customThemes);
    const root = document.documentElement;
    root.style.colorScheme = preset.mode;
    Object.entries(preset.tokens).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', preset.tokens['--plx-surface']);
    }
  }, [viewState.themeId, customThemes]);

  const handleSelectMap = (mapId: string) => {
    setDrillStack([]);
    setFloatingSubModal(null);
    selectMap(mapId);
    setSelection(null);
  };

  const drillBreadcrumbs = useMemo(
    () =>
      drillStack
        .map((id) => maps.find((m) => m.id === id))
        .filter((m): m is ProcessMap => Boolean(m))
        .map((m) => ({ id: m.id, code: m.code, title: m.title })),
    [drillStack, maps]
  );

  const handleDrillIntoMap = (childMapId: string, sourceParentId?: string) => {
    const child = maps.find((m) => m.id === childMapId);
    if (!child) return;
    const baseParentId = sourceParentId ?? activeMap.id;
    setFloatingSubModal(null);
    setDrillStack((prev) => {
      const idx = prev.indexOf(childMapId);
      if (idx >= 0) return prev.slice(0, idx);
      return prev[prev.length - 1] === baseParentId ? prev : [...prev, baseParentId];
    });
    selectMap(childMapId);
    setSelection(null);
  };

  const handleNavigateBreadcrumb = (targetMapId: string) => {
    setFloatingSubModal(null);
    setDrillStack((prev) => {
      const idx = prev.indexOf(targetMapId);
      return idx >= 0 ? prev.slice(0, idx) : [];
    });
    selectMap(targetMapId);
    setSelection(null);
  };

  const handleOpenSubProcessNode = (parentMapId: string, nodeId: string) => {
    const parent = maps.find((m) => m.id === parentMapId);
    const node = parent?.nodes.find((n) => n.id === nodeId);
    if (!parent || !node || node.shape !== 'subprocess') return;

    if (!node.subProcessMapId || !maps.some((m) => m.id === node.subProcessMapId)) {
      const starter = createStarterSubProcessMap(parent, maps, node.title || 'Nested Sub-Process');
      addMaps([starter]);
      mutateMapById(parent.id, (current) => ({
        ...current,
        nodes: current.nodes.map((n) =>
          n.id === nodeId ? { ...n, subProcessMapId: starter.id } : n
        ),
      }));
    }
    setFloatingSubModal({ parentMapId: parent.id, nodeId });
  };

  const handleCreateLinkedSubProcessForMap = (targetMapId: string, nodeId: string) => {
    const targetMap = maps.find((m) => m.id === targetMapId);
    const node = targetMap?.nodes.find((n) => n.id === nodeId);
    if (!targetMap || !node) return;
    const starter = createStarterSubProcessMap(
      targetMap,
      maps,
      node.title && node.title !== 'New Task Stage' ? node.title : 'Nested Sub-Process'
    );
    addMaps([starter]);
    mutateMapById(targetMap.id, (current) => ({
      ...current,
      nodes: current.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              shape: 'subprocess',
              ...SUBPROCESS_NODE_DIMENSIONS,
              subProcessMapId: starter.id,
            }
          : n
      ),
    }));
    showToast(`Linked ${starter.code} to ${node.title}`);
  };

  const handleCreateLinkedSubProcessForNode = (nodeId: string) => {
    handleCreateLinkedSubProcessForMap(activeMap.id, nodeId);
  };

  const handleCreateMap = () => {
    const nextNumber = String(maps.length + 1).padStart(2, '0');
    const created: ProcessMap = {
      id: createUid('map'),
      code: `MAP-${nextNumber}`,
      title: 'Untitled Process Flow',
      category: 'Operations',
      description: 'Vertical Meridian river flow.',
      flowDirection: 'bottom-to-top',
      updatedAt: new Date().toISOString(),
      nodes: [
        {
          id: createUid('n'),
          shape: 'terminal',
          eventRole: 'start',
          eventTrigger: 'none',
          lane: 'spine',
          x: 0,
          y: 52,
          width: 68,
          height: 68,
          stepCode: 'A',
          title: 'Initiation Trigger',
          description: 'Workflow start condition.',
          owner: 'Initiator',
          systems: [],
          duration: 'Trigger',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: createUid('n'),
          shape: 'action',
          taskKind: 'manual',
          lane: 'internal',
          x: 285,
          y: 164,
          width: 296,
          height: 76,
          stepCode: '01',
          title: 'Internal Intake Action',
          description: 'Drag left for External or right for Internal.',
          owner: 'Internal Owner',
          systems: ['Portal'],
          duration: '15 mins',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: createUid('n'),
          shape: 'terminal',
          eventRole: 'end',
          eventTrigger: 'none',
          lane: 'spine',
          x: 0,
          y: 280,
          width: 68,
          height: 68,
          stepCode: 'B',
          title: 'Completion Outcome',
          description: 'Final verified state.',
          owner: 'Process Owner',
          systems: [],
          duration: 'Outcome',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [],
    };
    created.edges = [
      {
        id: createUid('e'),
        sourceId: created.nodes[0].id,
        sourcePort: 'bottom',
        targetId: created.nodes[1].id,
        targetPort: 'top',
        portMode: 'auto',
        label: 'Initiate',
        style: 'solid',
      },
      {
        id: createUid('e'),
        sourceId: created.nodes[1].id,
        sourcePort: 'bottom',
        targetId: created.nodes[2].id,
        targetPort: 'top',
        portMode: 'auto',
        label: 'Complete',
        style: 'solid',
      },
    ];

    addMaps([created], created.id);
    setMapInspectorSide(vaultSide ?? 'left');
    setSelection({ kind: 'map' });
    setVaultSide(null);
    showToast(`Created ${created.code}`);
  };

  const handleDuplicateMap = (mapId: string) => {
    const source = maps.find((m) => m.id === mapId);
    if (!source) return;
    const idMap = new Map<string, string>();
    const nodes = source.nodes.map((n) => {
      const nextId = createUid('n');
      idMap.set(n.id, nextId);
      return { ...n, id: nextId, systems: [...n.systems] };
    });
    const edges = source.edges.map((e) => ({
      ...e,
      id: createUid('e'),
      sourceId: idMap.get(e.sourceId) ?? e.sourceId,
      targetId: idMap.get(e.targetId) ?? e.targetId,
    }));
    const copy: ProcessMap = {
      ...source,
      id: createUid('map'),
      code: `${source.code}-COPY`,
      title: `${source.title} (Copy)`,
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
    };
    addMaps([copy], copy.id);
    showToast(`Duplicated ${source.code}`);
  };

  const handleCreateToBeVariant = (sourceMapId: string) => {
    const source = maps.find((m) => m.id === sourceMapId);
    if (!source) return;
    const idMap = new Map<string, string>();
    const nodes = source.nodes.map((n) => {
      const nextId = createUid('n');
      idMap.set(n.id, nextId);
      return {
        ...n,
        id: nextId,
        originNodeId: n.id,
        systems: [...n.systems],
      };
    });
    const edges = source.edges.map((e) => ({
      ...e,
      id: createUid('e'),
      sourceId: idMap.get(e.sourceId) ?? e.sourceId,
      targetId: idMap.get(e.targetId) ?? e.targetId,
    }));
    const variant: ProcessMap = {
      ...source,
      id: createUid('map'),
      code: `${source.code}-TOBE`,
      title: `${source.title} (To-Be)`,
      baselineMapId: source.id,
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
    };
    addMaps([variant], variant.id);
    setViewState((prev) => ({ ...prev, workspaceTab: 'compare' }));
    setSelection(null);
    setVaultSide(null);
    showToast(`Created To-Be scenario from ${source.code}`);
  };

  const handleDeleteMap = (mapId: string) => {
    if (!deleteMap(mapId)) return;
    if (activeMapId === mapId) {
      setSelection(null);
    }
    showToast('Process map deleted');
  };

  const handleResetSamples = () => {
    resetToSampleMaps();
    setSelection(null);
    showToast('Sample workflows restored');
  };

  const handleAddShapeToMap = (targetMapId: string, shape: ShapeKind) => {
    const targetMap = maps.find((m) => m.id === targetMapId);
    if (!targetMap) return;
    if ((targetMap.reviewStatus ?? 'draft') === 'approved') {
      showToast('Workflow is Approved — click "Re-open as Draft" to edit shapes', true);
      return;
    }
    const stepNum = String(targetMap.nodes.length + 1).padStart(2, '0');
    const lane: NodeLane =
      shape === 'terminal' || shape === 'touchpoint' || shape === 'decision'
        ? 'spine'
        : targetMap.nodes.filter((n) => n.lane === 'internal').length <=
          targetMap.nodes.filter((n) => n.lane === 'external').length
          ? 'internal'
          : 'external';

    const dims =
      shape === 'terminal'
        ? { width: 68, height: 68 }
        : shape === 'decision'
          ? { width: 72, height: 72 }
          : shape === 'document'
            ? { width: 224, height: 66 }
            : shape === 'touchpoint'
              ? { width: 304, height: 74 }
              : shape === 'subprocess'
                ? SUBPROCESS_NODE_DIMENSIONS
                : { width: 296, height: 76 };

    const selectedAnchorId =
      targetMapId === activeMap.id &&
      selection?.kind === 'nodes' &&
      selection.nodeIds.length === 1
        ? selection.nodeIds[0]
        : null;
    const anchorNode = selectedAnchorId
      ? targetMap.nodes.find((n) => n.id === selectedAnchorId)
      : [...targetMap.nodes].sort((a, b) => a.y - b.y).slice(-1)[0];

    const newY = anchorNode ? anchorNode.y + anchorNode.height + 36 : 120;
    let linkedSubMapId: string | undefined;
    if (shape === 'subprocess') {
      const starter = createStarterSubProcessMap(
        targetMap,
        maps,
        `Sub-Process ${stepNum}`
      );
      linkedSubMapId = starter.id;
      addMaps([starter]);
    }

    const newNode: ProcessNode = {
      id: createUid('n'),
      shape,
      ...(shape === 'terminal'
        ? { eventRole: 'intermediate' as const, eventTrigger: 'none' as const }
        : {}),
      ...(shape === 'decision' ? { gatewayKind: 'xor' as const } : {}),
      ...(shape === 'action' || shape === 'touchpoint' ? { taskKind: 'manual' as const } : {}),
      ...(linkedSubMapId ? { subProcessMapId: linkedSubMapId } : {}),
      lane,
      x: lane === 'external' ? -285 : lane === 'internal' ? 285 : 0,
      y: newY,
      ...dims,
      stepCode: shape === 'terminal' ? 'E' : stepNum,
      title:
        shape === 'decision'
          ? 'Condition?'
          : shape === 'touchpoint'
            ? 'Spine Touchpoint'
            : shape === 'document'
              ? 'Data Artefact'
              : shape === 'terminal'
                ? 'Event Trigger'
                : shape === 'subprocess'
                  ? `Sub-Process ${stepNum}`
                  : 'New Task Stage',
      description: '',
      owner: lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration: shape === 'subprocess' ? '' : '30 mins',
      hasFriction: false,
      frictionSeverity: 'moderate',
      frictionNote: '',
    };

    mutateMapById(targetMapId, (current) => ({
      ...current,
      nodes: [...current.nodes, newNode],
    }));

    if (targetMapId === activeMap.id) {
      setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }));
      setSelection({ kind: 'nodes', nodeIds: [newNode.id] });
    }
  };

  const handleAddShape = (shape: ShapeKind) => {
    handleAddShapeToMap(activeMap.id, shape);
  };

  /**
   * Inserts a new stage directly inline into an existing river edge (A -> B becomes A -> New -> B),
   * nudging downstream nodes gently to preserve spacing.
   */
  const handleInsertIntoEdge = (edgeId: string) => {
    const edge = activeMap.edges.find((e) => e.id === edgeId);
    if (!edge) return;
    const src = activeMap.nodes.find((n) => n.id === edge.sourceId);
    const tgt = activeMap.nodes.find((n) => n.id === edge.targetId);
    if (!src || !tgt) return;

    const midX = Math.round((src.x + tgt.x) / 2);
    const lane = inferLaneFromX(midX);
    const newY = Math.round((src.y + tgt.y) / 2);
    const stepNum = String(activeMap.nodes.length + 1).padStart(2, '0');

    const newNode: ProcessNode = {
      id: createUid('n'),
      shape: lane === 'spine' ? 'touchpoint' : 'action',
      taskKind: 'manual',
      lane,
      x: midX,
      y: newY,
      width: lane === 'spine' ? 304 : 296,
      height: lane === 'spine' ? 74 : 76,
      stepCode: stepNum,
      title: lane === 'spine' ? 'Inserted Touchpoint' : 'Inserted Stage',
      description: '',
      owner: lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration: '15 mins',
      hasFriction: false,
      frictionSeverity: 'moderate',
      frictionNote: '',
    };

    mutateActiveMap((current) => {
      const bumpedNodes = current.nodes.map((n) =>
        n.y >= tgt.y ? { ...n, y: n.y + 160 } : n
      );
      const nextEdges = current.edges.filter((e) => e.id !== edgeId);
      nextEdges.push(
        {
          id: createUid('e'),
          sourceId: src.id,
          sourcePort: edge.sourcePort,
          targetId: newNode.id,
          targetPort: 'top',
          portMode: 'auto',
          label: edge.label,
          style: edge.style,
        },
        {
          id: createUid('e'),
          sourceId: newNode.id,
          sourcePort: 'bottom',
          targetId: tgt.id,
          targetPort: edge.targetPort,
          portMode: 'auto',
          label: '',
          style: 'solid',
        }
      );

      return {
        ...current,
        nodes: [...bumpedNodes, newNode],
        edges: nextEdges,
      };
    });

    setSelection({ kind: 'nodes', nodeIds: [newNode.id] });
    showToast('Stage inserted into flow');
  };

  const handleUpdateNodesTransformForMap = (
    targetMapId: string,
    updates: { id: string; x: number; y: number; lane?: NodeLane }[],
    recordHistory = false,
    historyBaseline?: { id: string; x: number; y: number; lane: NodeLane }[]
  ) => {
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const targetMap = maps.find((m) => m.id === targetMapId);
    if (recordHistory && targetMap) {
      const snapshot: ProcessMap = {
        ...targetMap,
        nodes: buildPreDragNodesSnapshot(targetMap.nodes, historyBaseline ?? []),
      };
      pushSnapshot(targetMap.id, snapshot);
    }
    mutateMapById(
      targetMapId,
      (current) => ({
        ...current,
        nodes: current.nodes.map((n) => {
          const nextPos = updateMap.get(n.id);
          return nextPos
            ? {
                ...n,
                x: nextPos.x,
                y: nextPos.y,
                lane: nextPos.lane ?? n.lane,
              }
            : n;
        }),
      }),
      false
    );
  };

  const handleUpdateNodesTransform = (
    updates: { id: string; x: number; y: number; lane?: NodeLane }[],
    recordHistory = false,
    historyBaseline?: { id: string; x: number; y: number; lane: NodeLane }[]
  ) => {
    handleUpdateNodesTransformForMap(activeMap.id, updates, recordHistory, historyBaseline);
  };

  const inferDefaultEdgeStyle = (
    srcNode: ProcessNode | undefined,
    tgtNode: ProcessNode | undefined
  ): ProcessEdge['style'] => {
    const crossesBoundary =
      srcNode &&
      tgtNode &&
      ((srcNode.lane === 'external' && tgtNode.lane === 'internal') ||
        (srcNode.lane === 'internal' && tgtNode.lane === 'external'));
    const touchesData = srcNode?.shape === 'document' || tgtNode?.shape === 'document';
    return touchesData ? 'association' : crossesBoundary ? 'message' : 'solid';
  };

  const handleCreateEdge = (
    sourceId: string,
    sourcePort: PortSide,
    targetId: string,
    targetPort: PortSide,
    portMode: 'auto' | 'manual' = 'manual'
  ) => {
    const srcNode = activeMap.nodes.find((n) => n.id === sourceId);
    const tgtNode = activeMap.nodes.find((n) => n.id === targetId);
    const autoStyle = inferDefaultEdgeStyle(srcNode, tgtNode);

    const newEdge: ProcessEdge = {
      id: createUid('e'),
      sourceId,
      sourcePort,
      targetId,
      targetPort,
      portMode,
      label: '',
      style: autoStyle,
    };
    mutateActiveMap((current) => ({
      ...current,
      edges: [...current.edges, newEdge],
    }));
    setSelection({ kind: 'edge', edgeId: newEdge.id });
    showToast('Connection wired');
  };

  const handleAlignToSpine = () => {
    mutateActiveMap((current) => ({
      ...current,
      nodes: tidyNodesToSpine(current.nodes, current.edges),
    }));
    showToast('Shapes aligned to Meridian lanes');
  };

  const handleDuplicateNode = (nodeId: string) => {
    const source = activeMap.nodes.find((n) => n.id === nodeId);
    if (!source) return;
    const copy: ProcessNode = {
      ...source,
      id: createUid('n'),
      x: source.x + 28,
      y: source.y + 36,
      title: `${source.title} (Copy)`,
      systems: [...source.systems],
    };
    mutateActiveMap((current) => ({
      ...current,
      nodes: [...current.nodes, copy],
    }));
    setSelection({ kind: 'nodes', nodeIds: [copy.id] });
  };

  const handleDeleteNode = (nodeId: string) => {
    mutateActiveMap((current) => ({
      ...current,
      nodes: current.nodes.filter((n) => n.id !== nodeId),
      edges: current.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId),
    }));
    setSelection(null);
  };

  const handleBatchDeleteNodes = (nodeIds: string[]) => {
    const idSet = new Set(nodeIds);
    mutateActiveMap((current) => ({
      ...current,
      nodes: current.nodes.filter((n) => !idSet.has(n.id)),
      edges: current.edges.filter((e) => !idSet.has(e.sourceId) && !idSet.has(e.targetId)),
    }));
    setSelection(null);
  };

  const importWorkflowBytes = useCallback(
    async (fileName: string, bytes: Uint8Array) => {
      try {
        const lowerName = fileName.toLowerCase();
        let importedRaw: ProcessMap[];
        if (lowerName.endsWith('.vsdx')) {
          const slice = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          importedRaw = [await parseVsdxArrayBuffer(slice as ArrayBuffer, fileName)];
        } else {
          const text = new TextDecoder().decode(bytes);
          if (lowerName.endsWith('.mmd') || lowerName.endsWith('.mermaid')) {
            importedRaw = [parseMermaidFlowchart(text, fileName.replace(/\.(mmd|mermaid)$/i, ''))];
          } else if (lowerName.endsWith('.bpmn') || lowerName.endsWith('.xml')) {
            importedRaw = [parseBpmnXml(text)];
          } else {
            importedRaw = parseImportedMapsJson(text);
          }
        }

        const imported = importedRaw.map((m) => {
          const idMap = new Map<string, string>();
          const nodes = m.nodes.map((n) => {
            const nextId = createUid('n');
            idMap.set(n.id, nextId);
            return { ...n, id: nextId };
          });
          const edges = m.edges.map((e) => ({
            ...e,
            id: createUid('e'),
            sourceId: idMap.get(e.sourceId) ?? e.sourceId,
            targetId: idMap.get(e.targetId) ?? e.targetId,
          }));
          return {
            ...m,
            id: maps.some((existing) => existing.id === m.id) ? createUid('map') : m.id,
            nodes,
            edges,
          };
        });
        addMaps(imported, imported[0].id);
        setSelection(null);
        showToast(`Imported ${imported.length} map${imported.length === 1 ? '' : 's'}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to import workflow file.', true);
      }
    },
    [addMaps, maps, showToast]
  );

  useEffect(() => {
    return wireDesktopFileOpen(({ name, bytes }) => {
      void importWorkflowBytes(name, bytes);
    });
  }, [importWorkflowBytes]);

  const handleImportWorkflowFile = async (file: File) => {
    try {
      const bytes = await readBrowserFileAsBytes(file);
      await importWorkflowBytes(file.name, bytes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to read workflow file.', true);
    }
  };

  const handleDesktopOpenFile = async () => {
    try {
      const picked = await pickWorkflowFile();
      if (picked) {
        await importWorkflowBytes(picked.name, picked.bytes);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open workflow file.', true);
    }
  };

  const handleExportPng = async () => {
    setIsExportingPng(true);
    try {
      await exportMapAsPng(
        activeMap,
        viewState.themeId,
        viewState.frictionSpotlight,
        viewState.edgeRouting,
        customThemes,
        maps
      );
      showToast('PNG diagram exported');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PNG export failed.', true);
    } finally {
      setIsExportingPng(false);
    }
  };

  const frictionCount = activeMap.nodes.filter((n) => n.hasFriction).length;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--plx-bg)] text-[var(--plx-text)]">
      <Header
        activeMap={activeMap}
        mapCount={maps.length}
        viewState={viewState}
        frictionCount={frictionCount}
        isExportingPng={isExportingPng}
        canUndo={canUndo}
        canRedo={canRedo}
        isSyncBridgeActive={isSyncBridgeActive}
        onUndo={handleUndo}
        onRedo={handleRedo}
        drillBreadcrumbs={drillBreadcrumbs}
        onNavigateBreadcrumb={handleNavigateBreadcrumb}
        onOpenVault={(side = 'right') =>
          setVaultSide((prev) => (prev === side ? null : side))
        }
        onSetWorkspaceTab={(workspaceTab) =>
          setViewState((prev) => ({ ...prev, workspaceTab }))
        }
        onAddShape={handleAddShape}
        onToggleFlowDirection={() =>
          mutateActiveMap((current) => ({
            ...current,
            flowDirection:
              current.flowDirection === 'bottom-to-top' ? 'top-to-bottom' : 'bottom-to-top',
          }))
        }
        onToggleEdgeRouting={() =>
          setViewState((prev) => ({
            ...prev,
            edgeRouting: prev.edgeRouting === 'orthogonal' ? 'river' : 'orthogonal',
          }))
        }
        onToggleFlowPulses={() =>
          setViewState((prev) => ({ ...prev, showFlowPulses: !prev.showFlowPulses }))
        }
        onToggleFrictionSpotlight={() =>
          setViewState((prev) => ({ ...prev, frictionSpotlight: !prev.frictionSpotlight }))
        }
        onToggleMagneticSnap={() =>
          setViewState((prev) => ({ ...prev, magneticSnap: !prev.magneticSnap }))
        }
        onAlignToSpine={handleAlignToSpine}
        onOpenThemeStudio={() => setIsThemeStudioOpen(true)}
        onOpenMapInspector={() => {
          setMapInspectorSide('left');
          setSelection({ kind: 'map' });
        }}
        onExportExecutiveHtml={() => {
          exportMapAsExecutiveHtml(
            activeMap,
            viewState.themeId,
            viewState.frictionSpotlight,
            viewState.edgeRouting,
            customThemes,
            baselineMap,
            maps
          );
          showToast('Executive HTML pack exported');
        }}
        onExportPng={handleExportPng}
        onExportSvg={() => {
          exportMapAsSvg(
            activeMap,
            viewState.themeId,
            viewState.frictionSpotlight,
            viewState.edgeRouting,
            customThemes,
            maps
          );
          showToast('SVG blueprint exported');
        }}
        onExportMermaid={() => {
          exportMapAsMermaid(activeMap, maps);
          showToast('Mermaid flowchart exported');
        }}
        onExportBpmn={() => {
          exportMapAsBpmnXml(activeMap, maps);
          showToast('BPMN 2.0 XML exported');
        }}
        onExportMarkdown={() => {
          exportMapAsMarkdown(activeMap, maps);
          showToast('Markdown specification exported');
        }}
        onExportJsonMap={() => {
          exportMapAsJson(activeMap);
          showToast('JSON map exported');
        }}
        onExportJsonWorkspace={() => {
          exportWorkspaceAsJson(maps);
          showToast('Workspace bundle exported');
        }}
        onImportWorkflowFile={handleImportWorkflowFile}
        onTriggerDesktopOpen={isTauriDesktop() ? handleDesktopOpenFile : undefined}
        onOpenCsvCalibration={() => setIsCsvModalOpen(true)}
        onCopyMcpConfig={() => {
          const snippet = buildOfflineMcpConfigSnippet();
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(snippet).catch(() => {});
          }
          showToast('Copied offline Meridian MCP server config');
        }}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {viewState.workspaceTab === 'compare' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-xs tabular-nums-mono text-[var(--plx-text-muted)]">
                Loading As-Is / To-Be Studio…
              </div>
            }
          >
            <CompareStudioView
              activeMap={activeMap}
              maps={maps}
              viewState={viewState}
              themeMode={getThemeById(viewState.themeId, customThemes).mode}
              selection={selection}
              spotlightMetrics={spotlightMetrics}
              onSelect={setSelection}
              onCreateToBeVariant={handleCreateToBeVariant}
              onLinkBaselineMap={(baselineMapId) =>
                mutateActiveMap((current) => ({ ...current, baselineMapId }))
              }
              onUpdateNodesTransform={handleUpdateNodesTransform}
              onCreateEdge={handleCreateEdge}
              onInsertIntoEdge={handleInsertIntoEdge}
              onRenameNode={(nodeId, title) =>
                mutateActiveMap((current) => ({
                  ...current,
                  nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, title } : n)),
                }))
              }
              onToggleFriction={(nodeId) =>
                mutateActiveMap((current) => ({
                  ...current,
                  nodes: current.nodes.map((n) =>
                    n.id === nodeId ? { ...n, hasFriction: !n.hasFriction } : n
                  ),
                }))
              }
              onDuplicateNode={handleDuplicateNode}
              onDeleteNode={handleDeleteNode}
              onBatchDeleteNodes={handleBatchDeleteNodes}
              onDeleteEdge={(edgeId) => {
                mutateActiveMap((current) => ({
                  ...current,
                  edges: current.edges.filter((e) => e.id !== edgeId),
                }));
                setSelection(null);
              }}
              onToggleFrictionSpotlight={() =>
                setViewState((prev) => ({
                  ...prev,
                  frictionSpotlight: !prev.frictionSpotlight,
                }))
              }
              onZoomChange={(zoom) => setViewState((prev) => ({ ...prev, zoom }))}
              onUndo={handleUndo}
              onRedo={handleRedo}
            />
          </Suspense>
        ) : viewState.workspaceTab === 'audit' ? (
          <FlowAuditView
            map={activeMap}
            allMaps={maps}
            baselineMap={baselineMap}
            onInspectNode={(nodeId) => {
              setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }));
              setSelection({ kind: 'nodes', nodeIds: [nodeId] }, true);
            }}
            onOpenSubProcessMap={(childMapId) => handleDrillIntoMap(childMapId)}
            onToggleFriction={(nodeId) =>
              mutateActiveMap((current) => ({
                ...current,
                nodes: current.nodes.map((n) =>
                  n.id === nodeId ? { ...n, hasFriction: !n.hasFriction } : n
                ),
              }))
            }
            onUpdateMonthlyVolume={(monthlyVolume) =>
              mutateActiveMap(
                (current) => ({ ...current, monthlyVolume }),
                { coalesceKey: `map:${activeMap.id}:volume` }
              )
            }
            onOpenCompare={() =>
              setViewState((prev) => ({ ...prev, workspaceTab: 'compare' }))
            }
            onOpenCsvCalibration={() => setIsCsvModalOpen(true)}
            onOpenIssueHooks={() => setIsIssueHooksOpen(true)}
          />
        ) : (
          <SpineCanvas
            map={activeMap}
            allMaps={maps}
            viewState={viewState}
            themeMode={getThemeById(viewState.themeId, customThemes).mode}
            selection={selection}
            readOnly={isMapApproved}
            keyboardDisabled={Boolean(floatingSubModal)}
            inspectorOpen={isInspectorOpen && selection?.kind !== 'map'}
            leftInspectorOpen={
              isInspectorOpen && selection?.kind === 'map' && mapInspectorSide === 'left'
            }
            storyMode={viewState.workspaceTab === 'story'}
            storyActiveNodeId={effectiveStoryNodeId}
            spotlightMetrics={spotlightMetrics}
            onStorySelectNode={setStoryNodeId}
            onOpenSubProcess={(nodeId) => handleOpenSubProcessNode(activeMap.id, nodeId)}
            onInspectNode={(nodeId) => setSelection({ kind: 'nodes', nodeIds: [nodeId] }, true)}
            onSelect={(next) => setSelection(next)}
            onUpdateNodesTransform={handleUpdateNodesTransform}
            onCreateEdge={handleCreateEdge}
            onInsertIntoEdge={handleInsertIntoEdge}
            onRenameNode={(nodeId, title) =>
              mutateActiveMap((current) => ({
                ...current,
                nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, title } : n)),
              }))
            }
            onToggleFriction={(nodeId) =>
              mutateActiveMap((current) => ({
                ...current,
                nodes: current.nodes.map((n) =>
                  n.id === nodeId ? { ...n, hasFriction: !n.hasFriction } : n
                ),
              }))
            }
            onDuplicateNode={handleDuplicateNode}
            onDeleteNode={handleDeleteNode}
            onBatchDeleteNodes={handleBatchDeleteNodes}
            onDeleteEdge={(edgeId) => {
              mutateActiveMap((current) => ({
                ...current,
                edges: current.edges.filter((e) => e.id !== edgeId),
              }));
              setSelection(null);
            }}
            onToggleFrictionSpotlight={() =>
              setViewState((prev) => ({
                ...prev,
                frictionSpotlight: !prev.frictionSpotlight,
              }))
            }
            onZoomChange={(zoom) => setViewState((prev) => ({ ...prev, zoom }))}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
        )}

        {isMapApproved && viewState.workspaceTab === 'spine' && (
          <div
            data-testid="approved-softlock-banner"
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border bg-[var(--plx-surface)]/95 shadow-xl text-xs backdrop-blur-md"
            style={{ borderColor: 'var(--prism-success)' }}
          >
            <span
              className="tabular-nums-mono text-[10px] tracking-[0.12em] uppercase font-bold"
              style={{ color: 'var(--prism-success)' }}
            >
              ✓ Approved · Read-Only
            </span>
            <button
              type="button"
              onClick={() =>
                mutateActiveMap((current) => ({
                  ...current,
                  reviewStatus: 'draft',
                }))
              }
              className="px-2 py-0.5 rounded-md border border-[var(--plx-border)] text-[11px] font-medium text-[var(--plx-text)] hover:border-[var(--prism-primary)] transition-colors"
            >
              Re-open as Draft
            </button>
          </div>
        )}

        {viewState.workspaceTab === 'story' && (
          <StoryModeOverlay
            map={activeMap}
            allMaps={maps}
            activeNodeId={effectiveStoryNodeId}
            bottlenecksOnly={storyBottlenecksOnly}
            canReturnToParent={drillStack.length > 0}
            onSelectNodeId={setStoryNodeId}
            onToggleBottlenecksOnly={() => setStoryBottlenecksOnly((prev) => !prev)}
            onStepIntoSubProcess={(childMapId) => handleDrillIntoMap(childMapId)}
            onReturnToParent={() => {
              const parentId = drillStack[drillStack.length - 1];
              if (parentId) handleNavigateBreadcrumb(parentId);
            }}
            onExit={() =>
              setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }))
            }
          />
        )}

        {viewState.workspaceTab !== 'story' && isInspectorOpen && (
          <NodeInspector
            map={activeMap}
            allMaps={maps}
            selection={selection}
            mapInspectorSide={mapInspectorSide}
            onClose={() => setIsInspectorOpen(false)}
            onSelect={(next) => setSelection(next, next !== null)}
            onOpenSubProcess={(nodeId) => handleOpenSubProcessNode(activeMap.id, nodeId)}
            onCreateLinkedSubProcess={handleCreateLinkedSubProcessForNode}
            onUpdateMapMeta={(patch) => {
              const keys = Object.keys(patch);
              const isTextOnly =
                keys.length > 0 && keys.every((k) => COALESCE_MAP_TEXT_FIELDS.has(k));
              mutateActiveMap(
                (current) => ({ ...current, ...patch }),
                isTextOnly
                  ? { coalesceKey: `map:${activeMap.id}:meta:${keys.sort().join(',')}` }
                  : true
              );
            }}
            onUpdateNode={(nodeId, patch) => {
              const keys = Object.keys(patch);
              const isTextOnly =
                keys.length > 0 && keys.every((k) => COALESCE_NODE_TEXT_FIELDS.has(k));
              mutateActiveMap(
                (current) => ({
                  ...current,
                  nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
                }),
                isTextOnly
                  ? { coalesceKey: `node:${nodeId}:${keys.sort().join(',')}` }
                  : true
              );
            }}
            onDuplicateNode={handleDuplicateNode}
            onDeleteNode={handleDeleteNode}
            onBatchDeleteNodes={handleBatchDeleteNodes}
            onCreateEdge={(sourceId, targetId) =>
              handleCreateEdge(sourceId, 'bottom', targetId, 'top', 'auto')
            }
            onUpdateEdge={(edgeId, patch) => {
              const keys = Object.keys(patch);
              const isCoalescedEdit =
                keys.length === 1 && (keys[0] === 'label' || keys[0] === 'probabilityPct');
              mutateActiveMap(
                (current) => ({
                  ...current,
                  edges: current.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
                }),
                isCoalescedEdit ? { coalesceKey: `edge:${edgeId}:${keys[0]}` } : true
              );
            }}
            onSwapEdge={(edgeId) =>
              mutateActiveMap((current) => ({
                ...current,
                edges: current.edges.map((e) =>
                  e.id === edgeId
                    ? {
                      ...e,
                      sourceId: e.targetId,
                      sourcePort: e.targetPort,
                      targetId: e.sourceId,
                      targetPort: e.sourcePort,
                    }
                    : e
                ),
              }))
            }
            onFlushHistory={flushHistoryCoalescing}
            onDeleteEdge={(edgeId) => {
              mutateActiveMap((current) => ({
                ...current,
                edges: current.edges.filter((e) => e.id !== edgeId),
              }));
              setSelection(null);
            }}
          />
        )}
      </div>

      <MapDrawer
        isOpen={vaultSide !== null}
        side={vaultSide ?? 'right'}
        maps={maps}
        activeMapId={activeMap.id}
        onClose={() => setVaultSide(null)}
        onSelectMap={handleSelectMap}
        onCreateMap={handleCreateMap}
        onCreateToBeVariant={handleCreateToBeVariant}
        onDuplicateMap={handleDuplicateMap}
        onDeleteMap={handleDeleteMap}
        onResetSamples={handleResetSamples}
      />

      {isThemeStudioOpen && (
        <Suspense fallback={null}>
          <ThemeStudioModal
            isOpen={isThemeStudioOpen}
            activeThemeId={viewState.themeId}
            customThemes={customThemes}
            onSelectTheme={(themeId) => setViewState((prev) => ({ ...prev, themeId }))}
            onSaveCustomTheme={(theme) => {
              setCustomThemes((prev) => {
                const exists = prev.some((t) => t.id === theme.id);
                return exists ? prev.map((t) => (t.id === theme.id ? theme : t)) : [...prev, theme];
              });
              showToast(`Saved custom theme "${theme.name}"`);
            }}
            onDeleteCustomTheme={(themeId) => {
              setCustomThemes((prev) => prev.filter((t) => t.id !== themeId));
              if (viewState.themeId === themeId) {
                setViewState((prev) => ({ ...prev, themeId: 'standard-cosmic' }));
              }
              showToast('Custom theme deleted');
            }}
            onClose={() => setIsThemeStudioOpen(false)}
          />
        </Suspense>
      )}

      {isCsvModalOpen && (
        <Suspense fallback={null}>
          <CsvCalibrationModal
            isOpen={isCsvModalOpen}
            map={activeMap}
            onApplyCalibration={(updates, monthlyVolume) => {
              mutateActiveMap((current) =>
                applyCalibratedTimingsToMap(current, updates, monthlyVolume)
              );
              showToast(`Calibrated ${updates.length} stage timing(s) from CSV`);
            }}
            onClose={() => setIsCsvModalOpen(false)}
          />
        </Suspense>
      )}

      {isIssueHooksOpen && (
        <Suspense fallback={null}>
          <FrictionHooksModal
            isOpen={isIssueHooksOpen}
            map={activeMap}
            onNotify={showToast}
            onClose={() => setIsIssueHooksOpen(false)}
          />
        </Suspense>
      )}

      {viewState.workspaceTab !== 'story' &&
        !isInspectorOpen &&
        selection?.kind === 'nodes' &&
        selection.nodeIds.length > 1 && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed bottom-4 left-4 z-30 flex items-center gap-2.5 px-3 py-1.5 rounded-xl plx-glass border border-[var(--plx-border)] shadow-xl text-xs"
          >
            <span className="tabular-nums-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--prism-primary)]">
              {selection.nodeIds.length} Shapes Selected
            </span>
            <button
              type="button"
              onClick={() => setIsInspectorOpen(true)}
              className="px-2 py-0.5 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-[11px] font-medium text-[var(--plx-text)]"
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => handleBatchDeleteNodes(selection.nodeIds)}
              className="px-2 py-0.5 rounded-md border text-[11px] font-medium"
              style={{
                borderColor: 'var(--prism-danger)',
                color: 'var(--prism-danger)',
              }}
            >
              Delete
            </button>
          </div>
        )}

      {floatingSubModal && (() => {
        const parentMap = maps.find((m) => m.id === floatingSubModal.parentMapId);
        const parentNode = parentMap?.nodes.find((n) => n.id === floatingSubModal.nodeId);
        const childMap = parentNode?.subProcessMapId
          ? maps.find((m) => m.id === parentNode.subProcessMapId)
          : undefined;
        if (!parentMap || !parentNode || !childMap) return null;
        return (
          <SubProcessModal
            parentMap={parentMap}
            parentNode={parentNode}
            childMap={childMap}
            allMaps={maps}
            viewState={viewState}
            themeMode={getThemeById(viewState.themeId, customThemes).mode}
            onClose={() => setFloatingSubModal(null)}
            onDrillDown={(childId) => handleDrillIntoMap(childId, parentMap.id)}
            onOpenNestedSubProcess={handleOpenSubProcessNode}
            onMutateMap={(mapId, updater, recordHistory = true) =>
              mutateMapById(mapId, updater, recordHistory)
            }
            onUpdateNodesTransformForMap={handleUpdateNodesTransformForMap}
            onUndoMap={(mapId) => {
              undoForMap(mapId);
            }}
            onRedoMap={(mapId) => {
              redoForMap(mapId);
            }}
            onAddShapeToMap={handleAddShapeToMap}
            onCreateLinkedSubProcessForMap={handleCreateLinkedSubProcessForMap}
            onFlushHistory={flushHistoryCoalescing}
          />
        );
      })()}

      {toast && (
        <div
          className="fixed bottom-16 right-4 z-50 px-3.5 py-2 rounded-xl border bg-[var(--plx-surface)] shadow-2xl tabular-nums-mono text-xs"
          style={{
            borderColor: toast.isError ? 'var(--prism-danger)' : 'var(--prism-primary)',
            color: toast.isError ? 'var(--prism-danger)' : 'var(--plx-text)',
          }}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default App;
