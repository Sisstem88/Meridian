import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  GitBranch,
  Layers,
  Play,
  Users,
  X,
} from 'lucide-react';
import { ProcessMap } from '../types/process';
import { analyseProcessMap, formatCurrencyGbp, formatMinutes } from '../utils/analytics';

interface StoryModeOverlayProps {
  map: ProcessMap;
  allMaps?: ProcessMap[];
  activeNodeId: string | null;
  bottlenecksOnly: boolean;
  canReturnToParent?: boolean;
  onSelectNodeId: (nodeId: string) => void;
  onToggleBottlenecksOnly: () => void;
  onStepIntoSubProcess?: (childMapId: string) => void;
  onReturnToParent?: () => void;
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
  subprocess: 'Sub-Process',
};

/**
 * Floating presenter HUD for Guided Spine Walkthrough ('Story Mode').
 * Lets stakeholders step stage-by-stage through branches and quantified bottlenecks.
 */
export const StoryModeOverlay: React.FC<StoryModeOverlayProps> = ({
  map,
  allMaps = [],
  activeNodeId,
  bottlenecksOnly,
  canReturnToParent = false,
  onSelectNodeId,
  onToggleBottlenecksOnly,
  onStepIntoSubProcess,
  onReturnToParent,
  onExit,
}) => {
  const [showDetails, setShowDetails] = React.useState(false);
  const analytics = useMemo(() => analyseProcessMap(map, allMaps), [map, allMaps]);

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
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(780px,calc(100vw-2rem))] plx-glass rounded-xl border shadow-2xl overflow-hidden transition-all"
      style={{
        borderColor: activeNode.hasFriction ? 'rgba(244, 63, 94, 0.45)' : 'var(--plx-border)',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.38)',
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

      {/* Expandable Detail Drawer (shape type, territory, description, telemetry & friction) */}
      {showDetails && (
        <div className="px-4 py-3 border-b border-[var(--plx-border)] bg-[var(--plx-bg)]/60 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className="tabular-nums-mono text-[9.5px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-[var(--plx-border)]"
                style={{ color: laneAccent }}
              >
                {LANE_LABEL[activeNode.lane]}
              </span>
              <span className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text)] font-semibold">
                {SHAPE_LABEL[activeNode.shape] || activeNode.shape}
              </span>
              {activeNode.stepCode && (
                <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                  · Step {activeNode.stepCode}
                </span>
              )}
            </div>

            {activeMetrics && (
              <span className="inline-flex items-center gap-1.5 tabular-nums-mono text-[10.5px] text-[var(--plx-text)]">
                <Clock className="w-3 h-3 text-[var(--plx-text-muted)]" />
                <span>{formatMinutes(activeMetrics.touchMinutes)} touch</span>
                {activeMetrics.waitMinutes > 0 && (
                  <span className="text-[var(--prism-danger)]">
                    + {formatMinutes(activeMetrics.waitMinutes)} wait
                  </span>
                )}
                <span className="opacity-50">·</span>
                <span>{formatCurrencyGbp(activeMetrics.singleRunCostGbp)}/run</span>
                <span className="opacity-50">·</span>
                <span style={{ color: 'var(--prism-primary)' }}>
                  {formatCurrencyGbp(activeMetrics.annualCostGbp, true)}/yr
                </span>
              </span>
            )}
          </div>

          {activeNode.description && (
            <p className="text-[var(--plx-text-muted)] leading-relaxed">
              {activeNode.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
            {activeNode.owner && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--plx-surface)] border border-[var(--plx-border)] text-[var(--plx-text)]">
                <Users className="w-3 h-3 text-[var(--plx-text-muted)]" />
                {activeNode.owner}
              </span>
            )}
            {activeNode.systems.map((sys) => (
              <span
                key={sys}
                className="px-2 py-0.5 rounded-md bg-[var(--plx-surface)] border border-[var(--plx-border)] text-[var(--plx-text-muted)] tabular-nums-mono text-[10px]"
              >
                {sys}
              </span>
            ))}
            <span className="ml-auto tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
              Flow: {formatMinutes(analytics.totalLeadMinutes)} · {analytics.efficiencyPct}% Eff · {analytics.boundaryCrossings} crossings
            </span>
          </div>

          {activeNode.hasFriction && activeNode.frictionNote && (
            <div
              className="rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px]"
              style={{
                backgroundColor: 'rgba(244, 63, 94, 0.08)',
                borderColor: 'rgba(244, 63, 94, 0.3)',
              }}
            >
              <span className="text-[var(--plx-text)]">
                <strong className="uppercase text-[var(--prism-danger)] mr-1.5">
                  {activeNode.frictionSeverity}:
                </strong>
                {activeNode.frictionNote}
              </span>
              {activeMetrics && activeMetrics.annualFrictionCostGbp > 0 && (
                <span className="shrink-0 tabular-nums-mono font-semibold text-[var(--prism-danger)]">
                  {formatCurrencyGbp(activeMetrics.annualFrictionCostGbp, true)}/yr
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Slim Single-Strip Presenter Bar */}
      <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Step Counter + Uncluttered Stage Name */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md tabular-nums-mono text-[10px] font-semibold border border-[var(--plx-border)] bg-[var(--plx-bg)]/60 shrink-0"
            style={{ color: laneAccent }}
          >
            <Play className="w-2.5 h-2.5" />
            {String(currentIndex + 1).padStart(2, '0')} / {String(sequence.length).padStart(2, '0')}
          </span>

          <h3 className="font-display text-sm font-bold text-[var(--plx-text)] truncate min-w-0">
            {activeNode.title}
          </h3>

          {activeNode.hasFriction && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded tabular-nums-mono text-[9.5px] font-semibold uppercase shrink-0"
              style={{
                color: 'var(--prism-danger)',
                backgroundColor: 'rgba(244, 63, 94, 0.14)',
              }}
            >
              <AlertTriangle className="w-2.5 h-2.5" />
              <span>{activeNode.frictionSeverity}</span>
            </span>
          )}
        </div>

        {/* Right: Compact Navigation & Filter Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canReturnToParent && onReturnToParent && (
            <button
              type="button"
              onClick={onReturnToParent}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[var(--plx-border)] text-[var(--prism-primary)] hover:border-[var(--prism-primary)] transition-colors"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Parent</span>
            </button>
          )}

          {activeNode.shape === 'subprocess' &&
            activeMetrics?.subProcess &&
            !activeMetrics.subProcess.isMissing &&
            !activeMetrics.subProcess.isCycle &&
            onStepIntoSubProcess && (
              <button
                type="button"
                onClick={() => onStepIntoSubProcess(activeMetrics.subProcess!.childMapId)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-950"
                style={{ backgroundColor: 'var(--prism-primary)' }}
                title={`Step into ${activeMetrics.subProcess.childMapTitle}`}
              >
                <Layers className="w-3 h-3" />
                <span>Step Into Sub-Process</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            title={showDetails ? 'Hide stage details' : 'Show shape & stage details'}
            aria-expanded={showDetails}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
              showDetails
                ? 'border-[var(--prism-primary)] text-[var(--prism-primary)] bg-[var(--plx-card-header)]'
                : 'border-[var(--plx-border)] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]'
            }`}
          >
            {showDetails ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            <span className="hidden sm:inline">Details</span>
          </button>

          <button
            type="button"
            onClick={onToggleBottlenecksOnly}
            disabled={analytics.frictionCount === 0}
            title={
              analytics.frictionCount === 0
                ? 'No friction stages flagged in this map'
                : 'Filter walkthrough to bottleneck stages only'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors border ${
              bottlenecksOnly
                ? 'text-[var(--prism-danger)] border-[var(--prism-danger)] bg-[rgba(244,63,94,0.12)]'
                : 'text-[var(--plx-text-muted)] border-[var(--plx-border)] hover:text-[var(--plx-text)]'
            } disabled:opacity-40`}
          >
            <Filter className="w-3 h-3" />
            <span>Bottlenecks ({analytics.frictionCount})</span>
          </button>

          <div className="h-4 w-px bg-[var(--plx-border)] mx-0.5" />

          <button
            type="button"
            onClick={() => prevNode && onSelectNodeId(prevNode.id)}
            disabled={!prevNode}
            title="Previous stage (Left Arrow)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[var(--plx-border)] text-[var(--plx-text)] hover:bg-[var(--plx-surface)] disabled:opacity-35 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>
          <button
            type="button"
            onClick={() => (nextNode ? onSelectNodeId(nextNode.id) : onExit())}
            title={nextNode ? 'Next stage (Right Arrow)' : 'Finish Walkthrough'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--prism-primary)',
              color: 'var(--plx-bg)',
            }}
          >
            <span>{nextNode ? 'Next' : 'Finish'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Exit Walkthrough (Esc)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-[var(--plx-border)] transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Slim Inline Branch Strip (only when diverging at a Gateway) */}
      {outgoingBranches.length > 1 && (
        <div className="px-3.5 py-1.5 border-t border-[var(--plx-border)] bg-[var(--plx-card-header)]/70 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 tabular-nums-mono text-[9.5px] uppercase tracking-wider text-[var(--plx-text-muted)] mr-1">
            <GitBranch className="w-3 h-3" />
            <span>Branch:</span>
          </span>
          {outgoingBranches.map(({ edge, target }) => (
            <button
              key={edge.id}
              type="button"
              onClick={() => onSelectNodeId(target.id)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium border border-[var(--plx-border)] bg-[var(--plx-surface)] hover:border-[var(--prism-primary)] text-[var(--plx-text)] transition-colors"
            >
              {edge.label && (
                <span className="tabular-nums-mono text-[9.5px] text-[var(--prism-primary)]">
                  [{edge.label}]
                </span>
              )}
              <span className="truncate max-w-[180px]">{target.title}</span>
              <ArrowRight className="w-2.5 h-2.5 text-[var(--plx-text-muted)]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
