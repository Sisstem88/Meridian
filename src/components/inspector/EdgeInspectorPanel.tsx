import React from 'react';
import { ArrowLeftRight, Trash2, X } from 'lucide-react';
import { EdgeStyle, ProcessEdge, ProcessMap } from '../../types/process';
import { resolveOutgoingBranchWeights } from '../../utils/analytics';

const EDGE_STYLES: { id: EdgeStyle; label: string }[] = [
  { id: 'solid', label: 'Sequence' },
  { id: 'default', label: 'Default /' },
  { id: 'message', label: 'Message ○▷' },
  { id: 'association', label: 'Assoc ····' },
  { id: 'friction', label: 'Friction' },
];

export interface EdgeInspectorPanelProps {
  map: ProcessMap;
  edge: ProcessEdge;
  contained?: boolean;
  onClose: () => void;
  onUpdateEdge: (edgeId: string, patch: Partial<ProcessEdge>) => void;
  onSwapEdge: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onFlushHistory?: () => void;
}

export const EdgeInspectorPanel: React.FC<EdgeInspectorPanelProps> = ({
  map,
  edge,
  contained = false,
  onClose,
  onUpdateEdge,
  onSwapEdge,
  onDeleteEdge,
  onFlushHistory,
}) => {
  const src = map.nodes.find((n) => n.id === edge.sourceId);
  const tgt = map.nodes.find((n) => n.id === edge.targetId);
  const effectivePct = Math.round(
    (resolveOutgoingBranchWeights(map.nodes, map.edges).get(edge.id) ?? 1) * 100
  );

  return (
    <aside
      onBlurCapture={onFlushHistory}
      className={
        contained
          ? 'relative w-[310px] shrink-0 h-full border-l border-[var(--plx-border)] bg-[var(--plx-surface)] flex flex-col overflow-hidden'
          : 'fixed top-16 right-4 bottom-16 w-[330px] z-30 flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)]/95 backdrop-blur-xl shadow-2xl overflow-hidden'
      }
    >
      <div className="px-4 py-3 plx-header-strip flex items-center justify-between">
        <span className="tabular-nums-mono text-[10px] tracking-[0.16em] uppercase text-[var(--prism-primary)]">
          Flow Connection
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDeleteEdge(edge.id)}
            title="Delete connection"
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--prism-danger)]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="p-3 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/60 space-y-1.5">
          <div className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">ROUTE</div>
          <div className="text-xs font-semibold text-[var(--plx-text)]">
            {src?.title ?? 'Source'} → {tgt?.title ?? 'Target'}
          </div>
          <button
            type="button"
            onClick={() => onSwapEdge(edge.id)}
            className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[var(--prism-primary)] hover:underline"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>Reverse Direction</span>
          </button>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Port Routing Mode
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['auto', 'manual'] as const).map((mode) => {
              const active = (edge.portMode ?? 'auto') === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateEdge(edge.id, { portMode: mode })}
                  className="py-2 px-2 rounded-lg border text-[11px] font-medium transition-colors"
                  style={{
                    borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                    color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                    backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {mode === 'auto' ? 'Smart Auto-Flow' : 'Manual Ports'}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Condition / Label
          </label>
          <input
            type="text"
            value={edge.label}
            onChange={(e) => onUpdateEdge(edge.id, { label: e.target.value })}
            placeholder="e.g. Yes · Approved"
            className="w-full h-9 px-3 rounded-lg border text-xs"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
              Branch Probability (%)
            </label>
            <span className="tabular-nums-mono text-[10px] text-[var(--prism-primary)]">
              Effective: {effectivePct}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={typeof edge.probabilityPct === 'number' ? edge.probabilityPct : ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === '') {
                  onUpdateEdge(edge.id, { probabilityPct: undefined });
                } else {
                  const num = Math.max(0, Math.min(100, Number(raw)));
                  onUpdateEdge(edge.id, {
                    probabilityPct: Number.isNaN(num) ? undefined : num,
                  });
                }
              }}
              placeholder={src?.shape === 'decision' ? 'Auto split' : '100'}
              className="w-full h-9 px-3 rounded-lg border tabular-nums-mono text-xs"
            />
            {typeof edge.probabilityPct === 'number' && (
              <button
                type="button"
                onClick={() => onUpdateEdge(edge.id, { probabilityPct: undefined })}
                className="px-2.5 h-9 rounded-lg border border-[var(--plx-border)] text-[10px] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] shrink-0"
              >
                Auto
              </button>
            )}
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Connector Style
          </label>
          <div className="flex flex-wrap gap-1.5">
            {EDGE_STYLES.map((st) => {
              const active =
                edge.style === st.id || (st.id === 'message' && edge.style === 'dashed');
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdateEdge(edge.id, { style: st.id })}
                  className="py-2 px-2 rounded-lg border text-[11px] font-medium transition-colors"
                  style={{
                    borderColor: active
                      ? st.id === 'friction'
                        ? 'var(--prism-danger)'
                        : 'var(--prism-primary)'
                      : 'var(--plx-border)',
                    color: active
                      ? st.id === 'friction'
                        ? 'var(--prism-danger)'
                        : 'var(--prism-primary)'
                      : 'var(--plx-text-muted)',
                    backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
