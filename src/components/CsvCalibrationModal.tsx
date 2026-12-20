import React, { useMemo, useRef, useState } from 'react';
import { Clock, FileSpreadsheet, Upload, X } from 'lucide-react';
import { ProcessMap } from '../types/process';
import { getNodeTouchMinutes, getNodeWaitMinutes } from '../utils/analytics';
import {
  EventLogCalibrationResult,
  buildSampleEventLogCsv,
  calibrateMapFromEventLogCsv,
} from '../utils/eventLog';

interface CsvCalibrationModalProps {
  isOpen: boolean;
  map: ProcessMap;
  onApplyCalibration: (
    updates: { nodeId: string; touchMinutes: number; waitMinutes: number }[],
    monthlyVolume?: number
  ) => void;
  onClose: () => void;
}

/**
 * Interactive CSV event-log calibration modal (`case_id, stage, start, end`).
 * Computes actual Touch & Wait medians/averages and previews stage deltas before applying.
 */
export const CsvCalibrationModal: React.FC<CsvCalibrationModalProps> = ({
  isOpen,
  map,
  onApplyCalibration,
  onClose,
}) => {
  const [csvText, setCsvText] = useState('');
  const [aggregation, setAggregation] = useState<'median' | 'mean'>('median');
  const [applyVolume, setApplyVolume] = useState(false);
  const [nodeOverrides, setNodeOverrides] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo<{
    result: EventLogCalibrationResult | null;
    error: string | null;
  }>(() => {
    if (!csvText.trim()) return { result: null, error: null };
    try {
      return { result: calibrateMapFromEventLogCsv(csvText, map), error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Unable to parse CSV.',
      };
    }
  }, [csvText, map]);

  if (!isOpen) return null;

  const handleUploadCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCsvText(await file.text());
      setNodeOverrides({});
    }
    e.target.value = '';
  };

  const resolvedRows = (parsed.result?.stages ?? []).map((st) => {
    const selectedNodeId =
      st.csvStage in nodeOverrides ? nodeOverrides[st.csvStage] : st.matchedNodeId ?? '';
    const targetNode = map.nodes.find((n) => n.id === selectedNodeId) ?? null;
    const calTouch = Math.round(
      aggregation === 'median' ? st.medianTouchMinutes : st.meanTouchMinutes
    );
    const calWait = Math.round(
      aggregation === 'median' ? st.medianWaitMinutes : st.meanWaitMinutes
    );
    return { st, selectedNodeId, targetNode, calTouch, calWait };
  });

  const applicableUpdates = resolvedRows
    .filter((r) => Boolean(r.selectedNodeId))
    .map((r) => ({
      nodeId: r.selectedNodeId,
      touchMinutes: r.calTouch,
      waitMinutes: r.calWait,
    }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 plx-header-strip flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4" style={{ color: 'var(--prism-primary)' }} />
            <div>
              <h2 className="font-display font-bold text-sm text-[var(--plx-text)]">
                CSV Event-Log Timing Calibration
              </h2>
              <p className="text-[11px] text-[var(--plx-text-muted)]">
                Import real execution logs (<code>case_id, stage, start, end</code>) to replace estimates with measured timings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleUploadCsv}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="h-8 px-3 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] hover:border-[var(--prism-primary)] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                <span>Upload CSV File…</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(buildSampleEventLogCsv(map));
                  setNodeOverrides({});
                }}
                className="h-8 px-3 rounded-lg border border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Load Sample Log</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="tabular-nums-mono text-[10px] uppercase text-[var(--plx-text-muted)]">
                Metric:
              </span>
              {(['median', 'mean'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAggregation(mode)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-medium capitalize"
                  style={{
                    borderColor:
                      aggregation === mode ? 'var(--prism-primary)' : 'var(--plx-border)',
                    color:
                      aggregation === mode ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                    backgroundColor:
                      aggregation === mode ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={'case_id,stage,start,end\nCASE-001,Intake Handshake & Validation,2026-12-01T09:00:00Z,2026-12-01T09:18:00Z'}
            className="w-full p-3 rounded-xl border font-mono text-[11px] bg-[var(--plx-bg)] text-[var(--plx-text)]"
          />

          {parsed.error && (
            <div
              className="p-3 rounded-xl border text-xs"
              style={{
                borderColor: 'var(--prism-danger)',
                color: 'var(--prism-danger)',
                backgroundColor: 'rgba(244, 63, 94, 0.08)',
              }}
            >
              {parsed.error}
            </div>
          )}

          {parsed.result && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="tabular-nums-mono text-[11px] text-[var(--plx-text-muted)]">
                  Parsed <strong>{parsed.result.validRows}</strong> events across{' '}
                  <strong>{parsed.result.caseCount}</strong> cases
                  {parsed.result.estimatedMonthlyVolume !== null && (
                    <span>
                      {' '}
                      · Est. volume: <strong>{parsed.result.estimatedMonthlyVolume}/mo</strong>
                    </span>
                  )}
                </div>
                {parsed.result.estimatedMonthlyVolume !== null && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--plx-text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyVolume}
                      onChange={(e) => setApplyVolume(e.target.checked)}
                    />
                    <span>Update monthly volume ({parsed.result.estimatedMonthlyVolume}/mo)</span>
                  </label>
                )}
              </div>

              <div className="border border-[var(--plx-border)] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--plx-card)] border-b border-[var(--plx-border)] tabular-nums-mono text-[10px] uppercase text-[var(--plx-text-muted)]">
                      <th className="p-2.5">CSV Stage</th>
                      <th className="p-2.5">Mapped Meridian Node</th>
                      <th className="p-2.5 text-right">Cases</th>
                      <th className="p-2.5 text-right">Touch (Est → Cal)</th>
                      <th className="p-2.5 text-right">Wait (Est → Cal)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--plx-border)]/60">
                    {resolvedRows.map(({ st, selectedNodeId, targetNode, calTouch, calWait }) => (
                      <tr key={st.csvStage}>
                        <td className="p-2.5 font-medium text-[var(--plx-text)]">
                          {st.csvStage}
                        </td>
                        <td className="p-2.5">
                          <select
                            value={selectedNodeId}
                            onChange={(e) =>
                              setNodeOverrides((prev) => ({
                                ...prev,
                                [st.csvStage]: e.target.value,
                              }))
                            }
                            className="w-full h-7 px-2 rounded border text-[11px] bg-[var(--plx-bg)] text-[var(--plx-text)]"
                          >
                            <option value="">Ignore / Unmatched</option>
                            {map.nodes.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.stepCode} · {n.title}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2.5 text-right tabular-nums-mono text-[var(--plx-text-muted)]">
                          {st.caseCount}
                        </td>
                        <td className="p-2.5 text-right tabular-nums-mono">
                          {targetNode ? `${getNodeTouchMinutes(targetNode)}m → ` : ''}
                          <strong style={{ color: 'var(--prism-primary)' }}>{calTouch}m</strong>
                        </td>
                        <td className="p-2.5 text-right tabular-nums-mono">
                          {targetNode ? `${getNodeWaitMinutes(targetNode)}m → ` : ''}
                          <strong style={{ color: 'var(--prism-secondary)' }}>{calWait}m</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[var(--plx-border)] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--plx-text-muted)]">
            {applicableUpdates.length} matched stage{applicableUpdates.length === 1 ? '' : 's'} ready to update
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-lg border border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={applicableUpdates.length === 0}
              onClick={() => {
                onApplyCalibration(
                  applicableUpdates,
                  applyVolume ? parsed.result?.estimatedMonthlyVolume ?? undefined : undefined
                );
                onClose();
              }}
              className="h-8 px-4 rounded-lg text-xs font-semibold disabled:opacity-40"
              style={{
                backgroundColor: 'var(--prism-primary)',
                color: '#0f172a',
              }}
            >
              Apply Calibrated Timings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
