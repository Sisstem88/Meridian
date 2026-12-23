import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  GitCompareArrows,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ProcessMap } from '../types/process';
import { buildSubProcessHierarchy } from '../utils/subprocess';

interface MapDrawerProps {
  isOpen: boolean;
  side?: 'left' | 'right';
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
  side = 'right',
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
  const [treeMode, setTreeMode] = useState(true);
  const [collapsedParentIds, setCollapsedParentIds] = useState<Set<string>>(() => new Set());

  const hierarchy = useMemo(() => buildSubProcessHierarchy(maps), [maps]);
  const mapById = useMemo(() => new Map(maps.map((m) => [m.id, m])), [maps]);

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

  const toggleCollapse = (parentId: string) => {
    setCollapsedParentIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  const renderMapCard = (map: ProcessMap, depth = 0, visited = new Set<string>()) => {
    const isActive = map.id === activeMapId;
    const frictionCount = map.nodes.filter((n) => n.hasFriction).length;
    const childIds = treeMode && !query.trim() ? hierarchy.childrenByParentId.get(map.id) ?? [] : [];
    const parentCount = hierarchy.parentsByChildId.get(map.id)?.length ?? 0;
    const hasChildren = childIds.length > 0 && !visited.has(map.id);
    const isCollapsed = collapsedParentIds.has(map.id);

    const nextVisited = new Set(visited);
    nextVisited.add(map.id);

    return (
      <div key={`${depth}-${map.id}`} className="space-y-2">
        <div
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
          style={{
            marginLeft: depth > 0 ? `${Math.min(depth, 3) * 16}px` : undefined,
            borderColor: isActive ? 'var(--prism-primary)' : 'var(--plx-border)',
            boxShadow: isActive ? '0 0 14px -4px var(--plx-accent-glow)' : 'none',
          }}
          className="group relative p-3.5 rounded-xl border transition-all cursor-pointer plx-glass"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {hasChildren && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapse(map.id);
                  }}
                  title={isCollapsed ? 'Expand nested sub-processes' : 'Collapse nested sub-processes'}
                  className="p-0.5 rounded hover:bg-[var(--plx-card-header)] text-[var(--plx-text-muted)]"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <span
                className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--plx-border)]"
                style={{ color: isActive ? 'var(--prism-primary)' : 'var(--plx-text-muted)' }}
              >
                {map.code || 'MAP'}
              </span>
              {parentCount > 0 && (
                <span
                  className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                  style={{
                    borderColor: 'var(--prism-primary)',
                    color: 'var(--prism-primary)',
                  }}
                >
                  SUB
                </span>
              )}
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

        {hasChildren && !isCollapsed && (
          <div className="space-y-2 border-l border-[var(--plx-border)]/70 pl-1 ml-2">
            {childIds
              .map((cid) => mapById.get(cid))
              .filter((child): child is ProcessMap => Boolean(child))
              .map((child) => renderMapCard(child, depth + 1, nextVisited))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex ${side === 'left' ? 'justify-start' : 'justify-end'}`}
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" />

      <aside
        data-testid="map-drawer"
        data-side={side}
        className={`relative z-10 w-[340px] max-w-[90vw] h-full flex flex-col ${
          side === 'left' ? 'border-r' : 'border-l'
        } border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl`}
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

        {/* Search & Tree Toggle */}
        <div className="p-3 border-b border-[var(--plx-border)] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[var(--plx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search process maps or codes…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setTreeMode((p) => !p)}
            title={treeMode ? 'Switch to flat list' : 'Group sub-processes under parents'}
            className="h-9 px-2.5 rounded-lg border tabular-nums-mono text-[10px] uppercase tracking-wider transition-colors shrink-0"
            style={{
              borderColor: treeMode ? 'var(--prism-primary)' : 'var(--plx-border)',
              color: treeMode ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
            }}
          >
            {treeMode ? 'Tree' : 'Flat'}
          </button>
        </div>

        {/* Maps List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {treeMode && !query.trim()
            ? hierarchy.rootMapIds
                .map((id) => mapById.get(id))
                .filter((m): m is ProcessMap => Boolean(m))
                .map((map) => renderMapCard(map, 0))
            : filtered.map((map) => renderMapCard(map, 0))}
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
              <span>Reset Workspace</span>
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
