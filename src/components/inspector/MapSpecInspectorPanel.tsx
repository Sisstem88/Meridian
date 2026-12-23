import React from 'react';
import { CheckCircle2, Layers, X } from 'lucide-react';
import { FlowDirection, ProcessMap, ReviewStatus, SelectionTarget } from '../../types/process';

export type MapMetaPatch = Partial<
  Pick<
    ProcessMap,
    | 'code'
    | 'title'
    | 'category'
    | 'description'
    | 'flowDirection'
    | 'monthlyVolume'
    | 'baselineMapId'
    | 'reviewStatus'
    | 'reviewerName'
    | 'reviewNote'
    | 'approvedAt'
  >
>;

export interface MapSpecInspectorPanelProps {
  map: ProcessMap;
  allMaps: ProcessMap[];
  contained?: boolean;
  side?: 'left' | 'right';
  onClose: () => void;
  onSelect: (target: SelectionTarget) => void;
  onUpdateMapMeta: (patch: MapMetaPatch) => void;
  onFlushHistory?: () => void;
}

const REVIEW_STATES: { id: ReviewStatus; label: string; color: string }[] = [
  { id: 'draft', label: 'Draft', color: 'var(--plx-text-muted)' },
  { id: 'in-review', label: 'In Review', color: 'var(--prism-warning)' },
  { id: 'approved', label: 'Approved', color: 'var(--prism-success)' },
];

export const MapSpecInspectorPanel: React.FC<MapSpecInspectorPanelProps> = ({
  map,
  allMaps,
  contained = false,
  side = 'right',
  onClose,
  onSelect,
  onUpdateMapMeta,
  onFlushHistory,
}) => {
  const frictionNodes = map.nodes.filter((n) => n.hasFriction);
  const currentStatus: ReviewStatus = map.reviewStatus ?? 'draft';

  return (
    <aside
      data-testid="map-spec-inspector"
      data-side={side}
      onBlurCapture={onFlushHistory}
      className={
        contained
          ? 'relative w-[310px] shrink-0 h-full border-l border-[var(--plx-border)] bg-[var(--plx-surface)] flex flex-col overflow-hidden'
          : `fixed top-16 ${side === 'left' ? 'left-4' : 'right-4'} bottom-16 w-[340px] z-30 flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)]/95 backdrop-blur-xl shadow-2xl overflow-hidden`
      }
    >
      <div className="px-4 py-3 plx-header-strip flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4" style={{ color: 'var(--prism-primary)' }} />
          <span className="tabular-nums-mono text-[10px] tracking-[0.16em] uppercase text-[var(--prism-primary)]">
            Map Specification
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="grid grid-cols-[90px_1fr] gap-2">
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Code
            </label>
            <input
              type="text"
              value={map.code}
              onChange={(e) => onUpdateMapMeta({ code: e.target.value })}
              className="w-full h-8 px-2.5 rounded-lg border tabular-nums-mono text-xs"
            />
          </div>
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Category
            </label>
            <input
              type="text"
              value={map.category}
              onChange={(e) => onUpdateMapMeta({ category: e.target.value })}
              className="w-full h-8 px-2.5 rounded-lg border text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Workflow Title
          </label>
          <input
            type="text"
            value={map.title}
            onChange={(e) => onUpdateMapMeta({ title: e.target.value })}
            className="w-full h-9 px-2.5 rounded-lg border text-xs"
          />
        </div>

        {/* Review Governance Sign-Off */}
        <div className="p-3 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/70 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
              <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--prism-success)' }} />
              <span>Review Governance</span>
            </span>
            {currentStatus === 'approved' && map.approvedAt && (
              <span className="tabular-nums-mono text-[9.5px] text-[var(--prism-success)]">
                {new Date(map.approvedAt).toLocaleDateString('en-GB')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1">
            {REVIEW_STATES.map((st) => {
              const active = currentStatus === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    onUpdateMapMeta({
                      reviewStatus: st.id,
                      approvedAt:
                        st.id === 'approved'
                          ? map.approvedAt || new Date().toISOString()
                          : undefined,
                    })
                  }
                  className="h-7 rounded-lg border tabular-nums-mono text-[10px] font-medium transition-colors"
                  style={{
                    borderColor: active ? st.color : 'var(--plx-border)',
                    color: active ? st.color : 'var(--plx-text-muted)',
                    backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={map.reviewerName ?? ''}
            onChange={(e) => onUpdateMapMeta({ reviewerName: e.target.value })}
            placeholder="Reviewer / Approver name…"
            className="w-full h-8 px-2.5 rounded-lg border text-xs"
          />

          <textarea
            rows={2}
            value={map.reviewNote ?? ''}
            onChange={(e) => onUpdateMapMeta({ reviewNote: e.target.value })}
            placeholder="Sign-off notes or audit conditions…"
            className="w-full p-2 rounded-lg border text-xs resize-y"
          />
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Flow Vector
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['bottom-to-top', 'top-to-bottom'] as FlowDirection[]).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => onUpdateMapMeta({ flowDirection: dir })}
                className="py-2 px-2 rounded-lg border text-xs font-medium"
                style={{
                  borderColor:
                    map.flowDirection === dir ? 'var(--prism-primary)' : 'var(--plx-border)',
                  color:
                    map.flowDirection === dir ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                  backgroundColor:
                    map.flowDirection === dir ? 'var(--plx-card-header)' : 'transparent',
                }}
              >
                {dir === 'bottom-to-top' ? '↑ Bottom → Top' : '↓ Top → Bottom'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Monthly Run Volume
          </label>
          <input
            type="number"
            min={1}
            value={map.monthlyVolume ?? 24}
            onChange={(e) =>
              onUpdateMapMeta({ monthlyVolume: Math.max(1, Number(e.target.value) || 1) })
            }
            className="w-full h-8 px-2.5 rounded-lg border tabular-nums-mono text-xs"
          />
        </div>

        {allMaps.length > 1 && (
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              As-Is Baseline (Diff Reference)
            </label>
            <select
              value={map.baselineMapId ?? ''}
              onChange={(e) =>
                onUpdateMapMeta({ baselineMapId: e.target.value ? e.target.value : undefined })
              }
              className="w-full h-8 px-2.5 rounded-lg border text-xs bg-[var(--plx-bg)] text-[var(--plx-text)]"
            >
              <option value="">None (Standalone Workflow)</option>
              {allMaps
                .filter((candidate) => candidate.id !== map.id)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.code ? `${candidate.code} · ` : ''}
                    {candidate.title}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Summary
          </label>
          <textarea
            rows={3}
            value={map.description}
            onChange={(e) => onUpdateMapMeta({ description: e.target.value })}
            className="w-full p-2.5 rounded-lg border text-xs leading-relaxed"
          />
        </div>

        <div className="pt-2 border-t border-[var(--plx-border)]">
          <div className="flex items-center justify-between mb-2">
            <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
              Friction Register
            </span>
            <span className="tabular-nums-mono text-[10px]" style={{ color: 'var(--prism-danger)' }}>
              {frictionNodes.length} FLAGGED
            </span>
          </div>

          <div className="space-y-2">
            {frictionNodes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelect({ kind: 'nodes', nodeIds: [n.id] })}
                className="w-full text-left p-2.5 rounded-xl border border-[var(--prism-danger)]/50 bg-[var(--plx-bg)] hover:border-[var(--prism-danger)] transition-colors"
              >
                <div className="flex items-center justify-between text-[10px] tabular-nums-mono">
                  <span className="text-[var(--plx-text-muted)]">{n.stepCode}</span>
                  <span style={{ color: 'var(--prism-danger)' }}>
                    {n.frictionSeverity.toUpperCase()}
                  </span>
                </div>
                <div className="font-display font-semibold text-xs text-[var(--plx-text)] mt-0.5">
                  {n.title}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
