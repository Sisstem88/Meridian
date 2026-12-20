import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CompareStudioView } from './components/CompareStudioView';
import { CsvCalibrationModal } from './components/CsvCalibrationModal';
import { FlowAuditView } from './components/FlowAuditView';
import { FrictionHooksModal } from './components/FrictionHooksModal';
import { Header } from './components/Header';
import { MapDrawer } from './components/MapDrawer';
import { NodeInspector } from './components/NodeInspector';
import { SpineCanvas } from './components/SpineCanvas';
import { StoryModeOverlay } from './components/StoryModeOverlay';
import { ThemeStudioModal } from './components/ThemeStudioModal';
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
import {
  exportMapAsBpmnXml,
  exportMapAsMermaid,
  parseBpmnXml,
  parseMermaidFlowchart,
  parseVsdxArrayBuffer,
} from './utils/interchange';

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
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [isThemeStudioOpen, setIsThemeStudioOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [isIssueHooksOpen, setIsIssueHooksOpen] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [storyNodeId, setStoryNodeId] = useState<string | null>(null);
  const [storyBottlenecksOnly, setStoryBottlenecksOnly] = useState(false);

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
    mutateActiveMap,
    pushSnapshot,
    flushHistoryCoalescing,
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
    (next: SelectionTarget) => {
      flushHistoryCoalescing();
      setSelectionState(next);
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

  const mapAnalytics = useMemo(() => analyseProcessMap(activeMap), [activeMap]);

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
    selectMap(mapId);
    setSelection(null);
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
    setSelection({ kind: 'map' });
    setIsVaultOpen(false);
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
    setIsVaultOpen(false);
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

  const handleAddShape = (shape: ShapeKind) => {
    if (isMapApproved) {
      showToast('Workflow is Approved — click "Re-open as Draft" to edit shapes', true);
      return;
    }
    const stepNum = String(activeMap.nodes.length + 1).padStart(2, '0');
    const lane: NodeLane =
      shape === 'terminal' || shape === 'touchpoint' || shape === 'decision'
        ? 'spine'
        : activeMap.nodes.filter((n) => n.lane === 'internal').length <=
          activeMap.nodes.filter((n) => n.lane === 'external').length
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
              : { width: 296, height: 76 };

    const selectedAnchorId =
      selection?.kind === 'nodes' && selection.nodeIds.length === 1
        ? selection.nodeIds[0]
        : null;
    const anchorNode = selectedAnchorId
      ? activeMap.nodes.find((n) => n.id === selectedAnchorId)
      : [...activeMap.nodes].sort((a, b) => a.y - b.y).slice(-1)[0];

    const newY = anchorNode ? anchorNode.y + anchorNode.height + 36 : 120;
    const newNode: ProcessNode = {
      id: createUid('n'),
      shape,
      ...(shape === 'terminal'
        ? { eventRole: 'intermediate' as const, eventTrigger: 'none' as const }
        : {}),
      ...(shape === 'decision' ? { gatewayKind: 'xor' as const } : {}),
      ...(shape === 'action' || shape === 'touchpoint' ? { taskKind: 'manual' as const } : {}),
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
                : 'New Task Stage',
      description: '',
      owner: lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration: '30 mins',
      hasFriction: false,
      frictionSeverity: 'moderate',
      frictionNote: '',
    };

    mutateActiveMap((current) => {
      const nextEdges = [...current.edges];
      if (anchorNode) {
        nextEdges.push({
          id: createUid('e'),
          sourceId: anchorNode.id,
          sourcePort: 'bottom',
          targetId: newNode.id,
          targetPort: 'top',
          portMode: 'auto',
          label: '',
          style: inferDefaultEdgeStyle(anchorNode, newNode),
        });
      }
      return {
        ...current,
        nodes: [...current.nodes, newNode],
        edges: nextEdges,
      };
    });
    setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }));
    setSelection({ kind: 'nodes', nodeIds: [newNode.id] });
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

  const handleUpdateNodesTransform = (
    updates: { id: string; x: number; y: number; lane?: NodeLane }[],
    recordHistory = false,
    historyBaseline?: { id: string; x: number; y: number; lane: NodeLane }[]
  ) => {
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    if (recordHistory) {
      const snapshot: ProcessMap = {
        ...activeMap,
        nodes: buildPreDragNodesSnapshot(activeMap.nodes, historyBaseline ?? []),
      };
      pushSnapshot(activeMap.id, snapshot);
    }
    mutateActiveMap(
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

  const handleImportWorkflowFile = async (file: File) => {
    try {
      const lowerName = file.name.toLowerCase();
      let importedRaw: ProcessMap[];
      if (lowerName.endsWith('.vsdx')) {
        importedRaw = [await parseVsdxArrayBuffer(await file.arrayBuffer(), file.name)];
      } else {
        const text = await file.text();
        if (lowerName.endsWith('.mmd') || lowerName.endsWith('.mermaid')) {
          importedRaw = [parseMermaidFlowchart(text, file.name.replace(/\.(mmd|mermaid)$/i, ''))];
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
  };

  const handleExportPng = async () => {
    setIsExportingPng(true);
    try {
      await exportMapAsPng(
        activeMap,
        viewState.themeId,
        viewState.frictionSpotlight,
        viewState.edgeRouting,
        customThemes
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
        onOpenVault={() => setIsVaultOpen((p) => !p)}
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
        onOpenMapInspector={() => setSelection({ kind: 'map' })}
        onExportExecutiveHtml={() => {
          exportMapAsExecutiveHtml(
            activeMap,
            viewState.themeId,
            viewState.frictionSpotlight,
            viewState.edgeRouting,
            customThemes,
            baselineMap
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
            customThemes
          );
          showToast('SVG blueprint exported');
        }}
        onExportMermaid={() => {
          exportMapAsMermaid(activeMap);
          showToast('Mermaid flowchart exported');
        }}
        onExportBpmn={() => {
          exportMapAsBpmnXml(activeMap);
          showToast('BPMN 2.0 XML exported');
        }}
        onExportMarkdown={() => {
          exportMapAsMarkdown(activeMap);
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
        onOpenCsvCalibration={() => setIsCsvModalOpen(true)}
        onCopyMcpConfig={() => {
          const snippet = JSON.stringify(
            {
              mcpServers: {
                meridian: {
                  command: 'node',
                  args: [
                    '/home/james/Projects/Meridian/dist-mcp/meridian-mcp.mjs',
                    '--workspace=/home/james/Projects/Meridian/meridian-workspace.json',
                  ],
                },
              },
            },
            null,
            2
          );
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(snippet).catch(() => {});
          }
          showToast('Copied offline Meridian MCP server config');
        }}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {viewState.workspaceTab === 'compare' ? (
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
        ) : viewState.workspaceTab === 'audit' ? (
          <FlowAuditView
            map={activeMap}
            baselineMap={baselineMap}
            onInspectNode={(nodeId) => {
              setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }));
              setSelection({ kind: 'nodes', nodeIds: [nodeId] });
            }}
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
            viewState={viewState}
            themeMode={getThemeById(viewState.themeId, customThemes).mode}
            selection={selection}
            readOnly={isMapApproved}
            storyMode={viewState.workspaceTab === 'story'}
            storyActiveNodeId={effectiveStoryNodeId}
            spotlightMetrics={spotlightMetrics}
            onStorySelectNode={setStoryNodeId}
            onSelect={setSelection}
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
            activeNodeId={effectiveStoryNodeId}
            bottlenecksOnly={storyBottlenecksOnly}
            onSelectNodeId={setStoryNodeId}
            onToggleBottlenecksOnly={() => setStoryBottlenecksOnly((prev) => !prev)}
            onExit={() =>
              setViewState((prev) => ({ ...prev, workspaceTab: 'spine' }))
            }
          />
        )}

        {viewState.workspaceTab !== 'story' && (
          <NodeInspector
            map={activeMap}
            allMaps={maps}
            selection={selection}
            onClose={() => setSelection(null)}
            onSelect={setSelection}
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
        isOpen={isVaultOpen}
        maps={maps}
        activeMapId={activeMap.id}
        onClose={() => setIsVaultOpen(false)}
        onSelectMap={handleSelectMap}
        onCreateMap={handleCreateMap}
        onCreateToBeVariant={handleCreateToBeVariant}
        onDuplicateMap={handleDuplicateMap}
        onDeleteMap={handleDeleteMap}
        onResetSamples={handleResetSamples}
      />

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

      <FrictionHooksModal
        isOpen={isIssueHooksOpen}
        map={activeMap}
        onNotify={showToast}
        onClose={() => setIsIssueHooksOpen(false)}
      />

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
