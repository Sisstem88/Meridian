import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterVertical,
  ArrowRight,
  CircleDot,
  Diamond,
  FileText,
  GripHorizontal,
  Layers,
  Maximize2,
  Octagon,
  Plus,
  Redo2,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import {
  MeridianViewState,
  NodeLane,
  PortSide,
  ProcessMap,
  ProcessNode,
  SelectionTarget,
  ShapeKind,
} from '../types/process';
import { analyseProcessMap, formatCurrencyGbp, formatMinutes } from '../utils/analytics';
import {
  inferLaneFromX,
  tidyNodesToSpine,
} from '../utils/geometry';
import { NodeInspector } from './NodeInspector';
import { MapMetaPatch } from './inspector/MapSpecInspectorPanel';
import { SpineCanvas } from './SpineCanvas';

export interface SubProcessModalProps {
  parentMap: ProcessMap;
  parentNode: ProcessNode;
  childMap: ProcessMap;
  allMaps: ProcessMap[];
  viewState: MeridianViewState;
  themeMode: 'dark' | 'light';
  onClose: () => void;
  onDrillDown: (childMapId: string) => void;
  onOpenNestedSubProcess: (parentMapId: string, nodeId: string) => void;
  onMutateMap: (
    mapId: string,
    updater: (current: ProcessMap) => ProcessMap,
    recordHistory?: boolean
  ) => void;
  onUpdateNodesTransformForMap: (
    mapId: string,
    updates: { id: string; x: number; y: number; lane?: NodeLane }[],
    recordHistory?: boolean,
    historyBaseline?: { id: string; x: number; y: number; lane: NodeLane }[]
  ) => void;
  onUndoMap: (mapId: string) => void;
  onRedoMap: (mapId: string) => void;
  onAddShapeToMap: (mapId: string, shape: ShapeKind) => void;
  onCreateLinkedSubProcessForMap?: (mapId: string, nodeId: string) => void;
  onFlushHistory?: () => void;
}

function createSubModalUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Floating draggable & resizable sub-canvas window displaying a live editable
 * Meridian Spine for a collapsed Call Activity / Sub-Process without leaving the parent map.
 */
export const SubProcessModal: React.FC<SubProcessModalProps> = ({
  parentMap,
  parentNode,
  childMap,
  allMaps,
  viewState,
  themeMode,
  onClose,
  onDrillDown,
  onOpenNestedSubProcess,
  onMutateMap,
  onUpdateNodesTransformForMap,
  onUndoMap,
  onRedoMap,
  onAddShapeToMap,
  onCreateLinkedSubProcessForMap,
  onFlushHistory,
}) => {
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [subZoom, setSubZoom] = useState(80);
  const [windowOffset, setWindowOffset] = useState({ x: 0, y: 0 });
  const [windowSize, setWindowSize] = useState({ width: 880, height: 580 });
  const dragWindowRef = useRef<{
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    baseOffsetX: number;
    baseOffsetY: number;
    baseWidth: number;
    baseHeight: number;
  } | null>(null);

  useEffect(() => {
    setSelection(null);
    setIsInspectorOpen(false);
  }, [childMap.id]);

  // Close floating sub-process window on Escape when focus is outside form controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      const inInput =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      if (inInput) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isChildApproved = (childMap.reviewStatus ?? 'draft') === 'approved';
  const childAnalytics = useMemo(
    () => analyseProcessMap(childMap, allMaps),
    [childMap, allMaps]
  );

  const handleSelect = (next: SelectionTarget) => {
    setSelection(next);
    if (next === null) {
      setIsInspectorOpen(false);
    } else if (next.kind === 'edge') {
      setIsInspectorOpen(true);
    }
  };

  const handleCreateEdgeInChild = (
    sourceId: string,
    sourcePort: PortSide,
    targetId: string,
    targetPort: PortSide,
    portMode: 'auto' | 'manual' = 'manual'
  ) => {
    const newEdgeId = createSubModalUid('e');
    onMutateMap(childMap.id, (current) => ({
      ...current,
      edges: [
        ...current.edges,
        {
          id: newEdgeId,
          sourceId,
          sourcePort,
          targetId,
          targetPort,
          portMode,
          label: '',
          style: 'solid',
        },
      ],
    }));
    return newEdgeId;
  };

  const handleDuplicateNodeInChild = (nodeId: string) => {
    const src = childMap.nodes.find((n) => n.id === nodeId);
    if (!src) return;
    const copy: ProcessNode = {
      ...src,
      id: createSubModalUid('n'),
      x: src.x + 28,
      y: src.y + 36,
      title: `${src.title} (Copy)`,
      systems: [...src.systems],
    };
    onMutateMap(childMap.id, (current) => ({
      ...current,
      nodes: [...current.nodes, copy],
    }));
    setSelection({ kind: 'nodes', nodeIds: [copy.id] });
  };

  const handleDeleteNodeInChild = (nodeId: string) => {
    onMutateMap(childMap.id, (current) => ({
      ...current,
      nodes: current.nodes.filter((n) => n.id !== nodeId),
      edges: current.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId),
    }));
    setSelection(null);
    setIsInspectorOpen(false);
  };

  const handleBatchDeleteNodesInChild = (nodeIds: string[]) => {
    const idSet = new Set(nodeIds);
    onMutateMap(childMap.id, (current) => ({
      ...current,
      nodes: current.nodes.filter((n) => !idSet.has(n.id)),
      edges: current.edges.filter((e) => !idSet.has(e.sourceId) && !idSet.has(e.targetId)),
    }));
    setSelection(null);
    setIsInspectorOpen(false);
  };

  const handleDeleteEdgeInChild = (edgeId: string) => {
    onMutateMap(childMap.id, (current) => ({
      ...current,
      edges: current.edges.filter((e) => e.id !== edgeId),
    }));
    setSelection(null);
    setIsInspectorOpen(false);
  };

  // Parent incoming/outgoing step context so spatial orientation is preserved
  const parentContext = useMemo(() => {
    const byId = new Map(parentMap.nodes.map((n) => [n.id, n]));
    const incoming = parentMap.edges
      .filter((e) => e.targetId === parentNode.id)
      .map((e) => byId.get(e.sourceId)?.title)
      .filter(Boolean);
    const outgoing = parentMap.edges
      .filter((e) => e.sourceId === parentNode.id)
      .map((e) => byId.get(e.targetId)?.title)
      .filter(Boolean);
    return {
      incoming: incoming.length > 0 ? incoming.slice(0, 2).join(', ') : 'Parent Start',
      outgoing: outgoing.length > 0 ? outgoing.slice(0, 2).join(', ') : 'Parent End',
    };
  }, [parentMap, parentNode.id]);

  const startWindowDrag = (e: React.PointerEvent<HTMLElement>, mode: 'move' | 'resize') => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    dragWindowRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      baseOffsetX: windowOffset.x,
      baseOffsetY: windowOffset.y,
      baseWidth: windowSize.width,
      baseHeight: windowSize.height,
    };

    const onMove = (ev: PointerEvent) => {
      const d = dragWindowRef.current;
      if (!d) return;
      const dx = ev.clientX - d.startClientX;
      const dy = ev.clientY - d.startClientY;
      if (d.mode === 'move') {
        setWindowOffset({ x: d.baseOffsetX + dx, y: d.baseOffsetY + dy });
      } else {
        setWindowSize({
          width: Math.max(540, Math.min(window.innerWidth - 48, d.baseWidth + dx)),
          height: Math.max(400, Math.min(window.innerHeight - 64, d.baseHeight + dy)),
        });
      }
    };
    const onUp = () => {
      dragWindowRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const childViewState: MeridianViewState = useMemo(
    () => ({
      ...viewState,
      workspaceTab: 'spine',
      zoom: subZoom,
    }),
    [viewState, subZoom]
  );

  return (
    <div
      data-testid="subprocess-floating-window"
      className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center p-4"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          width: `min(${windowSize.width}px, calc(100vw - 32px))`,
          height: `min(${windowSize.height}px, calc(100vh - 76px))`,
          transform: `translate3d(${windowOffset.x}px, ${windowOffset.y}px, 0)`,
        }}
        className="pointer-events-auto relative flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl overflow-hidden"
      >
        {/* Draggable Window Header */}
        <div
          onPointerDown={(e) => startWindowDrag(e, 'move')}
          className="shrink-0 px-4 py-2.5 plx-header-strip flex items-center justify-between gap-3 cursor-move select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <GripHorizontal className="w-4 h-4 text-[var(--plx-text-muted)] shrink-0" />
            <Layers className="w-4 h-4 shrink-0" style={{ color: 'var(--prism-primary)' }} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] tabular-nums-mono text-[var(--plx-text-muted)] truncate">
                <span>{parentMap.code || 'PARENT'}</span>
                <span>›</span>
                <span style={{ color: 'var(--prism-primary)' }}>{childMap.code || 'SUB'}</span>
                <span className="hidden sm:inline opacity-65">
                  · From {parentContext.incoming} → {parentContext.outgoing}
                </span>
              </div>
              <h3 className="font-display font-bold text-sm text-[var(--plx-text)] truncate">
                {childMap.title}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isChildApproved && (
              <button
                type="button"
                onClick={() =>
                  onMutateMap(childMap.id, (current) => ({ ...current, reviewStatus: 'draft' }))
                }
                className="px-2 py-1 rounded-lg border text-[10px] tabular-nums-mono font-semibold"
                style={{
                  borderColor: 'var(--prism-success)',
                  color: 'var(--prism-success)',
                }}
                title="Child map is Approved (read-only). Click to re-open as Draft."
              >
                ✓ Approved · Unlock
              </button>
            )}

            <button
              type="button"
              onClick={() => onDrillDown(childMap.id)}
              data-testid="subprocess-drilldown-btn"
              className="h-7 px-2.5 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--plx-text)] transition-colors"
              title="Open full-screen in main Meridian workspace with Inspector"
            >
              <Maximize2 className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
              <span>Drill Down</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close sub-process window"
              className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Compact Live Editing Strip */}
        {!isChildApproved && (
          <div className="shrink-0 px-3.5 py-1.5 border-b border-[var(--plx-border)] bg-[var(--plx-card)]/70 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="tabular-nums-mono text-[9.5px] uppercase tracking-wider text-[var(--plx-text-muted)] mr-1">
                Quick Add:
              </span>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'action')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <Square className="w-3 h-3" style={{ color: 'var(--prism-primary)' }} />
                <span>Task</span>
              </button>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'terminal')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <CircleDot className="w-3 h-3" style={{ color: 'var(--prism-primary)' }} />
                <span>Event</span>
              </button>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'touchpoint')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <Octagon className="w-3 h-3" style={{ color: 'var(--prism-primary)' }} />
                <span>Touchpoint</span>
              </button>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'decision')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <Diamond className="w-3 h-3" style={{ color: 'var(--prism-warning)' }} />
                <span>Gateway</span>
              </button>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'document')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <FileText className="w-3 h-3" style={{ color: 'var(--prism-secondary)' }} />
                <span>Data Object</span>
              </button>
              <button
                type="button"
                onClick={() => onAddShapeToMap(childMap.id, 'subprocess')}
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <Plus className="w-3 h-3" style={{ color: 'var(--prism-primary)' }} />
                <span>Sub-Process</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUndoMap(childMap.id)}
                title="Undo inside sub-process"
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] inline-flex items-center gap-1 text-[11px]"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onRedoMap(childMap.id)}
                title="Redo inside sub-process"
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] inline-flex items-center gap-1 text-[11px]"
              >
                <Redo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onMutateMap(childMap.id, (current) => ({
                    ...current,
                    nodes: tidyNodesToSpine(current.nodes, current.edges),
                  }))
                }
                title="Align sub-process shapes to Meridian"
                className="h-6 px-2 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1 text-[11px] text-[var(--plx-text)]"
              >
                <AlignCenterVertical className="w-3 h-3" style={{ color: 'var(--prism-primary)' }} />
                <span>Align</span>
              </button>
            </div>
          </div>
        )}

        {/* Live Nested Spine Canvas + Contained Inspector */}
        <div className="flex-1 min-h-0 flex relative overflow-hidden">
          <SpineCanvas
            map={childMap}
            allMaps={allMaps}
            viewState={childViewState}
            themeMode={themeMode}
            selection={selection}
            readOnly={isChildApproved}
            inspectorOpen={isInspectorOpen}
            onSelect={handleSelect}
            onInspectNode={(nodeId) => {
              setSelection({ kind: 'nodes', nodeIds: [nodeId] });
              setIsInspectorOpen(true);
            }}
            onOpenSubProcess={(nodeId) => onOpenNestedSubProcess(childMap.id, nodeId)}
            onUpdateNodesTransform={(updates, recordHistory = false, historyBaseline) =>
              onUpdateNodesTransformForMap(childMap.id, updates, recordHistory, historyBaseline)
            }
            onCreateEdge={(sourceId, sourcePort: PortSide, targetId, targetPort: PortSide) => {
              handleCreateEdgeInChild(sourceId, sourcePort, targetId, targetPort, 'manual');
            }}
            onInsertIntoEdge={(edgeId) => {
              onMutateMap(childMap.id, (current) => {
                const edge = current.edges.find((e) => e.id === edgeId);
                if (!edge) return current;
                const src = current.nodes.find((n) => n.id === edge.sourceId);
                const tgt = current.nodes.find((n) => n.id === edge.targetId);
                if (!src || !tgt) return current;
                const midX = Math.round((src.x + tgt.x) / 2);
                const midY = Math.round((src.y + tgt.y) / 2);
                const lane: NodeLane = inferLaneFromX(midX);
                const newNode: ProcessNode = {
                  id: createSubModalUid('n'),
                  shape: 'action',
                  taskKind: 'manual',
                  lane,
                  x: midX,
                  y: midY,
                  width: 296,
                  height: 76,
                  stepCode: String(current.nodes.length + 1).padStart(2, '0'),
                  title: 'New Sub-Step',
                  description: '',
                  owner: 'Sub-Process Owner',
                  systems: [],
                  duration: '15 mins',
                  touchMinutes: 15,
                  waitMinutes: 0,
                  hourlyRateGbp: lane === 'external' ? 45 : 65,
                  hasFriction: false,
                  frictionSeverity: 'minor',
                  frictionNote: '',
                };
                return {
                  ...current,
                  nodes: [...current.nodes, newNode],
                  edges: [
                    ...current.edges.filter((e) => e.id !== edgeId),
                    {
                      id: createSubModalUid('e'),
                      sourceId: edge.sourceId,
                      sourcePort: edge.sourcePort,
                      targetId: newNode.id,
                      targetPort: 'top',
                      portMode: 'auto',
                      label: edge.label,
                      style: edge.style,
                    },
                    {
                      id: createSubModalUid('e'),
                      sourceId: newNode.id,
                      sourcePort: 'bottom',
                      targetId: edge.targetId,
                      targetPort: edge.targetPort,
                      portMode: 'auto',
                      label: '',
                      style: 'solid',
                    },
                  ],
                };
              });
            }}
            onRenameNode={(nodeId, title) =>
              onMutateMap(childMap.id, (current) => ({
                ...current,
                nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, title } : n)),
              }))
            }
            onToggleFriction={(nodeId) =>
              onMutateMap(childMap.id, (current) => ({
                ...current,
                nodes: current.nodes.map((n) =>
                  n.id === nodeId ? { ...n, hasFriction: !n.hasFriction } : n
                ),
              }))
            }
            onDuplicateNode={handleDuplicateNodeInChild}
            onDeleteNode={handleDeleteNodeInChild}
            onBatchDeleteNodes={handleBatchDeleteNodesInChild}
            onDeleteEdge={handleDeleteEdgeInChild}
            onToggleFrictionSpotlight={() => {}}
            onZoomChange={setSubZoom}
            onUndo={() => onUndoMap(childMap.id)}
            onRedo={() => onRedoMap(childMap.id)}
          />

          {!isChildApproved && isInspectorOpen && selection && (
            <NodeInspector
              contained
              map={childMap}
              allMaps={allMaps}
              selection={selection}
              onClose={() => setIsInspectorOpen(false)}
              onSelect={handleSelect}
              onUpdateMapMeta={(patch: MapMetaPatch) =>
                onMutateMap(childMap.id, (current) => ({ ...current, ...patch }))
              }
              onUpdateNode={(nodeId, patch) =>
                onMutateMap(childMap.id, (current) => ({
                  ...current,
                  nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
                }))
              }
              onDuplicateNode={handleDuplicateNodeInChild}
              onDeleteNode={handleDeleteNodeInChild}
              onBatchDeleteNodes={handleBatchDeleteNodesInChild}
              onCreateEdge={(sourceId, targetId) => {
                const newEdgeId = handleCreateEdgeInChild(
                  sourceId,
                  'bottom',
                  targetId,
                  'top',
                  'auto'
                );
                setSelection({ kind: 'edge', edgeId: newEdgeId });
                setIsInspectorOpen(true);
              }}
              onUpdateEdge={(edgeId, patch) =>
                onMutateMap(childMap.id, (current) => ({
                  ...current,
                  edges: current.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
                }))
              }
              onSwapEdge={(edgeId) =>
                onMutateMap(childMap.id, (current) => ({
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
              onDeleteEdge={handleDeleteEdgeInChild}
              onOpenSubProcess={(nodeId) => onOpenNestedSubProcess(childMap.id, nodeId)}
              onCreateLinkedSubProcess={
                onCreateLinkedSubProcessForMap
                  ? (nodeId) => onCreateLinkedSubProcessForMap(childMap.id, nodeId)
                  : undefined
              }
              onFlushHistory={onFlushHistory}
            />
          )}
        </div>

        {/* Footer Telemetry Strip + Resize Handle */}
        <div className="shrink-0 px-4 py-2 border-t border-[var(--plx-border)] bg-[var(--plx-card)]/90 flex items-center justify-between gap-3 text-[11px] tabular-nums-mono">
          <div className="flex items-center gap-3 flex-wrap text-[var(--plx-text-muted)]">
            <span>{childMap.nodes.length} steps</span>
            <span>·</span>
            <span>
              Lead <strong className="text-[var(--plx-text)]">{formatMinutes(childAnalytics.totalLeadMinutes)}</strong>
            </span>
            <span>·</span>
            <span>
              {childAnalytics.boundaryCrossings} crossings ({childAnalytics.handoffTaxRating})
            </span>
            <span>·</span>
            <span style={{ color: 'var(--prism-primary)' }}>
              {formatCurrencyGbp(childAnalytics.singleRunCostGbp)} / run
            </span>
            {childAnalytics.frictionCount > 0 && (
              <>
                <span>·</span>
                <span style={{ color: 'var(--prism-danger)' }}>
                  {childAnalytics.frictionCount} friction
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-[10px] text-[var(--plx-text-muted)]">
              Changes roll up live into {parentMap.code || 'parent'}
            </span>
            <ArrowRight className="w-3 h-3 text-[var(--plx-text-muted)] hidden sm:inline" />
            <div
              onPointerDown={(e) => startWindowDrag(e, 'resize')}
              title="Drag to resize window"
              className="w-4 h-4 cursor-nwse-resize flex items-end justify-end opacity-60 hover:opacity-100"
            >
              <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-[var(--plx-text-muted)]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
