import React, { useMemo, useState } from 'react';
import { Copy, GitCompareArrows, Layers, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { ProcessMap } from '../types/process';

interface MapDrawerProps {
  isOpen: boolean;
  maps: ProcessMap[];
  activeMapId: string;
  onClose: () => void;
  onSelectMap: (mapId: string) => void;
  onCreateMap: () => void;
  onCreateToBeVariant: (mapId: string) => void;
  onDuplicateMap: (mapId: string) => void;
  onDeleteMap: (mapId: string) => void;
  onResetSamples: () => void;
}

export const MapDrawer: React.FC<MapDrawerProps> = ({
  isOpen,
  maps,
  activeMapId,
  onClose,
  onSelectMap,
  onCreateMap,
  onCreateToBeVariant,
  onDuplicateMap,
  onDeleteMap,
  onResetSamples,
}) => {
  const [query, setQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return maps;
    return maps.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }, [maps, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex" onClick={onClose}>
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" />

      <aside
        className="relative z-10 w-[340px] max-w-[90vw] h-full flex flex-col border-r border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 plx-header-strip flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4" style={{ color: 'var(--prism-primary)' }} />
            <div>
              <h2 className="font-display font-bold text-sm text-[var(--plx-text)]">Maps Vault</h2>
              <p className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                {maps.length} LOCAL WORKFLOWS
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCreateMap}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-semibold text-slate-950"
              style={{ backgroundColor: 'var(--prism-primary)' }}
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
              <span>New</span>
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

        {/* Search */}
        <div className="p-3 border-b border-[var(--plx-border)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--plx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search process maps or codes…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border text-xs"
            />
          </div>
        </div>

        {/* Maps List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {filtered.map((map) => {
            const isActive = map.id === activeMapId;
            const frictionCount = map.nodes.filter((n) => n.hasFriction).length;
            return (
              <div
                key={map.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onSelectMap(map.id);
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMap(map.id);
                    onClose();
                  }
                }}
                className="group relative p-3.5 rounded-xl border transition-all cursor-pointer plx-glass"
                style={{
                  borderColor: isActive ? 'var(--prism-primary)' : 'var(--plx-border)',
                  boxShadow: isActive ? '0 0 14px -4px var(--plx-accent-glow)' : 'none',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--plx-border)]"
                      style={{ color: isActive ? 'var(--prism-primary)' : 'var(--plx-text-muted)' }}
                    >
                      {map.code || 'MAP'}
                    </span>
                    {map.baselineMapId && (
                      <span
                        className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                        style={{
                          borderColor: 'var(--prism-success)',
                          color: 'var(--prism-success)',
                          backgroundColor: 'rgba(16, 185, 129, 0.1)',
                        }}
                      >
                        TO-BE
                      </span>
                    )}
                    {map.reviewStatus === 'approved' && (
                      <span
                        className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                        style={{
                          borderColor: 'var(--prism-success)',
                          color: 'var(--prism-success)',
                        }}
                      >
                        ✓ APPROVED
                      </span>
                    )}
                    {map.reviewStatus === 'in-review' && (
                      <span
                        className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                        style={{
                          borderColor: 'var(--prism-warning)',
                          color: 'var(--prism-warning)',
                        }}
                      >
                        REVIEW
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                      {map.nodes.length} shapes
                    </span>
                    {frictionCount > 0 && (
                      <span
                        className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded"
                        style={{
                          color: 'var(--prism-danger)',
                          backgroundColor: 'rgba(244, 63, 94, 0.14)',
                        }}
                      >
                        {frictionCount}F
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="font-display font-bold text-sm text-[var(--plx-text)] leading-snug">
                  {map.title}
                </h3>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--plx-text-muted)] truncate">
                    {map.category || 'Workflow'}
                  </span>

                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCreateToBeVariant(map.id);
                      }}
                      title="Create To-Be scenario & compare side-by-side"
                      className="p-1 rounded-md border border-[var(--plx-border)] bg-[var(--plx-surface)] text-[var(--plx-text-muted)] hover:text-[var(--prism-primary)]"
                    >
                      <GitCompareArrows className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateMap(map.id);
                      }}
                      title="Duplicate map"
                      className="p-1 rounded-md border border-[var(--plx-border)] bg-[var(--plx-surface)] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {maps.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteMap(map.id);
                        }}
                        title="Delete map"
                        className="p-1 rounded-md border border-[var(--plx-border)] bg-[var(--plx-surface)] text-[var(--plx-text-muted)] hover:text-[var(--prism-danger)]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[var(--plx-border)]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full h-8 rounded-lg border border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Sample Workflows</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetSamples();
                  setConfirmReset(false);
                }}
                className="flex-1 h-8 rounded-lg border text-xs font-semibold"
                style={{
                  borderColor: 'var(--prism-danger)',
                  color: 'var(--prism-danger)',
                  backgroundColor: 'rgba(244, 63, 94, 0.1)',
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 h-8 rounded-lg border border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
