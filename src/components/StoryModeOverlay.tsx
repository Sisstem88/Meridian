import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Filter,
  GitBranch,
  Play,
  Users,
  X,
} from 'lucide-react';
import { ProcessMap } from '../types/process';
import { analyseProcessMap, formatCurrencyGbp, formatMinutes } from '../utils/analytics';

interface StoryModeOverlayProps {
  map: ProcessMap;
  activeNodeId: string | null;
  bottlenecksOnly: boolean;
  onSelectNodeId: (nodeId: string) => void;
  onToggleBottlenecksOnly: () => void;
  onExit: () => void;
}

const LANE_LABEL: Record<string, string> = {
  external: 'External',
  internal: 'Internal',
  spine: 'Meridian Spine',
};

const SHAPE_LABEL: Record<string, string> = {
  terminal: 'Event',
  decision: 'Gateway',
  touchpoint: 'Handshake',
  document: 'Data Object',
  action: 'Task',
};

/**
 * Floating presenter HUD for Guided Spine Walkthrough ('Story Mode').
 * Lets stakeholders step stage-by-stage through branches and quantified bottlenecks.
 */
export const StoryModeOverlay: React.FC<StoryModeOverlayProps> = ({
  map,
  activeNodeId,
  bottlenecksOnly,
  onSelectNodeId,
  onToggleBottlenecksOnly,
  onExit,
}) => {
  const analytics = useMemo(() => analyseProcessMap(map), [map]);

  const sequence = useMemo(() => {
    if (!bottlenecksOnly) return analytics.orderedNodes;
    const flagged = analytics.orderedNodes.filter((n) => n.hasFriction);
    return flagged.length > 0 ? flagged : analytics.orderedNodes;
  }, [analytics.orderedNodes, bottlenecksOnly]);

  const currentIndex = useMemo(() => {
    if (sequence.length === 0) return -1;
    const idx = sequence.findIndex((n) => n.id === activeNodeId);
    return idx >= 0 ? idx : 0;
  }, [sequence, activeNodeId]);

  const activeNode = currentIndex >= 0 ? sequence[currentIndex] : null;
  const activeMetrics = activeNode ? analytics.perNode.get(activeNode.id) : undefined;

  // Outgoing branches from this stage (excluding simple self-loops)
  const outgoingBranches = useMemo(() => {
    if (!activeNode) return [];
    const nodeById = new Map(map.nodes.map((n) => [n.id, n]));
    return map.edges
      .filter((e) => e.sourceId === activeNode.id && e.targetId !== activeNode.id)
      .map((edge) => ({
        edge,
        target: nodeById.get(edge.targetId),
      }))
      .filter(
        (item): item is { edge: typeof item.edge; target: NonNullable<typeof item.target> } =>
          Boolean(item.target)
      );
  }, [activeNode, map.edges, map.nodes]);

  const prevNode = currentIndex > 0 ? sequence[currentIndex - 1] : null;
  const nextNode =
    currentIndex >= 0 && currentIndex < sequence.length - 1 ? sequence[currentIndex + 1] : null;

  // Sync active node if filter toggles or activeNodeId is missing
  useEffect(() => {
    if (activeNode && activeNode.id !== activeNodeId) {
      onSelectNodeId(activeNode.id);
    }
  }, [activeNode, activeNodeId, onSelectNodeId]);

  // Keyboard navigation: Left/Right arrows + Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      } else if (e.key === 'ArrowRight') {
        if (nextNode) {
          e.preventDefault();
          onSelectNodeId(nextNode.id);
        }
      } else if (e.key === 'ArrowLeft') {
        if (prevNode) {
          e.preventDefault();
          onSelectNodeId(prevNode.id);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nextNode, prevNode, onExit, onSelectNodeId]);

  if (!activeNode) {
    return (
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 plx-glass rounded-2xl px-5 py-4 border border-[var(--plx-border)] shadow-2xl flex items-center gap-4">
        <span className="text-xs text-[var(--plx-text-muted)]">
          Add stages to this workflow to launch Guided Walkthrough.
        </span>
        <button
          type="button"
          onClick={onExit}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--prism-primary)] text-[var(--plx-bg)]"
        >
          Back to Spine
        </button>
      </div>
    );
  }

  const laneAccent =
    activeNode.lane === 'external'
      ? 'var(--prism-secondary)'
      : activeNode.lane === 'internal'
        ? 'var(--prism-primary)'
        : 'var(--prism-tertiary)';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 w-[min(680px,calc(100vw-2rem))] plx-glass rounded-2xl border shadow-2xl overflow-hidden transition-all"
      style={{
        borderColor: activeNode.hasFriction ? 'rgba(244, 63, 94, 0.45)' : 'var(--plx-border)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
      }}
    >
      {/* Progress hairline */}
      <div className="h-[2px] w-full bg-[var(--plx-surface)]">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${((currentIndex + 1) / Math.max(1, sequence.length)) * 100}%`,
            backgroundColor: activeNode.hasFriction ? 'var(--prism-danger)' : laneAccent,
          }}
        />
      </div>

      {/* Header bar */}
      <div className="px-5 py-2.5 flex items-center justify-between gap-3 border-b border-[var(--plx-border)] bg-[var(--plx-card-header)]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md tabular-nums-mono text-[10px] font-semibold uppercase tracking-wider border border-[var(--plx-border)] bg-[var(--plx-bg)]/60"
            style={{ color: laneAccent }}
          >
            <Play className="w-2.5 h-2.5" />
            {String(currentIndex + 1).padStart(2, '0')} / {String(sequence.length).padStart(2, '0')}
          </span>
          <span
            className="tabular-nums-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md border border-[var(--plx-border)]"
            style={{ color: laneAccent }}
          >
            {LANE_LABEL[activeNode.lane]}
          </span>
          <span className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
            {SHAPE_LABEL[activeNode.shape] || activeNode.shape}
          </span>
          {activeNode.stepCode && (
            <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)] opacity-75 truncate">
              · {activeNode.stepCode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleBottlenecksOnly}
            disabled={analytics.frictionCount === 0}
            title={
              analytics.frictionCount === 0
                ? 'No friction stages flagged in this map'
                : 'Filter walkthrough to bottleneck stages only'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors border ${
              bottlenecksOnly
                ? 'text-[var(--prism-danger)] border-[var(--prism-danger)] bg-[rgba(244,63,94,0.12)]'
                : 'text-[var(--plx-text-muted)] border-[var(--plx-border)] hover:text-[var(--plx-text)]'
            } disabled:opacity-40`}
          >
            <Filter className="w-3 h-3" />
            <span>Bottlenecks ({analytics.frictionCount})</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Exit Walkthrough (Esc)"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-[var(--plx-border)] transition-colors"
          >
            <X className="w-3 h-3" />
            <span className="hidden sm:inline">Esc</span>
          </button>
        </div>
      </div>

      {/* Main narrative content */}
      <div className="px-5 py-3.5 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h3 className="font-display text-base font-bold text-[var(--plx-text)] leading-snug">
              {activeNode.title}
            </h3>
            {activeNode.description && (
              <p className="text-xs text-[var(--plx-text-muted)] leading-relaxed">
                {activeNode.description}
              </p>
            )}
          </div>

          {activeMetrics && (
            <div className="shrink-0 text-right space-y-0.5 bg-[var(--plx-surface)] border border-[var(--plx-border)] rounded-xl px-3 py-2">
              <div className="flex items-center justify-end gap-1.5 tabular-nums-mono text-[11px] text-[var(--plx-text)]">
                <Clock className="w-3 h-3 text-[var(--plx-text-muted)]" />
                <span>{formatMinutes(activeMetrics.touchMinutes)} touch</span>
                {activeMetrics.waitMinutes > 0 && (
                  <span className="text-[var(--prism-danger)]">
                    + {formatMinutes(activeMetrics.waitMinutes)} wait
                  </span>
                )}
              </div>
              <div className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                {formatCurrencyGbp(activeMetrics.singleRunCostGbp)} / run ·{' '}
                {formatCurrencyGbp(activeMetrics.annualCostGbp, true)}/yr
              </div>
            </div>
          )}
        </div>

        {/* Owner + Systems metadata */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {activeNode.owner && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--plx-surface)] border border-[var(--plx-border)] text-[var(--plx-text)]">
              <Users className="w-3 h-3 text-[var(--plx-text-muted)]" />
              {activeNode.owner}
            </span>
          )}
          {activeNode.systems.map((sys) => (
            <span
              key={sys}
              className="px-2 py-1 rounded-lg bg-[var(--plx-surface)] border border-[var(--plx-border)] text-[var(--plx-text-muted)] tabular-nums-mono text-[10px]"
            >
              {sys}
            </span>
          ))}
        </div>

        {/* Friction Alert Callout */}
        {activeNode.hasFriction && (
          <div
            className="rounded-xl px-3.5 py-2.5 border flex items-start justify-between gap-3"
            style={{
              backgroundColor: 'rgba(244, 63, 94, 0.08)',
              borderColor: 'rgba(244, 63, 94, 0.32)',
            }}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--prism-danger)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--prism-danger)] font-semibold">
                  {activeNode.frictionSeverity} Friction Point
                </div>
                <p className="text-xs text-[var(--plx-text)] mt-0.5">
                  {activeNode.frictionNote ||
                    'Delay or manual rework concentrated at this stage.'}
                </p>
              </div>
            </div>
            {activeMetrics && activeMetrics.annualFrictionCostGbp > 0 && (
              <div className="shrink-0 text-right tabular-nums-mono">
                <div className="text-xs font-semibold text-[var(--prism-danger)]">
                  {formatCurrencyGbp(activeMetrics.annualFrictionCostGbp, true)}/yr
                </div>
                <div className="text-[10px] text-[var(--plx-text-muted)]">friction exposure</div>
              </div>
            )}
          </div>
        )}

        {/* Decision / Branch Choices when multiple paths diverge */}
        {outgoingBranches.length > 1 && (
          <div className="pt-0.5 space-y-1.5">
            <div className="flex items-center gap-1.5 tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
              <GitBranch className="w-3 h-3" />
              <span>Follow Branch</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {outgoingBranches.map(({ edge, target }) => (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => onSelectNodeId(target.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--plx-border)] bg-[var(--plx-surface)] hover:border-[var(--prism-primary)] text-[var(--plx-text)] transition-colors"
                >
                  {edge.label && (
                    <span className="tabular-nums-mono text-[10px] text-[var(--prism-primary)]">
                      [{edge.label}]
                    </span>
                  )}
                  <span className="truncate max-w-[210px]">{target.title}</span>
                  <ArrowRight className="w-3 h-3 text-[var(--plx-text-muted)]" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer navigation */}
      <div className="px-5 py-2.5 border-t border-[var(--plx-border)] bg-[var(--plx-card-header)] flex items-center justify-between gap-3">
        <div className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)] truncate">
          Lead Time: <strong className="text-[var(--plx-text)]">{formatMinutes(analytics.totalLeadMinutes)}</strong> ·
          Efficiency: <strong className="text-[var(--plx-text)]">{analytics.efficiencyPct}%</strong> ·
          Boundary Tax: <strong className="text-[var(--plx-text)]">{analytics.boundaryCrossings} crossings</strong>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => prevNode && onSelectNodeId(prevNode.id)}
            disabled={!prevNode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--plx-border)] text-[var(--plx-text)] hover:bg-[var(--plx-surface)] disabled:opacity-35 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={() => (nextNode ? onSelectNodeId(nextNode.id) : onExit())}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--prism-primary)',
              color: 'var(--plx-bg)',
            }}
          >
            <span>{nextNode ? 'Next Stage' : 'Finish'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
