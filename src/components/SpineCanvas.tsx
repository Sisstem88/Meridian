import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MeridianViewState,
  NodeLane,
  PortSide,
  ProcessMap,
  ProcessNode,
  SelectionTarget,
} from '../types/process';
import { NodeDiffStatus } from '../utils/diff';
import { analyseProcessMap } from '../utils/analytics';
import {
  SnapGuide,
  VisualBounds,
  computeMagneticSnap,
  computeWorldBounds,
  computeZoomToFit,
  getNodeVisualBounds,
  getPortAnchor,
  getVerticalRange,
  getVisualPortSide,
  inferLaneFromX,
  visualDeltaYToCanonical,
} from '../utils/geometry';
import { FlowEdgeLayer } from './FlowEdgeLayer';
import { ProcessShapeNode } from './ProcessShapeNode';
import { useCanvasKeyboard } from './canvas/useCanvasKeyboard';

interface SpineCanvasProps {
  map: ProcessMap;
  allMaps?: ProcessMap[];
  viewState: MeridianViewState;
  themeMode?: 'dark' | 'light';
  selection: SelectionTarget;
  storyMode?: boolean;
  storyActiveNodeId?: string | null;
  spotlightMetrics?: Map<string, string>;
  readOnly?: boolean;
  controlledPan?: { x: number; y: number } | null;
  onPanChange?: (next: { x: number; y: number }) => void;
  diffStatusByNodeId?: Map<string, NodeDiffStatus>;
  hideZoomBar?: boolean;
  keyboardDisabled?: boolean;
  inspectorOpen?: boolean;
  leftInspectorOpen?: boolean;
  onStorySelectNode?: (nodeId: string) => void;
  onOpenSubProcess?: (nodeId: string) => void;
  onInspectNode?: (nodeId: string) => void;
  onSelect: (target: SelectionTarget) => void;
  onUpdateNodesTransform: (
    updates: { id: string; x: number; y: number; lane?: NodeLane }[],
    recordHistory?: boolean,
    historyBaseline?: { id: string; x: number; y: number; lane: NodeLane }[]
  ) => void;
  onCreateEdge: (sourceId: string, sourcePort: PortSide, targetId: string, targetPort: PortSide) => void;
  onInsertIntoEdge: (edgeId: string) => void;
  onRenameNode: (nodeId: string, title: string) => void;
  onToggleFriction: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onBatchDeleteNodes: (nodeIds: string[]) => void;
  onDeleteEdge: (edgeId: string) => void;
  onToggleFrictionSpotlight: () => void;
  onZoomChange: (zoom: number) => void;
  onUndo: () => void;
  onRedo: () => void;
}

interface ConnectingDraft {
  sourceId: string;
  sourcePort: PortSide;
  startX: number;
  startY: number;
  startSide: PortSide;
  cursorX: number;
  cursorY: number;
  startClientX: number;
  startClientY: number;
  clickLatch: boolean;
}

function getNearestPortOnBounds(
  bounds: VisualBounds,
  worldX: number,
  worldY: number
): PortSide {
  const sides: PortSide[] = ['top', 'bottom', 'left', 'right'];
  let bestSide: PortSide = 'top';
  let bestDist = Infinity;
  for (const side of sides) {
    const pt = getPortAnchor(bounds, side);
    const d = Math.hypot(worldX - pt.x, worldY - pt.y);
    if (d < bestDist) {
      bestDist = d;
      bestSide = side;
    }
  }
  return bestSide;
}

export const SpineCanvas: React.FC<SpineCanvasProps> = ({
  map,
  allMaps = [],
  viewState,
  themeMode = 'dark',
  selection,
  storyMode = false,
  storyActiveNodeId = null,
  spotlightMetrics,
  readOnly = false,
  controlledPan = null,
  onPanChange,
  diffStatusByNodeId,
  hideZoomBar = false,
  keyboardDisabled = false,
  inspectorOpen,
  leftInspectorOpen,
  onStorySelectNode,
  onOpenSubProcess,
  onInspectNode,
  onSelect,
  onUpdateNodesTransform,
  onCreateEdge,
  onInsertIntoEdge,
  onRenameNode,
  onToggleFriction,
  onDuplicateNode,
  onDeleteNode,
  onBatchDeleteNodes,
  onDeleteEdge,
  onToggleFrictionSpotlight,
  onZoomChange,
  onUndo,
  onRedo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [internalPan, setInternalPan] = useState({ x: 0, y: 64 });
  const pan = controlledPan ?? internalPan;
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isAltPressed, setIsAltPressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const onPanChangeRef = useRef(onPanChange);
  onPanChangeRef.current = onPanChange;
  const controlledPanRef = useRef(controlledPan);
  controlledPanRef.current = controlledPan;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

  const [dragState, setDragState] = useState<{
    nodeIds: string[];
    startClientX: number;
    startClientY: number;
    initialPositions: Record<string, { x: number; y: number; lane: NodeLane; shape: ProcessNode['shape'] }>;
  } | null>(null);

  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  const [connecting, setConnecting] = useState<ConnectingDraft | null>(null);

  const panStartRef = useRef({ startX: 0, startY: 0, baseX: 0, baseY: 0 });
  const zoomScale = viewState.zoom / 100;

  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomScaleRef = useRef(zoomScale);
  zoomScaleRef.current = zoomScale;
  const isPanningRef = useRef(isPanning);
  const dragStateRef = useRef(dragState);
  const marqueeRef = useRef(marquee);
  const connectingRef = useRef(connecting);
  const mapRef = useRef(map);
  mapRef.current = map;
  const isAltPressedRef = useRef(isAltPressed);
  isAltPressedRef.current = isAltPressed;
  const magneticSnapRef = useRef(viewState.magneticSnap);
  magneticSnapRef.current = viewState.magneticSnap;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const storyModeRef = useRef(storyMode);
  storyModeRef.current = storyMode;
  const zoomPercentRef = useRef(viewState.zoom);
  zoomPercentRef.current = viewState.zoom;
  const keyboardDisabledRef = useRef(keyboardDisabled);
  keyboardDisabledRef.current = keyboardDisabled;
  const onUpdateNodesTransformRef = useRef(onUpdateNodesTransform);
  onUpdateNodesTransformRef.current = onUpdateNodesTransform;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onCreateEdgeRef = useRef(onCreateEdge);
  onCreateEdgeRef.current = onCreateEdge;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  const setConnectingSync = (
    next: ConnectingDraft | null | ((prev: ConnectingDraft | null) => ConnectingDraft | null)
  ) => {
    setConnecting((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      connectingRef.current = resolved;
      return resolved;
    });
  };

  const setDragStateSync = (next: typeof dragState) => {
    dragStateRef.current = next;
    setDragState(next);
  };

  const setMarqueeSync = (
    next: typeof marquee | ((prev: typeof marquee) => typeof marquee)
  ) => {
    setMarquee((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      marqueeRef.current = resolved;
      return resolved;
    });
  };

  const setIsPanningSync = (next: boolean) => {
    isPanningRef.current = next;
    setIsPanning(next);
  };

  const verticalRange = useMemo(() => getVerticalRange(map.nodes), [map.nodes]);

  const boundsMap = useMemo(() => {
    return new Map(
      map.nodes.map((node) => [
        node.id,
        getNodeVisualBounds(node, map.flowDirection, verticalRange),
      ])
    );
  }, [map.nodes, map.flowDirection, verticalRange]);

  const hasSubProcessNodes = useMemo(
    () => map.nodes.some((n) => n.shape === 'subprocess'),
    [map.nodes]
  );

  const subProcessSummaries = useMemo(() => {
    if (!hasSubProcessNodes) return null;
    return analyseProcessMap(map, allMaps).perNode;
  }, [hasSubProcessNodes, map, allMaps]);

  const worldBounds = useMemo(() => computeWorldBounds(boundsMap), [boundsMap]);

  const boundsMapRef = useRef(boundsMap);
  boundsMapRef.current = boundsMap;
  const verticalRangeRef = useRef(verticalRange);
  verticalRangeRef.current = verticalRange;

  const updatePan = (
    next:
      | { x: number; y: number }
      | ((prev: { x: number; y: number }) => { x: number; y: number })
  ) => {
    const resolved = typeof next === 'function' ? next(panRef.current) : next;
    panRef.current = resolved;
    if (controlledPanRef.current !== null && onPanChangeRef.current) {
      onPanChangeRef.current(resolved);
    } else {
      setInternalPan(resolved);
    }
  };

  // Smoothly centre the active node in Story Walkthrough mode
  useEffect(() => {
    if (!storyMode || !storyActiveNodeId || !containerRef.current) return;
    const b = boundsMapRef.current.get(storyActiveNodeId);
    if (!b) return;
    const rect = containerRef.current.getBoundingClientRect();
    const scale = zoomScaleRef.current;
    updatePan({
      x: Math.round(-b.centerX * scale),
      y: Math.round(rect.height * 0.44 - b.centerY * scale),
    });
  }, [storyMode, storyActiveNodeId]);

  const hoveredTarget = useMemo<{ nodeId: string; port: PortSide } | null>(() => {
    if (!connecting) return null;
    const { cursorX, cursorY, sourceId } = connecting;
    for (const [id, b] of boundsMap.entries()) {
      if (id === sourceId) continue;
      const pad = 20;
      if (
        cursorX >= b.left - pad &&
        cursorX <= b.left + b.width + pad &&
        cursorY >= b.top - pad &&
        cursorY <= b.top + b.height + pad
      ) {
        return { nodeId: id, port: getNearestPortOnBounds(b, cursorX, cursorY) };
      }
    }
    return null;
  }, [connecting, boundsMap]);

  const hoveredTargetRef = useRef(hoveredTarget);
  hoveredTargetRef.current = hoveredTarget;

  const selectedNodeIds = useMemo(
    () => (selection?.kind === 'nodes' ? selection.nodeIds : []),
    [selection]
  );
  const selectedEdgeId = selection?.kind === 'edge' ? selection.edgeId : null;

  const zoomToFit = () => {
    const el = containerRef.current;
    if (!el || boundsMap.size === 0) {
      updatePan({ x: 0, y: 64 });
      onZoomChange(85);
      return;
    }

    const rect = el.getBoundingClientRect();
    const { zoom, pan: nextPan } = computeZoomToFit(boundsMap, rect.width, rect.height);
    onZoomChange(zoom);
    updatePan(nextPan);
  };

  useEffect(() => {
    if (controlledPanRef.current !== null) return;
    zoomToFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id]);

  const zoomToFitRef = useRef(zoomToFit);
  zoomToFitRef.current = zoomToFit;

  useCanvasKeyboard({
    disabledRef: keyboardDisabledRef,
    readOnlyRef,
    storyModeRef,
    mapRef,
    selectionRef,
    zoomPercentRef,
    zoomToFitRef,
    onSpaceChange: setIsSpacePressed,
    onAltChange: setIsAltPressed,
    connectingRef,
    onCancelConnect: () => setConnectingSync(null),
    onZoomChange,
    onUndo,
    onRedo,
    onSelect,
    onDuplicateNode,
    onDeleteNode,
    onBatchDeleteNodes,
    onDeleteEdge,
    onToggleFrictionSpotlight,
  });

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const stageOriginX = rect.left + rect.width / 2 + panRef.current.x;
    const stageOriginY = rect.top + panRef.current.y;
    return {
      x: (clientX - stageOriginX) / zoomScaleRef.current,
      y: (clientY - stageOriginY) / zoomScaleRef.current,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connectingRef.current) {
      setConnectingSync(null);
      return;
    }

    if (e.button === 1 || (e.button === 0 && (isSpacePressed || storyMode || readOnly))) {
      e.preventDefault();
      setIsPanningSync(true);
      panStartRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        baseX: panRef.current.x,
        baseY: panRef.current.y,
      };
      return;
    }

    if (e.button === 0) {
      const world = clientToWorld(e.clientX, e.clientY);
      setMarqueeSync({
        startX: world.x,
        startY: world.y,
        currentX: world.x,
        currentY: world.y,
      });
      if (!e.shiftKey) {
        onSelect(null);
      }
    }
  };

  const handleStartConnect = (
    e: React.PointerEvent<HTMLElement>,
    nodeId: string,
    visualSide: PortSide,
    forceClickLatch = false
  ) => {
    const b = boundsMapRef.current.get(nodeId);
    if (!b) return;
    const anchor = getPortAnchor(b, visualSide);
    const logicalPort = getVisualPortSide(visualSide, mapRef.current.flowDirection);
    const world = clientToWorld(e.clientX, e.clientY);

    const draft: ConnectingDraft = {
      sourceId: nodeId,
      sourcePort: logicalPort,
      startX: anchor.x,
      startY: anchor.y,
      startSide: visualSide,
      cursorX: world.x,
      cursorY: world.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      clickLatch: forceClickLatch,
    };
    connectingRef.current = draft;
    setConnecting(draft);
  };

  const handleCompleteConnect = (targetId: string, visualSide: PortSide) => {
    const activeConn = connectingRef.current;
    connectingRef.current = null;
    setConnecting(null);

    if (!activeConn || activeConn.sourceId === targetId) return;

    const targetPort = getVisualPortSide(visualSide, mapRef.current.flowDirection);
    onCreateEdgeRef.current(activeConn.sourceId, activeConn.sourcePort, targetId, targetPort);
  };

  const handlePointerDownNode = (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => {
    if (e.button !== 0 || isSpacePressed) return;
    if (readOnly) {
      e.stopPropagation();
      onSelect({ kind: 'nodes', nodeIds: [nodeId] });
      return;
    }
    e.stopPropagation();

    if (storyMode) {
      onStorySelectNode?.(nodeId);
      return;
    }

    if (connectingRef.current) {
      if (connectingRef.current.sourceId !== nodeId) {
        const b = boundsMapRef.current.get(nodeId);
        const world = clientToWorld(e.clientX, e.clientY);
        const side = b ? getNearestPortOnBounds(b, world.x, world.y) : 'top';
        handleCompleteConnect(nodeId, side);
      } else {
        setConnectingSync(null);
      }
      return;
    }

    let nextSelection: string[];
    if (e.shiftKey) {
      nextSelection = selectedNodeIds.includes(nodeId)
        ? selectedNodeIds.filter((id) => id !== nodeId)
        : [...selectedNodeIds, nodeId];
    } else if (selectedNodeIds.includes(nodeId)) {
      nextSelection = selectedNodeIds;
    } else {
      nextSelection = [nodeId];
    }

    onSelect({ kind: 'nodes', nodeIds: nextSelection });

    const initialPositions: Record<
      string,
      { x: number; y: number; lane: NodeLane; shape: ProcessNode['shape'] }
    > = {};
    mapRef.current.nodes.forEach((n) => {
      if (nextSelection.includes(n.id)) {
        initialPositions[n.id] = { x: n.x, y: n.y, lane: n.lane, shape: n.shape };
      }
    });

    setDragStateSync({
      nodeIds: nextSelection,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialPositions,
    });
  };

  const handlePointerUpNode = (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => {
    const activeConn = connectingRef.current;
    if (activeConn && activeConn.sourceId !== nodeId) {
      e.stopPropagation();
      const b = boundsMapRef.current.get(nodeId);
      const world = clientToWorld(e.clientX, e.clientY);
      const side = b ? getNearestPortOnBounds(b, world.x, world.y) : 'top';
      handleCompleteConnect(nodeId, side);
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (isPanningRef.current) {
        updatePan({
          x: panStartRef.current.baseX + (e.clientX - panStartRef.current.startX),
          y: panStartRef.current.baseY + (e.clientY - panStartRef.current.startY),
        });
        return;
      }

      if (connectingRef.current) {
        const world = clientToWorld(e.clientX, e.clientY);
        setConnectingSync((prev) => (prev ? { ...prev, cursorX: world.x, cursorY: world.y } : null));
        return;
      }

      if (marqueeRef.current) {
        const world = clientToWorld(e.clientX, e.clientY);
        setMarqueeSync((prev) => (prev ? { ...prev, currentX: world.x, currentY: world.y } : null));
        return;
      }

      const ds = dragStateRef.current;
      if (ds) {
        const currentZoom = zoomScaleRef.current;
        const currentMap = mapRef.current;
        const vRange = verticalRangeRef.current;
        const dx = (e.clientX - ds.startClientX) / currentZoom;
        const dyVisual = (e.clientY - ds.startClientY) / currentZoom;
        let finalDx = dx;
        let finalDyVisual = dyVisual;

        if (ds.nodeIds.length === 1 && magneticSnapRef.current && !isAltPressedRef.current) {
          const primaryId = ds.nodeIds[0];
          const node = currentMap.nodes.find((n) => n.id === primaryId);
          const init = ds.initialPositions[primaryId];
          if (node && init) {
            const initVisual = getNodeVisualBounds(
              { ...node, x: init.x, y: init.y } as ProcessNode,
              currentMap.flowDirection,
              vRange
            );
            const snap = computeMagneticSnap(
              node,
              init.x + dx,
              initVisual.top + dyVisual,
              currentMap.nodes,
              currentMap.flowDirection,
              vRange
            );
            finalDx = snap.snappedX - init.x;
            finalDyVisual = snap.snappedVisualTop - initVisual.top;
            setGuides(snap.guides);
          }
        } else {
          setGuides([]);
        }

        const dyCanonical = visualDeltaYToCanonical(finalDyVisual, currentMap.flowDirection);
        const updates = ds.nodeIds.map((id) => {
          const base = ds.initialPositions[id];
          const nextX = Math.round(base.x + finalDx);
          const nextLane: NodeLane =
            base.shape === 'terminal' ? 'spine' : inferLaneFromX(nextX);
          return {
            id,
            x: nextX,
            y: Math.round(base.y + dyCanonical),
            lane: nextLane,
          };
        });
        onUpdateNodesTransformRef.current(updates, false);
      }
    };

    const onUp = (e: PointerEvent) => {
      const m = marqueeRef.current;
      if (m) {
        const minX = Math.min(m.startX, m.currentX);
        const maxX = Math.max(m.startX, m.currentX);
        const minY = Math.min(m.startY, m.currentY);
        const maxY = Math.max(m.startY, m.currentY);

        if (maxX - minX > 12 || maxY - minY > 12) {
          const hitIds: string[] = [];
          boundsMapRef.current.forEach((b, id) => {
            const intersects =
              b.left <= maxX && b.left + b.width >= minX && b.top <= maxY && b.top + b.height >= minY;
            if (intersects) hitIds.push(id);
          });
          if (hitIds.length > 0) {
            onSelectRef.current({ kind: 'nodes', nodeIds: hitIds });
          }
        }
        setMarqueeSync(null);
      }

      const ds = dragStateRef.current;
      if (ds) {
        const finalUpdates = ds.nodeIds
          .map((id) => {
            const n = mapRef.current.nodes.find((item) => item.id === id);
            return n ? { id, x: n.x, y: n.y, lane: n.lane } : null;
          })
          .filter(
            (item): item is { id: string; x: number; y: number; lane: NodeLane } => item !== null
          );
        const baseline = ds.nodeIds
          .map((id) => {
            const init = ds.initialPositions[id];
            return init ? { id, x: init.x, y: init.y, lane: init.lane } : null;
          })
          .filter(
            (item): item is { id: string; x: number; y: number; lane: NodeLane } => item !== null
          );
        const moved = finalUpdates.some((u) => {
          const init = ds.initialPositions[u.id];
          return init ? u.x !== init.x || u.y !== init.y || u.lane !== init.lane : false;
        });
        if (moved) {
          onUpdateNodesTransformRef.current(finalUpdates, true, baseline);
        }
        setDragStateSync(null);
        setGuides([]);
      }

      const conn = connectingRef.current;
      if (conn) {
        const hoverTgt = hoveredTargetRef.current;
        if (hoverTgt && hoverTgt.nodeId !== conn.sourceId) {
          handleCompleteConnect(hoverTgt.nodeId, hoverTgt.port);
        } else {
          const dragDist = Math.hypot(
            e.clientX - conn.startClientX,
            e.clientY - conn.startClientY
          );
          if (dragDist < 10 && !conn.clickLatch) {
            setConnectingSync((prev) => (prev ? { ...prev, clickLatch: true } : null));
          } else if (!conn.clickLatch) {
            setConnectingSync(null);
          }
        }
      }

      setIsPanningSync(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      onZoomChange(Math.min(160, Math.max(40, viewState.zoom + delta)));
    } else {
      updatePan((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const hasRightInspectorOpen =
    !storyMode &&
    !readOnly &&
    (inspectorOpen ?? (selection !== null && selection.kind !== 'map'));
  const hasLeftInspectorOpen =
    !storyMode && !readOnly && (leftInspectorOpen ?? selection?.kind === 'map');

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onWheel={handleWheel}
      className={`flex-1 h-full relative overflow-hidden meridian-dot-grid ${isPanning || isSpacePressed
        ? 'cursor-grabbing'
        : connecting
          ? 'cursor-crosshair'
          : 'cursor-default'
        }`}
    >
      {/* Far-Left Architectural Vertical Watermark (External Territory, shifts clear of Left Spec Inspector) */}
      <div
        aria-hidden="true"
        data-testid="watermark-external"
        className="pointer-events-none select-none absolute top-1/2 -translate-y-1/2 z-0 transition-all duration-200"
        style={{
          left: hasLeftInspectorOpen ? 376 : 20,
        }}
      >
        <span
          className="block font-display font-bold uppercase text-2xl sm:text-3xl tracking-[0.42em]"
          style={{
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
            color: 'var(--prism-secondary)',
            opacity: 0.24,
          }}
        >
          External
        </span>
      </div>

      {/* Far-Right Architectural Vertical Watermark (Internal Territory, shifts clear of Inspector) */}
      <div
        aria-hidden="true"
        data-testid="watermark-internal"
        className="pointer-events-none select-none absolute top-1/2 -translate-y-1/2 z-0 transition-all duration-200"
        style={{
          right: hasRightInspectorOpen ? 376 : 20,
        }}
      >
        <span
          className="block font-display font-bold uppercase text-2xl sm:text-3xl tracking-[0.42em]"
          style={{
            writingMode: 'vertical-rl',
            color: 'var(--prism-primary)',
            opacity: 0.24,
          }}
        >
          Internal
        </span>
      </div>

      {/* Subtle Wire-Mode Indicator Only When Actively Wiring */}
      {connecting && (
        <div
          className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full border bg-[var(--plx-surface)]/95 tabular-nums-mono text-[10px] tracking-[0.12em] uppercase"
          style={{ borderColor: 'var(--prism-primary)', color: 'var(--prism-primary)' }}
        >
          Click or drop on destination shape (Esc to cancel)
        </div>
      )}

      {/* World Coordinate Stage */}
      <div
        data-testid="meridian-stage"
        className={`absolute top-0 left-1/2 origin-top-left ${storyMode && !isPanning ? 'transition-transform duration-300 ease-out' : ''
          }`}
        style={{
          width: 1,
          height: 1,
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`,
        }}
      >
        {/* Darker External (Left) Half meeting cleanly right at the single x = 0 Meridian line */}
        {(() => {
          const isDraggingExternal = Boolean(
            dragState?.nodeIds.some(
              (id) => map.nodes.find((n) => n.id === id)?.lane === 'external'
            )
          );
          const isSpineEngaged = Boolean(
            dragState &&
              (guides.some((g) => g.isSpine) ||
                dragState.nodeIds.some(
                  (id) => map.nodes.find((n) => n.id === id)?.lane === 'spine'
                ))
          );
          const externalWash =
            themeMode === 'light'
              ? isDraggingExternal
                ? 'rgba(15, 23, 42, 0.09)'
                : 'rgba(15, 23, 42, 0.06)'
              : isDraggingExternal
                ? 'rgba(0, 0, 0, 0.36)'
                : 'rgba(0, 0, 0, 0.28)';

          return (
            <>
              <div
                data-testid="territory-external"
                className="absolute pointer-events-none transition-colors duration-150"
                style={{
                  left: worldBounds.minX,
                  top: worldBounds.minY,
                  width: Math.max(0, -worldBounds.minX),
                  height: worldBounds.height,
                  backgroundColor: externalWash,
                }}
              />
              <div
                data-testid="meridian-balance-line"
                className="absolute pointer-events-none transition-all duration-150"
                style={{
                  left: -1,
                  top: worldBounds.minY,
                  width: 2,
                  height: worldBounds.height,
                  backgroundColor: isSpineEngaged
                    ? 'var(--prism-primary)'
                    : 'var(--m-spine-line)',
                  boxShadow: isSpineEngaged
                    ? '0 0 16px var(--plx-accent-glow), 0 0 5px var(--prism-primary)'
                    : '0 0 10px var(--plx-accent-glow)',
                  opacity: isSpineEngaged ? 1 : 0.94,
                }}
              />
            </>
          );
        })()}

        {guides.map((g, idx) =>
          g.orientation === 'vertical' ? (
            <div
              key={idx}
              className="absolute pointer-events-none z-30"
              style={{
                left: g.position,
                top: worldBounds.minY,
                height: worldBounds.height,
                width: 1,
                borderLeft: `1.5px dashed ${g.isSpine ? 'var(--prism-primary)' : 'var(--plx-guide-line)'
                  }`,
              }}
            />
          ) : (
            <div
              key={idx}
              className="absolute pointer-events-none z-30"
              style={{
                top: g.position,
                left: worldBounds.minX,
                width: worldBounds.width,
                height: 1,
                borderTop: '1.5px dashed var(--plx-guide-line)',
              }}
            />
          )
        )}

        <FlowEdgeLayer
          nodes={map.nodes}
          edges={map.edges}
          boundsMap={boundsMap}
          worldBounds={worldBounds}
          flowDirection={map.flowDirection}
          edgeRouting={viewState.edgeRouting}
          selectedEdgeId={selectedEdgeId}
          frictionSpotlight={viewState.frictionSpotlight}
          showFlowPulses={viewState.showFlowPulses}
          storyActiveNodeId={storyMode ? storyActiveNodeId : null}
          connectingDraft={connecting}
          onSelectEdge={(edgeId) => onSelect({ kind: 'edge', edgeId })}
          onInsertIntoEdge={onInsertIntoEdge}
        />

        {map.nodes.map((node) => {
          const bounds = boundsMap.get(node.id);
          if (!bounds) return null;
          return (
            <ProcessShapeNode
              key={node.id}
              node={node}
              bounds={bounds}
              isSelected={selectedNodeIds.includes(node.id)}
              isDragging={Boolean(dragState?.nodeIds.includes(node.id))}
              isConnecting={Boolean(connecting)}
              isConnectionSource={connecting?.sourceId === node.id}
              highlightedTargetPort={
                hoveredTarget?.nodeId === node.id ? hoveredTarget.port : null
              }
              connectMode={false}
              frictionSpotlight={viewState.frictionSpotlight}
              laneFilter={viewState.laneFilter}
              storyMode={storyMode}
              readOnly={readOnly}
              isStoryActive={storyMode && storyActiveNodeId === node.id}
              isStoryDimmed={storyMode && Boolean(storyActiveNodeId) && storyActiveNodeId !== node.id}
              spotlightMetricText={spotlightMetrics?.get(node.id) ?? null}
              diffStatus={diffStatusByNodeId?.get(node.id) ?? null}
              subProcessSummary={subProcessSummaries?.get(node.id)?.subProcess}
              onOpenSubProcess={onOpenSubProcess}
              onInspectNode={onInspectNode}
              onPointerDownNode={handlePointerDownNode}
              onPointerUpNode={handlePointerUpNode}
              onStartConnect={handleStartConnect}
              onCompleteConnect={handleCompleteConnect}
              onRenameNode={onRenameNode}
              onToggleFriction={onToggleFriction}
              onDuplicateNode={onDuplicateNode}
              onDeleteNode={onDeleteNode}
            />
          );
        })}

        {marquee && (
          <div
            className="absolute pointer-events-none z-40 rounded-lg border"
            style={{
              left: Math.min(marquee.startX, marquee.currentX),
              top: Math.min(marquee.startY, marquee.currentY),
              width: Math.abs(marquee.currentX - marquee.startX),
              height: Math.abs(marquee.currentY - marquee.startY),
              borderColor: 'var(--prism-primary)',
              backgroundColor: 'var(--plx-accent-glow)',
            }}
          />
        )}
      </div>

      {/* Empty-Canvas Spine Onboarding Cue */}
      {map.nodes.length === 0 && !hideZoomBar && (
        <div
          data-testid="empty-canvas-prompt"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 px-4 py-3 rounded-xl plx-glass text-center max-w-xs shadow-lg"
        >
          <p className="text-xs font-semibold text-[var(--plx-text)]">
            Empty Meridian Canvas
          </p>
          <p className="text-[11px] text-[var(--plx-text-muted)] mt-1 leading-relaxed">
            Use <span className="text-[var(--prism-primary)] font-medium">+ Add Shape</span> to place your first stage or import a <span className="tabular-nums-mono">.meridian</span> file.
          </p>
        </div>
      )}

      {/* Bottom-Right Floating Zoom Pill */}
      {!hideZoomBar && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 right-4 z-20 flex items-center gap-1 p-1 rounded-xl plx-glass shadow-xl"
        >
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(40, viewState.zoom - 10))}
            title="Zoom out"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="tabular-nums-mono text-xs px-2 text-[var(--prism-primary)]">
            {viewState.zoom}%
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(160, viewState.zoom + 10))}
            title="Zoom in"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <div className="h-4 w-px bg-[var(--plx-border)] mx-0.5" />
          <button
            type="button"
            onClick={zoomToFit}
            className="h-7 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[var(--plx-text)] hover:bg-[var(--plx-card-header)] transition-colors"
          >
            <Maximize className="w-3.5 h-3.5 text-[var(--prism-primary)]" />
            <span>Zoom to Fit</span>
          </button>
        </div>
      )}
    </div>
  );
};
