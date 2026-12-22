import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock,
  GitCompareArrows,
  Layers,
  Search,
  Send,
} from 'lucide-react';
import { ProcessMap, ProcessNode } from '../types/process';
import {
  analyseProcessMap,
  formatCurrencyGbp,
  formatMinutes,
} from '../utils/analytics';
import { compareProcessMaps } from '../utils/diff';

interface FlowAuditViewProps {
  map: ProcessMap;
  allMaps?: ProcessMap[];
  baselineMap?: ProcessMap | null;
  onInspectNode: (nodeId: string) => void;
  onOpenSubProcessMap?: (childMapId: string) => void;
  onToggleFriction: (nodeId: string) => void;
  onUpdateMonthlyVolume: (volume: number) => void;
  onOpenCompare?: () => void;
  onOpenCsvCalibration?: () => void;
  onOpenIssueHooks?: () => void;
}

export const FlowAuditView: React.FC<FlowAuditViewProps> = ({
  map,
  allMaps = [],
  baselineMap = null,
  onInspectNode,
  onOpenSubProcessMap,
  onToggleFriction,
  onUpdateMonthlyVolume,
  onOpenCompare,
  onOpenCsvCalibration,
  onOpenIssueHooks,
}) => {
  const [search, setSearch] = useState('');
  const [onlyFriction, setOnlyFriction] = useState(false);
  const [expandedSubNodeIds, setExpandedSubNodeIds] = useState<Set<string>>(() => new Set());

  const analytics = useMemo(() => analyseProcessMap(map, allMaps), [map, allMaps]);
  const scenarioDiff = useMemo(
    () =>
      baselineMap && baselineMap.id !== map.id
        ? compareProcessMaps(baselineMap, map, allMaps)
        : null,
    [baselineMap, map, allMaps]
  );

  const toggleSubExpand = (nodeId: string) => {
    setExpandedSubNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const orderedNodes = useMemo(() => {
    const sorted = [...map.nodes].sort((a, b) =>
      map.flowDirection === 'bottom-to-top' ? b.y - a.y : a.y - b.y
    );
    const q = search.trim().toLowerCase();
    return sorted.filter((n) => {
      if (onlyFriction && !n.hasFriction) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.owner.toLowerCase().includes(q) ||
        n.systems.some((s) => s.toLowerCase().includes(q)) ||
        n.frictionNote.toLowerCase().includes(q)
      );
    });
  }, [map.nodes, map.flowDirection, search, onlyFriction]);

  const laneBadge = (node: ProcessNode) => {
    if (node.lane === 'external') {
      return { label: 'EXT', color: 'var(--prism-secondary)' };
    }
    if (node.lane === 'internal') {
      return { label: 'INT', color: 'var(--prism-primary)' };
    }
    return { label: 'SPINE', color: 'var(--prism-tertiary)' };
  };

  return (
    <div className="flex-1 h-full overflow-y-auto meridian-dot-grid p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* vs As-Is Savings Delta Banner when linked to a Baseline */}
        {scenarioDiff && baselineMap && (
          <div
            data-testid="audit-savings-banner"
            className="plx-glass rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border"
            style={{ borderColor: 'var(--prism-success)' }}
          >
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span
                className="inline-flex items-center gap-1.5 font-display font-bold uppercase tracking-[0.12em] text-[10px]"
                style={{ color: 'var(--prism-success)' }}
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>vs As-Is ({baselineMap.code || baselineMap.title})</span>
              </span>
              <span className="tabular-nums-mono text-[11px] text-[var(--plx-text)] inline-flex items-center gap-1">
                Lead Time: {formatMinutes(scenarioDiff.summary.asIsAnalytics.totalLeadMinutes)}
                <ArrowRight className="w-3 h-3 text-[var(--plx-text-muted)]" />
                <strong>{formatMinutes(scenarioDiff.summary.toBeAnalytics.totalLeadMinutes)}</strong>
                <span
                  style={{
                    color:
                      scenarioDiff.summary.leadMinutesDelta <= 0
                        ? 'var(--prism-success)'
                        : 'var(--prism-danger)',
                  }}
                >
                  ({scenarioDiff.summary.leadMinutesPctDelta > 0 ? '+' : ''}
                  {scenarioDiff.summary.leadMinutesPctDelta}%)
                </span>
              </span>
              <span className="tabular-nums-mono text-[11px]" style={{ color: 'var(--prism-success)' }}>
                Friction:{' '}
                {scenarioDiff.summary.annualFrictionCostDeltaGbp <= 0 ? '' : '+'}
                {formatCurrencyGbp(scenarioDiff.summary.annualFrictionCostDeltaGbp, true)}/yr
              </span>
              <span className="tabular-nums-mono text-[11px] text-[var(--plx-text-muted)]">
                {scenarioDiff.summary.resolvedFrictionCount} friction resolved ·{' '}
                {scenarioDiff.summary.addedCount} added · {scenarioDiff.summary.removedCount} removed
              </span>
            </div>
            {onOpenCompare && (
              <button
                type="button"
                onClick={onOpenCompare}
                className="px-2.5 py-1 rounded-lg border border-[var(--plx-border)] text-[11px] font-medium text-[var(--prism-primary)] hover:bg-[var(--plx-card-header)]"
              >
                Open Side-by-Side
              </button>
            )}
          </div>
        )}

        {/* Quantitative Telemetry KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Lead Time & Process Efficiency */}
          <div className="plx-glass rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
                End-to-End Lead Time
              </span>
              <span
                className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded"
                style={{
                  color:
                    analytics.efficiencyPct >= 40
                      ? 'var(--prism-success)'
                      : 'var(--prism-warning)',
                  backgroundColor: 'var(--plx-card-header)',
                }}
              >
                {analytics.efficiencyPct}% Eff.
              </span>
            </div>
            <div className="mt-2 font-display font-bold text-3xl text-[var(--plx-text)]">
              {formatMinutes(analytics.totalLeadMinutes)}
            </div>
            <div className="mt-1 tabular-nums-mono text-[11px] text-[var(--plx-text-muted)]">
              {formatMinutes(analytics.totalTouchMinutes)} touch ·{' '}
              {formatMinutes(analytics.totalWaitMinutes)} wait
            </div>
          </div>

          {/* 2. Boundary Tax */}
          <div className="plx-glass rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
                Boundary Tax
              </span>
              <span
                className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded"
                style={{
                  color:
                    analytics.handoffTaxRating === 'High'
                      ? 'var(--prism-danger)'
                      : analytics.handoffTaxRating === 'Moderate'
                        ? 'var(--prism-warning)'
                        : 'var(--prism-success)',
                  backgroundColor: 'var(--plx-card-header)',
                }}
              >
                {analytics.handoffTaxRating}
              </span>
            </div>
            <div className="mt-2 font-display font-bold text-3xl text-[var(--plx-text)]">
              {analytics.boundaryCrossings}{' '}
              <span className="text-sm font-normal text-[var(--plx-text-muted)]">
                crossings
              </span>
            </div>
            <div
              className="mt-1 tabular-nums-mono text-[11px]"
              style={{ color: 'var(--prism-secondary)' }}
            >
              +{analytics.systemHops} system hops · score {analytics.handoffTaxScore}
              {analytics.subProcessBoundaryCrossings > 0
                ? ` · incl. ${analytics.subProcessBoundaryCrossings} nested`
                : ''}
            </div>
          </div>

          {/* 3. Annual Friction Exposure */}
          <div className="plx-glass rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
                Annual Friction Cost
              </span>
              <span
                className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded"
                style={{
                  color:
                    analytics.frictionCount > 0
                      ? 'var(--prism-danger)'
                      : 'var(--prism-success)',
                  backgroundColor: 'var(--plx-card-header)',
                }}
              >
                {analytics.frictionCount} flagged
              </span>
            </div>
            <div
              className="mt-2 font-display font-bold text-3xl"
              style={{
                color:
                  analytics.annualFrictionCostGbp > 0
                    ? 'var(--prism-danger)'
                    : 'var(--prism-success)',
              }}
            >
              {formatCurrencyGbp(analytics.annualFrictionCostGbp, true)}
              <span className="text-sm font-normal opacity-75">/yr</span>
            </div>
            <div className="mt-1 tabular-nums-mono text-[11px] text-[var(--plx-text-muted)]">
              {analytics.annualWaitHours.toLocaleString('en-GB')}h annual queue drag
            </div>
          </div>

          {/* 4. Run Volume & Total Cost */}
          <div className="plx-glass rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
                Operating Run Cost
              </span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={analytics.monthlyVolume}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!Number.isNaN(val) && val > 0) onUpdateMonthlyVolume(val);
                  }}
                  title="Monthly workflow runs"
                  className="w-12 h-5 px-1 rounded border text-[10px] tabular-nums-mono text-right"
                />
                <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                  /mo
                </span>
              </div>
            </div>
            <div className="mt-2 font-display font-bold text-3xl text-[var(--plx-text)]">
              {formatCurrencyGbp(analytics.annualCostGbp, true)}
              <span className="text-sm font-normal text-[var(--plx-text-muted)]">/yr</span>
            </div>
            <div
              className="mt-1 tabular-nums-mono text-[11px]"
              style={{ color: 'var(--prism-primary)' }}
            >
              {formatCurrencyGbp(analytics.singleRunCostGbp)} / run ·{' '}
              {formatCurrencyGbp(analytics.monthlyCostGbp)} / mo
            </div>
          </div>
        </div>

        {/* Table Card */}
        <div className="plx-glass rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 plx-header-strip flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-sm text-[var(--plx-text)]">
                Flow Audit &amp; ROI Ledger — {map.title}
              </h3>
              <p className="text-xs text-[var(--plx-text-muted)]">
                Touch vs. wait breakdown, boundary handoffs, and annualised stage cost
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--plx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter stages, owners, systems…"
                  className="h-8 pl-8 pr-3 rounded-lg border text-xs w-56"
                />
              </div>

              <button
                type="button"
                onClick={() => setOnlyFriction((p) => !p)}
                className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                style={{
                  borderColor: onlyFriction ? 'var(--prism-danger)' : 'var(--plx-border)',
                  color: onlyFriction ? 'var(--prism-danger)' : 'var(--plx-text-muted)',
                  backgroundColor: onlyFriction ? 'rgba(244, 63, 94, 0.12)' : 'transparent',
                }}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Bottlenecks Only</span>
              </button>

              {onOpenCsvCalibration && (
                <button
                  type="button"
                  onClick={onOpenCsvCalibration}
                  className="h-8 px-3 rounded-lg border border-[var(--plx-border)] text-xs font-medium text-[var(--plx-text)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  <span>Calibrate CSV</span>
                </button>
              )}

              {onOpenIssueHooks && (
                <button
                  type="button"
                  onClick={onOpenIssueHooks}
                  className="h-8 px-3 rounded-lg border border-[var(--plx-border)] text-xs font-medium text-[var(--plx-text)] hover:border-[var(--prism-danger)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" style={{ color: 'var(--prism-danger)' }} />
                  <span>Issue Hooks ({analytics.frictionCount})</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--plx-border)] tabular-nums-mono text-[10px] uppercase tracking-[0.12em] text-[var(--plx-text-muted)]">
                  <th className="py-3 px-4">Step</th>
                  <th className="py-3 px-4">Lane</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Touch</th>
                  <th className="py-3 px-4">Wait</th>
                  <th className="py-3 px-4">Annual Cost</th>
                  <th className="py-3 px-4">Friction</th>
                  <th className="py-3 px-4 text-right">Canvas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--plx-border)] text-xs">
                {orderedNodes.map((node) => {
                  const badge = laneBadge(node);
                  const metrics = analytics.perNode.get(node.id);
                  const sub = metrics?.subProcess;
                  const canExpand = Boolean(sub?.childAnalytics && sub.childAnalytics.orderedNodes.length > 0);
                  const isExpanded = canExpand && expandedSubNodeIds.has(node.id);
                  const effectiveFriction = node.hasFriction || (sub?.frictionCount ?? 0) > 0;

                  return (
                    <React.Fragment key={node.id}>
                      <tr
                        className="hover:bg-[var(--plx-card-header)]/50 transition-colors"
                      >
                        <td className="py-3 px-4 tabular-nums-mono text-[var(--plx-text-muted)]">
                          <div className="flex items-center gap-1">
                            {canExpand && (
                              <button
                                type="button"
                                onClick={() => toggleSubExpand(node.id)}
                                title={isExpanded ? 'Collapse child stages' : 'Expand nested sub-process stages'}
                                className="p-0.5 rounded hover:bg-[var(--plx-card)] text-[var(--prism-primary)]"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            <span>{node.stepCode}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className="tabular-nums-mono text-[10px] px-2 py-0.5 rounded-md border"
                            style={{
                              borderColor: badge.color,
                              color: badge.color,
                            }}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-[280px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {node.shape === 'subprocess' && (
                              <span
                                className="inline-flex items-center gap-1 tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                                style={{
                                  borderColor: 'var(--prism-primary)',
                                  color: 'var(--prism-primary)',
                                }}
                              >
                                <Layers className="w-2.5 h-2.5" />
                                <span>SUB</span>
                              </span>
                            )}
                            <span className="font-display font-semibold text-[var(--plx-text)]">
                              {node.title}
                            </span>
                          </div>
                          {sub && !sub.isMissing && !sub.isCycle && (
                            <div className="mt-1 flex items-center gap-2 tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)]">
                              <span>{sub.childMapCode} · {sub.stepCount} steps</span>
                              <span>·</span>
                              <span>
                                {[sub.hasExternal ? 'EXT' : null, sub.hasSpine ? 'SPN' : null, sub.hasInternal ? 'INT' : null]
                                  .filter(Boolean)
                                  .join('·') || '—'}
                              </span>
                              <span>·</span>
                              <span>{sub.boundaryCrossings} crossings</span>
                            </div>
                          )}
                          {node.systems.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {node.systems.map((sys, idx) => (
                                <span
                                  key={idx}
                                  className="tabular-nums-mono text-[9.5px] px-1.5 py-0.5 rounded border border-[var(--plx-border)] text-[var(--plx-text-muted)]"
                                >
                                  {sys}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[var(--plx-text-muted)]">
                          {node.owner || '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums-mono text-[var(--plx-text)]">
                          {metrics ? formatMinutes(metrics.touchMinutes) : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums-mono text-[var(--plx-text-muted)]">
                          {metrics ? formatMinutes(metrics.waitMinutes) : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums-mono text-[var(--plx-text)]">
                          {metrics ? formatCurrencyGbp(metrics.annualCostGbp) : '—'}
                          {effectiveFriction && metrics && metrics.annualFrictionCostGbp > 0 && (
                            <div
                              className="text-[10px]"
                              style={{ color: 'var(--prism-danger)' }}
                            >
                              +{formatCurrencyGbp(metrics.annualFrictionCostGbp)} drag
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onToggleFriction(node.id)}
                            className="tabular-nums-mono text-[10px] px-2 py-1 rounded-md border transition-colors"
                            style={{
                              borderColor: effectiveFriction
                                ? 'var(--prism-danger)'
                                : 'var(--plx-border)',
                              color: effectiveFriction
                                ? 'var(--prism-danger)'
                                : 'var(--plx-text-muted)',
                              backgroundColor: effectiveFriction
                                ? 'rgba(244, 63, 94, 0.12)'
                                : 'transparent',
                            }}
                          >
                            {node.hasFriction
                              ? node.frictionSeverity.toUpperCase()
                              : sub?.frictionCount
                                ? `${sub.frictionCount} NESTED`
                                : 'CLEAR'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {sub && !sub.isMissing && !sub.isCycle && onOpenSubProcessMap && (
                              <button
                                type="button"
                                onClick={() => onOpenSubProcessMap(sub.childMapId)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-[11px] text-[var(--prism-primary)] transition-colors"
                              >
                                <span>Drill</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onInspectNode(node.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-[11px] text-[var(--plx-text)] transition-colors"
                            >
                              <span>Locate</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded &&
                        sub?.childAnalytics?.orderedNodes.map((childNode) => {
                          const childBadge = laneBadge(childNode);
                          const childMetrics = sub.childAnalytics?.perNode.get(childNode.id);
                          const scaleFactor =
                            (sub.childAnalytics?.monthlyVolume ?? 24) > 0
                              ? (analytics.monthlyVolume * (metrics?.executionWeight ?? 1)) /
                                (sub.childAnalytics?.monthlyVolume ?? 24)
                              : 1;
                          return (
                            <tr
                              key={`${node.id}:${childNode.id}`}
                              data-testid="audit-sub-row"
                              className="bg-[var(--plx-bg)]/55 text-[11px]"
                            >
                              <td className="py-2 px-4 pl-8 tabular-nums-mono text-[var(--plx-text-muted)]">
                                ↳ {childNode.stepCode}
                              </td>
                              <td className="py-2 px-4">
                                <span
                                  className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                                  style={{
                                    borderColor: childBadge.color,
                                    color: childBadge.color,
                                  }}
                                >
                                  {childBadge.label}
                                </span>
                              </td>
                              <td className="py-2 px-4 text-[var(--plx-text)]">
                                {childNode.title}
                              </td>
                              <td className="py-2 px-4 text-[var(--plx-text-muted)]">
                                {childNode.owner || '—'}
                              </td>
                              <td className="py-2 px-4 tabular-nums-mono text-[var(--plx-text)]">
                                {childMetrics ? formatMinutes(childMetrics.touchMinutes) : '—'}
                              </td>
                              <td className="py-2 px-4 tabular-nums-mono text-[var(--plx-text-muted)]">
                                {childMetrics ? formatMinutes(childMetrics.waitMinutes) : '—'}
                              </td>
                              <td className="py-2 px-4 tabular-nums-mono text-[var(--plx-text)]">
                                {childMetrics
                                  ? formatCurrencyGbp(childMetrics.annualCostGbp * scaleFactor)
                                  : '—'}
                              </td>
                              <td className="py-2 px-4">
                                <span
                                  className="tabular-nums-mono text-[9.5px] px-1.5 py-0.5 rounded border"
                                  style={{
                                    borderColor: childNode.hasFriction
                                      ? 'var(--prism-danger)'
                                      : 'var(--plx-border)',
                                    color: childNode.hasFriction
                                      ? 'var(--prism-danger)'
                                      : 'var(--plx-text-muted)',
                                  }}
                                >
                                  {childNode.hasFriction
                                    ? childNode.frictionSeverity.toUpperCase()
                                    : 'CLEAR'}
                                </span>
                              </td>
                              <td className="py-2 px-4 text-right" />
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
