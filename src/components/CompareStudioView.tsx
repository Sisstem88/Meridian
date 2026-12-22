import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  GitCompareArrows,
  Link2,
  Link2Off,
  Lock,
  Maximize,
  Pencil,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MeridianViewState,
  NodeLane,
  PortSide,
  ProcessMap,
  SelectionTarget,
} from '../types/process';
import { formatCurrencyGbp, formatMinutes } from '../utils/analytics';
import { compareProcessMaps } from '../utils/diff';
import { SpineCanvas } from './SpineCanvas';

interface CompareStudioViewProps {
  activeMap: ProcessMap;
  maps: ProcessMap[];
  viewState: MeridianViewState;
  themeMode: 'dark' | 'light';
  selection: SelectionTarget;
  spotlightMetrics: Map<string, string>;
  onSelect: (target: SelectionTarget) => void;
  onCreateToBeVariant: (sourceMapId: string) => void;
  onLinkBaselineMap: (baselineMapId: string | undefined) => void;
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

const noop = () => {};

/**
 * Side-by-side As-Is (read-only left) vs To-Be (live editable right) comparison studio.
 * Both territories retain Meridian's full External | Spine | Internal dual-canvas architecture.
 */
export const CompareStudioView: React.FC<CompareStudioViewProps> = ({
  activeMap,
  maps,
  viewState,
  themeMode,
  selection,
  spotlightMetrics,
  onSelect,
  onCreateToBeVariant,
  onLinkBaselineMap,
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
  const [syncCameras, setSyncCameras] = useState(true);
  const [sharedPan, setSharedPan] = useState({ x: 0, y: 48 });
  const [leftPan, setLeftPan] = useState({ x: 0, y: 48 });
  const [rightPan, setRightPan] = useState({ x: 0, y: 48 });
  const [asIsSelection, setAsIsSelection] = useState<SelectionTarget>(null);

  const baselineMap = useMemo(
    () =>
      activeMap.baselineMapId
        ? maps.find((m) => m.id === activeMap.baselineMapId && m.id !== activeMap.id) ?? null
        : null,
    [maps, activeMap.baselineMapId, activeMap.id]
  );

  // If the current map doesn't link a baseline yet, check if another Vault map already targets it as its As-Is
  const childToBeMap = useMemo(
    () => (!baselineMap ? maps.find((m) => m.baselineMapId === activeMap.id) ?? null : null),
    [maps, baselineMap, activeMap.id]
  );

  const effectiveAsIs = baselineMap ?? (childToBeMap ? activeMap : null);
  const effectiveToBe = baselineMap ? activeMap : childToBeMap;

  const diff = useMemo(() => {
    if (!effectiveAsIs || !effectiveToBe) return null;
    return compareProcessMaps(effectiveAsIs, effectiveToBe, maps);
  }, [effectiveAsIs, effectiveToBe, maps]);

  if (!effectiveAsIs || !effectiveToBe || !diff) {
    const candidateBaselines = maps.filter((m) => m.id !== activeMap.id);
    return (
      <div className="flex-1 h-full overflow-y-auto meridian-dot-grid flex items-center justify-center p-6">
        <div className="max-w-xl w-full plx-glass rounded-2xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-start gap-3.5">
            <div
              className="w-11 h-11 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)] flex items-center justify-center shrink-0"
              style={{ color: 'var(--prism-primary)' }}
            >
              <GitCompareArrows className="w-5 h-5" />
            </div>
            <div>
              <div className="tabular-nums-mono text-[10px] tracking-[0.16em] uppercase text-[var(--prism-primary)]">
                Side-by-Side Scenario Studio
              </div>
              <h2 className="font-display font-bold text-lg text-[var(--plx-text)] mt-0.5">
                Compare As-Is Baseline vs To-Be Target State
              </h2>
              <p className="text-xs text-[var(--plx-text-muted)] mt-1 leading-relaxed">
                Keep your locked As-Is process (External | Spine | Internal) on the left while
                designing and measuring your To-Be workflow on the right with live diff overlays
                and GBP savings deltas.
              </p>
            </div>
          </div>

          <div className="grid gap-3 pt-1">
            <button
              type="button"
              onClick={() => onCreateToBeVariant(activeMap.id)}
              className="w-full p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 hover:bg-[var(--plx-card-header)]"
              style={{
                borderColor: 'var(--prism-primary)',
                backgroundColor: 'var(--plx-card)',
              }}
            >
              <div>
                <div className="font-display font-semibold text-sm text-[var(--plx-text)]">
                  Create Editable To-Be Variant from &ldquo;{activeMap.code || activeMap.title}&rdquo;
                </div>
                <div className="text-[11px] text-[var(--plx-text-muted)] mt-0.5">
                  Locks current map on the left as As-Is and clones an editable To-Be variant on the right.
                </div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0" style={{ color: 'var(--prism-primary)' }} />
            </button>

            {candidateBaselines.length > 0 && (
              <div className="p-3.5 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-surface)] space-y-2">
                <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)]">
                  Or link an existing map as &ldquo;{activeMap.code || activeMap.title}&rdquo;&rsquo;s As-Is Baseline
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) onLinkBaselineMap(e.target.value);
                  }}
                  className="w-full h-9 px-3 rounded-lg border text-xs bg-[var(--plx-bg)] text-[var(--plx-text)]"
                >
                  <option value="" disabled>
                    Choose an As-Is baseline map…
                  </option>
                  {candidateBaselines.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.code ? `${candidate.code} · ` : ''}
                      {candidate.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { summary } = diff;
  const toBeIsEditableActive = effectiveToBe.id === activeMap.id;

  const handleLeftPanChange = (next: { x: number; y: number }) => {
    if (syncCameras) setSharedPan(next);
    else setLeftPan(next);
  };

  const handleRightPanChange = (next: { x: number; y: number }) => {
    if (syncCameras) setSharedPan(next);
    else setRightPan(next);
  };

  const handleResetCameras = () => {
    setSharedPan({ x: 0, y: 48 });
    setLeftPan({ x: 0, y: 48 });
    setRightPan({ x: 0, y: 48 });
    onZoomChange(70);
  };

  const formatSigned = (value: number, suffix = '') =>
    `${value > 0 ? '+' : ''}${value}${suffix}`;

  return (
    <div className="flex-1 h-full flex flex-col overflow-hidden bg-[var(--plx-bg)]">
      {/* Executive Savings Delta Strip */}
      <div className="shrink-0 px-4 py-2 border-b border-[var(--plx-border)] bg-[var(--plx-surface)] flex flex-wrap items-center justify-between gap-3 z-20">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] tabular-nums-mono text-[11px]"
            data-testid="compare-lead-delta"
          >
            <span className="text-[var(--plx-text-muted)]">Lead Time:</span>
            <span>{formatMinutes(summary.asIsAnalytics.totalLeadMinutes)}</span>
            <ArrowRight className="w-3 h-3 text-[var(--plx-text-muted)]" />
            <span className="font-semibold text-[var(--plx-text)]">
              {formatMinutes(summary.toBeAnalytics.totalLeadMinutes)}
            </span>
            <span
              style={{
                color:
                  summary.leadMinutesDelta <= 0
                    ? 'var(--prism-success)'
                    : 'var(--prism-danger)',
              }}
            >
              ({formatSigned(summary.leadMinutesPctDelta, '%')})
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] tabular-nums-mono text-[11px]">
            <span className="text-[var(--plx-text-muted)]">Friction Exposure:</span>
            <span
              className="font-semibold"
              style={{
                color:
                  summary.annualFrictionCostDeltaGbp <= 0
                    ? 'var(--prism-success)'
                    : 'var(--prism-danger)',
              }}
            >
              {summary.annualFrictionCostDeltaGbp <= 0 ? '' : '+'}
              {formatCurrencyGbp(summary.annualFrictionCostDeltaGbp, true)}/yr
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] tabular-nums-mono text-[11px]">
            <span className="text-[var(--plx-text-muted)]">Crossings:</span>
            <span className="text-[var(--plx-text)]">
              {summary.asIsAnalytics.boundaryCrossings} → {summary.toBeAnalytics.boundaryCrossings}
            </span>
            {summary.boundaryCrossingsDelta !== 0 && (
              <span
                style={{
                  color:
                    summary.boundaryCrossingsDelta < 0
                      ? 'var(--prism-success)'
                      : 'var(--prism-warning)',
                }}
              >
                ({formatSigned(summary.boundaryCrossingsDelta)})
              </span>
            )}
          </span>

          <div className="hidden xl:flex items-center gap-1.5 tabular-nums-mono text-[10px]">
            {summary.resolvedFrictionCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full border"
                style={{
                  borderColor: 'var(--prism-success)',
                  color: 'var(--prism-success)',
                }}
              >
                ✓ {summary.resolvedFrictionCount} Resolved
              </span>
            )}
            {summary.addedCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full border"
                style={{
                  borderColor: 'var(--prism-primary)',
                  color: 'var(--prism-primary)',
                }}
              >
                +{summary.addedCount} Added
              </span>
            )}
            {summary.removedCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full border"
                style={{
                  borderColor: 'var(--prism-danger)',
                  color: 'var(--prism-danger)',
                }}
              >
                −{summary.removedCount} Removed
              </span>
            )}
            {summary.changedCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full border"
                style={{
                  borderColor: 'var(--prism-warning)',
                  color: 'var(--prism-warning)',
                }}
              >
                ~{summary.changedCount} Modified
              </span>
            )}
          </div>
        </div>

        {/* Camera Sync + Shared Zoom Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSyncCameras((s) => !s)}
            title="Synchronise pan & zoom across As-Is and To-Be panes"
            className="h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
            style={{
              borderColor: syncCameras ? 'var(--prism-primary)' : 'var(--plx-border)',
              color: syncCameras ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
              backgroundColor: syncCameras ? 'var(--plx-card-header)' : 'transparent',
            }}
          >
            {syncCameras ? <Link2 className="w-3.5 h-3.5" /> : <Link2Off className="w-3.5 h-3.5" />}
            <span>Sync Cameras</span>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-bg)]">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(40, viewState.zoom - 10))}
              title="Zoom out"
              className="h-6 w-6 rounded flex items-center justify-center text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="tabular-nums-mono text-[11px] px-1.5 text-[var(--prism-primary)]">
              {viewState.zoom}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(160, viewState.zoom + 10))}
              title="Zoom in"
              className="h-6 w-6 rounded flex items-center justify-center text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleResetCameras}
              title="Re-align both flows"
              className="h-6 px-2 rounded text-[11px] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] inline-flex items-center gap-1"
            >
              <Maximize className="w-3 h-3" />
              <span className="hidden sm:inline">Align</span>
            </button>
          </div>
        </div>
      </div>

      {/* True 50 / 50 Dual-Territory Side-by-Side Split */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--plx-border)]">
        {/* LEFT HALF: Locked As-Is Baseline */}
        <section className="relative flex flex-col min-h-0 overflow-hidden" data-testid="compare-pane-asis">
          <div className="shrink-0 px-3.5 py-2 border-b border-[var(--plx-border)] bg-[var(--plx-card)]/90 flex items-center justify-between gap-2 z-10">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-3.5 h-3.5 text-[var(--plx-text-muted)] shrink-0" />
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] shrink-0">
                AS-IS BASELINE
              </span>
              <span className="text-xs font-semibold text-[var(--plx-text)] truncate">
                {effectiveAsIs.code ? `${effectiveAsIs.code} · ` : ''}
                {effectiveAsIs.title}
              </span>
            </div>
            <span className="tabular-nums-mono text-[10px] px-2 py-0.5 rounded border border-[var(--plx-border)] text-[var(--plx-text-muted)] shrink-0">
              Read-only
            </span>
          </div>

          <div className="flex-1 min-h-0 flex relative overflow-hidden">
            <SpineCanvas
              map={effectiveAsIs}
              allMaps={maps}
              viewState={viewState}
              themeMode={themeMode}
              selection={asIsSelection}
              readOnly
              controlledPan={syncCameras ? sharedPan : leftPan}
              onPanChange={handleLeftPanChange}
              diffStatusByNodeId={diff.asIsStatusByNodeId}
              hideZoomBar
              onSelect={(sel) => {
                setAsIsSelection(sel);
                if (sel?.kind === 'nodes' && sel.nodeIds.length === 1 && toBeIsEditableActive) {
                  const twinId = diff.matchedAsIsToToBe.get(sel.nodeIds[0]);
                  if (twinId) onSelect({ kind: 'nodes', nodeIds: [twinId] });
                }
              }}
              onUpdateNodesTransform={noop}
              onCreateEdge={noop}
              onInsertIntoEdge={noop}
              onRenameNode={noop}
              onToggleFriction={noop}
              onDuplicateNode={noop}
              onDeleteNode={noop}
              onBatchDeleteNodes={noop}
              onDeleteEdge={noop}
              onToggleFrictionSpotlight={onToggleFrictionSpotlight}
              onZoomChange={onZoomChange}
              onUndo={noop}
              onRedo={noop}
            />
          </div>
        </section>

        {/* RIGHT HALF: Live Editable To-Be Target State */}
        <section className="relative flex flex-col min-h-0 overflow-hidden" data-testid="compare-pane-tobe">
          <div className="shrink-0 px-3.5 py-2 border-b border-[var(--plx-border)] bg-[var(--plx-card)]/90 flex items-center justify-between gap-2 z-10">
            <div className="flex items-center gap-2 min-w-0">
              <Pencil className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--prism-primary)' }} />
              <span
                className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase shrink-0"
                style={{ color: 'var(--prism-primary)' }}
              >
                TO-BE TARGET
              </span>
              <span className="text-xs font-semibold text-[var(--plx-text)] truncate">
                {effectiveToBe.code ? `${effectiveToBe.code} · ` : ''}
                {effectiveToBe.title}
              </span>
            </div>
            <span
              className="tabular-nums-mono text-[10px] px-2 py-0.5 rounded border shrink-0"
              style={{
                borderColor: 'var(--prism-primary)',
                color: 'var(--prism-primary)',
              }}
            >
              {toBeIsEditableActive ? 'Live Editable' : 'Linked To-Be'}
            </span>
          </div>

          <div className="flex-1 min-h-0 flex relative overflow-hidden">
            <SpineCanvas
              map={effectiveToBe}
              allMaps={maps}
              viewState={viewState}
              themeMode={themeMode}
              selection={toBeIsEditableActive ? selection : null}
              readOnly={!toBeIsEditableActive}
              controlledPan={syncCameras ? sharedPan : rightPan}
              onPanChange={handleRightPanChange}
              diffStatusByNodeId={diff.toBeStatusByNodeId}
              hideZoomBar
              spotlightMetrics={spotlightMetrics}
              onSelect={(sel) => {
                if (toBeIsEditableActive) onSelect(sel);
              }}
              onUpdateNodesTransform={toBeIsEditableActive ? onUpdateNodesTransform : noop}
              onCreateEdge={toBeIsEditableActive ? onCreateEdge : noop}
              onInsertIntoEdge={toBeIsEditableActive ? onInsertIntoEdge : noop}
              onRenameNode={toBeIsEditableActive ? onRenameNode : noop}
              onToggleFriction={toBeIsEditableActive ? onToggleFriction : noop}
              onDuplicateNode={toBeIsEditableActive ? onDuplicateNode : noop}
              onDeleteNode={toBeIsEditableActive ? onDeleteNode : noop}
              onBatchDeleteNodes={toBeIsEditableActive ? onBatchDeleteNodes : noop}
              onDeleteEdge={toBeIsEditableActive ? onDeleteEdge : noop}
              onToggleFrictionSpotlight={onToggleFrictionSpotlight}
              onZoomChange={onZoomChange}
              onUndo={toBeIsEditableActive ? onUndo : noop}
              onRedo={toBeIsEditableActive ? onRedo : noop}
            />
          </div>
        </section>
      </div>
    </div>
  );
};
