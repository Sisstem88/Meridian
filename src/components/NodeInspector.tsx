import React from 'react';
import { Trash2, X } from 'lucide-react';
import {
  ProcessEdge,
  ProcessMap,
  ProcessNode,
  SelectionTarget,
} from '../types/process';
import { EdgeInspectorPanel } from './inspector/EdgeInspectorPanel';
import { MapMetaPatch, MapSpecInspectorPanel } from './inspector/MapSpecInspectorPanel';
import { StageInspectorPanel } from './inspector/StageInspectorPanel';

export interface NodeInspectorProps {
  map: ProcessMap;
  allMaps?: ProcessMap[];
  selection: SelectionTarget;
  contained?: boolean;
  mapInspectorSide?: 'left' | 'right';
  onClose: () => void;
  onSelect: (target: SelectionTarget) => void;
  onUpdateMapMeta: (patch: MapMetaPatch) => void;
  onUpdateNode: (nodeId: string, patch: Partial<ProcessNode>) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onBatchDeleteNodes: (nodeIds: string[]) => void;
  onCreateEdge: (sourceId: string, targetId: string) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<ProcessEdge>) => void;
  onSwapEdge: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onOpenSubProcess?: (nodeId: string) => void;
  onCreateLinkedSubProcess?: (nodeId: string) => void;
  onFlushHistory?: () => void;
}

/**
 * Contextual right-hand Inspector routing to Edge, Batch-Select, Stage, or Map Specification panels.
 */
export const NodeInspector: React.FC<NodeInspectorProps> = ({
  map,
  allMaps = [],
  selection,
  contained = false,
  mapInspectorSide = 'right',
  onClose,
  onSelect,
  onUpdateMapMeta,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  onBatchDeleteNodes,
  onCreateEdge,
  onUpdateEdge,
  onSwapEdge,
  onDeleteEdge,
  onOpenSubProcess,
  onCreateLinkedSubProcess,
  onFlushHistory,
}) => {
  if (!selection) return null;

  if (selection.kind === 'edge') {
    const edge = map.edges.find((e) => e.id === selection.edgeId);
    if (!edge) return null;
    return (
      <EdgeInspectorPanel
        map={map}
        edge={edge}
        contained={contained}
        onClose={onClose}
        onUpdateEdge={onUpdateEdge}
        onSwapEdge={onSwapEdge}
        onDeleteEdge={onDeleteEdge}
        onFlushHistory={onFlushHistory}
      />
    );
  }

  if (selection.kind === 'nodes' && selection.nodeIds.length > 1) {
    return (
      <aside
        className={
          contained
            ? 'relative w-[310px] shrink-0 h-full border-l border-[var(--plx-border)] bg-[var(--plx-surface)] flex flex-col overflow-hidden'
            : 'fixed top-16 right-4 bottom-16 w-[330px] z-30 flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)]/95 backdrop-blur-xl shadow-2xl overflow-hidden'
        }
      >
        <div className="px-4 py-3 plx-header-strip flex items-center justify-between">
          <span className="tabular-nums-mono text-[10px] tracking-[0.16em] uppercase text-[var(--prism-primary)]">
            {selection.nodeIds.length} Shapes Selected
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-xs text-[var(--plx-text-muted)]">
            Drag any selected shape to move the entire group together across the canvas.
          </p>
          <button
            type="button"
            onClick={() => onBatchDeleteNodes(selection.nodeIds)}
            className="w-full h-9 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2"
            style={{
              borderColor: 'var(--prism-danger)',
              color: 'var(--prism-danger)',
              backgroundColor: 'rgba(244, 63, 94, 0.1)',
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Selected Shapes</span>
          </button>
        </div>
      </aside>
    );
  }

  if (selection.kind === 'nodes' && selection.nodeIds.length === 1) {
    const node = map.nodes.find((n) => n.id === selection.nodeIds[0]);
    if (!node) return null;
    return (
      <StageInspectorPanel
        map={map}
        allMaps={allMaps}
        node={node}
        contained={contained}
        onClose={onClose}
        onUpdateNode={onUpdateNode}
        onDuplicateNode={onDuplicateNode}
        onDeleteNode={onDeleteNode}
        onCreateEdge={onCreateEdge}
        onOpenSubProcess={onOpenSubProcess}
        onCreateLinkedSubProcess={onCreateLinkedSubProcess}
        onFlushHistory={onFlushHistory}
      />
    );
  }

  return (
    <MapSpecInspectorPanel
      map={map}
      allMaps={allMaps}
      contained={contained}
      side={mapInspectorSide}
      onClose={onClose}
      onSelect={onSelect}
      onUpdateMapMeta={onUpdateMapMeta}
      onFlushHistory={onFlushHistory}
    />
  );
};
