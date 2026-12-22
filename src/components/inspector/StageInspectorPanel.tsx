import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Copy, Layers, Link2, Maximize2, Plus, Trash2, X } from 'lucide-react';
import {
  EventRole,
  EventTrigger,
  FrictionSeverity,
  GatewayKind,
  NodeLane,
  ProcessMap,
  ProcessNode,
  ShapeKind,
  TaskKind,
} from '../../types/process';
import {
  analyseProcessMap,
  formatCurrencyGbp,
  formatMinutes,
  getNodeHourlyRate,
  getNodeTouchMinutes,
  getNodeWaitMinutes,
} from '../../utils/analytics';
import { buildFrictionTicket } from '../../utils/issueHooks';
import {
  SUBPROCESS_NODE_DIMENSIONS,
  getAvailableSubProcessTargets,
} from '../../utils/subprocess';

const SHAPES: { id: ShapeKind; label: string }[] = [
  { id: 'action', label: 'Task' },
  { id: 'terminal', label: 'Event ○' },
  { id: 'decision', label: 'Gateway ◇' },
  { id: 'document', label: 'Data Obj' },
  { id: 'touchpoint', label: 'Touchpoint' },
  { id: 'subprocess', label: 'Sub-Proc' },
];

const EVENT_ROLES: { id: EventRole; label: string }[] = [
  { id: 'start', label: 'Start ○' },
  { id: 'intermediate', label: 'Mid ◎' },
  { id: 'end', label: 'End ◉' },
];

const EVENT_TRIGGERS: { id: EventTrigger; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'message', label: 'Message' },
  { id: 'timer', label: 'Timer' },
  { id: 'rule', label: 'Rule' },
];

const TASK_KINDS: { id: TaskKind; label: string }[] = [
  { id: 'manual', label: 'Manual' },
  { id: 'service', label: 'Auto' },
  { id: 'rule', label: 'Rule' },
  { id: 'loop', label: 'Loop ↻' },
];

const GATEWAY_KINDS: { id: GatewayKind; label: string }[] = [
  { id: 'xor', label: 'XOR (×)' },
  { id: 'and', label: 'AND (+)' },
  { id: 'or', label: 'OR (○)' },
];

const LANES: { id: NodeLane; label: string }[] = [
  { id: 'external', label: 'EXT' },
  { id: 'spine', label: 'SPINE' },
  { id: 'internal', label: 'INT' },
];

const SEVERITIES: { id: FrictionSeverity; label: string }[] = [
  { id: 'minor', label: 'Minor' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'critical', label: 'Critical' },
];

export interface StageInspectorPanelProps {
  map: ProcessMap;
  allMaps?: ProcessMap[];
  node: ProcessNode;
  contained?: boolean;
  onClose: () => void;
  onUpdateNode: (nodeId: string, patch: Partial<ProcessNode>) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onCreateEdge: (sourceId: string, targetId: string) => void;
  onOpenSubProcess?: (nodeId: string) => void;
  onCreateLinkedSubProcess?: (nodeId: string) => void;
  onFlushHistory?: () => void;
}

export const StageInspectorPanel: React.FC<StageInspectorPanelProps> = ({
  map,
  allMaps = [],
  node,
  contained = false,
  onClose,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  onCreateEdge,
  onOpenSubProcess,
  onCreateLinkedSubProcess,
  onFlushHistory,
}) => {
  const [newSystem, setNewSystem] = useState('');
  const [connectTargetId, setConnectTargetId] = useState('');
  const [copiedTicketType, setCopiedTicketType] = useState<'md' | 'jira' | null>(null);

  const subProcessSummary = useMemo(() => {
    if (node.shape !== 'subprocess') return undefined;
    return analyseProcessMap(map, allMaps).perNode.get(node.id)?.subProcess;
  }, [node.shape, node.id, map, allMaps]);

  const availableTargets = useMemo(() => {
    if (node.shape !== 'subprocess') return [];
    return getAvailableSubProcessTargets(map.id, allMaps);
  }, [node.shape, map.id, allMaps]);

  const isAutoRollupActive = Boolean(
    node.shape === 'subprocess' &&
      subProcessSummary &&
      !subProcessSummary.isMissing &&
      !subProcessSummary.isCycle &&
      !node.subProcessManualOverride
  );

  const handleAddSystem = () => {
    const trimmed = newSystem.trim();
    if (!trimmed) return;
    if (!node.systems.includes(trimmed)) {
      onUpdateNode(node.id, { systems: [...node.systems, trimmed] });
    }
    setNewSystem('');
  };

  const handleChangeLane = (lane: NodeLane) => {
    const targetX =
      lane === 'spine'
        ? 0
        : lane === 'external'
          ? node.x < -60
            ? node.x
            : -285
          : node.x > 60
            ? node.x
            : 285;
    onUpdateNode(node.id, { lane, x: targetX });
  };

  const handleChangeShape = (shape: ShapeKind) => {
    const dims =
      shape === 'terminal'
        ? { width: 68, height: 68 }
        : shape === 'decision'
          ? { width: 72, height: 72 }
          : shape === 'document'
            ? { width: 224, height: 66 }
            : shape === 'touchpoint'
              ? { width: 304, height: 74 }
              : shape === 'subprocess'
                ? SUBPROCESS_NODE_DIMENSIONS
                : { width: 296, height: 76 };
    onUpdateNode(node.id, { shape, ...dims });
    if (shape === 'subprocess' && !node.subProcessMapId && onCreateLinkedSubProcess) {
      onCreateLinkedSubProcess(node.id);
    }
  };

  const handleCopyTicket = (mode: 'md' | 'jira') => {
    const ticket = buildFrictionTicket(map, node);
    const payload = mode === 'jira' ? JSON.stringify(ticket.jira, null, 2) : ticket.markdown;
    navigator.clipboard?.writeText(payload).catch(() => {});
    setCopiedTicketType(mode);
    window.setTimeout(() => setCopiedTicketType(null), 1500);
  };

  return (
    <aside
      onBlurCapture={onFlushHistory}
      className={
        contained
          ? 'relative w-[310px] shrink-0 h-full border-l border-[var(--plx-border)] bg-[var(--plx-surface)] flex flex-col overflow-hidden'
          : 'fixed top-16 right-4 bottom-16 w-[340px] z-30 flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)]/95 backdrop-blur-xl shadow-2xl overflow-hidden'
      }
    >
      <div className="px-4 py-3 plx-header-strip flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="tabular-nums-mono text-[10px] tracking-[0.16em] uppercase text-[var(--prism-primary)]">
            STAGE {node.stepCode}
          </span>
          <span className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--plx-border)] text-[var(--plx-text-muted)] uppercase">
            {node.shape}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDuplicateNode(node.id)}
            title="Duplicate shape"
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteNode(node.id)}
            title="Delete shape"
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
        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Geometric Shape
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {SHAPES.map((s) => {
              const active = node.shape === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleChangeShape(s.id)}
                  className="py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors"
                  style={{
                    borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                    color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                    backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {node.shape === 'subprocess' && (
          <div className="rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase">
                  Linked Sub-Process
                </span>
              </div>
              {subProcessSummary && !subProcessSummary.isMissing && !subProcessSummary.isCycle && (
                <span className="tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)]">
                  {subProcessSummary.stepCount} steps
                </span>
              )}
            </div>

            <select
              value={node.subProcessMapId ?? ''}
              onChange={(e) =>
                onUpdateNode(node.id, {
                  subProcessMapId: e.target.value || undefined,
                })
              }
              className="w-full h-8 px-2 rounded-lg border text-xs"
            >
              <option value="">Select linked workflow…</option>
              {availableTargets.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.code ? `${candidate.code} · ` : ''}
                  {candidate.title}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              {onOpenSubProcess && node.subProcessMapId && (
                <button
                  type="button"
                  onClick={() => onOpenSubProcess(node.id)}
                  className="flex-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-950 inline-flex items-center justify-center gap-1.5"
                  style={{ backgroundColor: 'var(--prism-primary)' }}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Open Sub-Canvas</span>
                </button>
              )}
              {onCreateLinkedSubProcess && (
                <button
                  type="button"
                  onClick={() => onCreateLinkedSubProcess(node.id)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-xs font-medium text-[var(--plx-text)] inline-flex items-center justify-center gap-1 shrink-0"
                  title="Create a brand-new child map and link it here"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Map</span>
                </button>
              )}
            </div>

            {subProcessSummary && !subProcessSummary.isMissing && !subProcessSummary.isCycle && (
              <div className="pt-1 border-t border-[var(--plx-border)]/70 flex items-center justify-between text-[10px] tabular-nums-mono text-[var(--plx-text-muted)]">
                <span>
                  Rollup: {formatMinutes(subProcessSummary.touchMinutes + subProcessSummary.waitMinutes)} ·{' '}
                  {formatCurrencyGbp(subProcessSummary.singleRunCostGbp)}/run
                </span>
                <span>{subProcessSummary.boundaryCrossings} crossings</span>
              </div>
            )}

            <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
              <span className="text-[11px] text-[var(--plx-text-muted)]">
                Manual time &amp; cost override
              </span>
              <input
                type="checkbox"
                checked={Boolean(node.subProcessManualOverride)}
                onChange={(e) =>
                  onUpdateNode(node.id, { subProcessManualOverride: e.target.checked })
                }
                className="rounded border-[var(--plx-border)]"
              />
            </label>
          </div>
        )}

        {node.shape === 'terminal' && (
          <div className="space-y-3">
            <div>
              <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
                BPMN Event Ring
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {EVENT_ROLES.map((r) => {
                  const currentRole =
                    node.eventRole ??
                    (node.stepCode === 'B' ? 'end' : node.stepCode === 'A' ? 'start' : 'intermediate');
                  const active = currentRole === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onUpdateNode(node.id, { eventRole: r.id })}
                      className="py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                        color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                        backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                      }}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
                Event Trigger Symbol
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {EVENT_TRIGGERS.map((t) => {
                  const active = (node.eventTrigger ?? 'none') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdateNode(node.id, { eventTrigger: t.id })}
                      className="py-1.5 px-1.5 rounded-lg border text-[11px] font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                        color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                        backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {(node.shape === 'action' || node.shape === 'touchpoint') && (
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              BPMN Task Type
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {TASK_KINDS.map((k) => {
                const active = (node.taskKind ?? 'manual') === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => onUpdateNode(node.id, { taskKind: k.id })}
                    className="py-1.5 px-1.5 rounded-lg border text-[11px] font-medium transition-colors"
                    style={{
                      borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                      color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                      backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                    }}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {node.shape === 'decision' && (
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              BPMN Gateway Logic
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {GATEWAY_KINDS.map((g) => {
                const active = (node.gatewayKind ?? 'xor') === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onUpdateNode(node.id, { gatewayKind: g.id })}
                    className="py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors"
                    style={{
                      borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                      color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                      backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                    }}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Lane Assignment
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {LANES.map((l) => {
              const active = node.lane === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => handleChangeLane(l.id)}
                  className="py-1.5 px-2 rounded-lg border tabular-nums-mono text-[11px] font-medium transition-colors"
                  style={{
                    borderColor: active ? 'var(--prism-primary)' : 'var(--plx-border)',
                    color: active ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                    backgroundColor: active ? 'var(--plx-card-header)' : 'transparent',
                  }}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-[72px_1fr] gap-2">
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Code
            </label>
            <input
              type="text"
              value={node.stepCode}
              onChange={(e) => onUpdateNode(node.id, { stepCode: e.target.value })}
              className="w-full h-9 px-2.5 rounded-lg border tabular-nums-mono text-xs"
            />
          </div>
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Stage Title
            </label>
            <input
              type="text"
              value={node.title}
              onChange={(e) => onUpdateNode(node.id, { title: e.target.value })}
              className="w-full h-9 px-2.5 rounded-lg border text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Operational Detail
          </label>
          <textarea
            rows={3}
            value={node.description}
            onChange={(e) => onUpdateNode(node.id, { description: e.target.value })}
            className="w-full p-2.5 rounded-lg border text-xs leading-relaxed resize-y"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Owner / Role
            </label>
            <input
              type="text"
              value={node.owner}
              onChange={(e) => onUpdateNode(node.id, { owner: e.target.value })}
              className="w-full h-8 px-2.5 rounded-lg border text-xs"
            />
          </div>
          <div>
            <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
              Duration / SLA
            </label>
            <input
              type="text"
              value={node.duration}
              onChange={(e) => onUpdateNode(node.id, { duration: e.target.value })}
              className="w-full h-8 px-2.5 rounded-lg border text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block tabular-nums-mono text-[10px] tracking-[0.14em] uppercase text-[var(--plx-text-muted)] mb-1.5">
            Systems &amp; Tools
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {node.systems.map((sys, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--plx-border)] bg-[var(--plx-bg)] tabular-nums-mono text-[10.5px]"
              >
                <span>{sys}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, {
                      systems: node.systems.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-[var(--plx-text-muted)] hover:text-[var(--prism-danger)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newSystem}
              onChange={(e) => setNewSystem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSystem();
                }
              }}
              placeholder="Add system…"
              className="flex-1 h-8 px-2.5 rounded-lg border text-xs"
            />
            <button
              type="button"
              onClick={handleAddSystem}
              className="h-8 px-2.5 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-[var(--plx-text)]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase">
                Time &amp; Cost Telemetry
              </span>
            </div>
            {isAutoRollupActive && (
              <span
                className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border"
                style={{
                  borderColor: 'var(--prism-primary)',
                  color: 'var(--prism-primary)',
                }}
              >
                Auto Rollup
              </span>
            )}
          </div>
          <div className={`grid grid-cols-3 gap-2 ${isAutoRollupActive ? 'opacity-60' : ''}`}>
            <div>
              <label className="block tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)] mb-1">
                Touch (m)
              </label>
              <input
                type="number"
                min={0}
                disabled={isAutoRollupActive}
                value={
                  isAutoRollupActive
                    ? Math.round(subProcessSummary?.touchMinutes ?? 0)
                    : getNodeTouchMinutes(node)
                }
                onChange={(e) =>
                  onUpdateNode(node.id, {
                    touchMinutes: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-8 px-2 rounded-lg border tabular-nums-mono text-xs"
              />
            </div>
            <div>
              <label className="block tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)] mb-1">
                Wait (m)
              </label>
              <input
                type="number"
                min={0}
                disabled={isAutoRollupActive}
                value={
                  isAutoRollupActive
                    ? Math.round(subProcessSummary?.waitMinutes ?? 0)
                    : getNodeWaitMinutes(node)
                }
                onChange={(e) =>
                  onUpdateNode(node.id, {
                    waitMinutes: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-8 px-2 rounded-lg border tabular-nums-mono text-xs"
              />
            </div>
            <div>
              <label className="block tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)] mb-1">
                Rate (£/hr)
              </label>
              <input
                type="number"
                min={0}
                disabled={isAutoRollupActive}
                value={getNodeHourlyRate(node)}
                onChange={(e) =>
                  onUpdateNode(node.id, {
                    hourlyRateGbp: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-8 px-2 rounded-lg border tabular-nums-mono text-xs"
              />
            </div>
          </div>
          {isAutoRollupActive && (
            <p className="text-[10.5px] text-[var(--plx-text-muted)]">
              Auto-rolled up from {subProcessSummary?.childMapCode || 'linked sub-process'}. Enable manual override above to enter custom figures.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase">
                Add Connection Line
              </span>
            </div>
            <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
              {map.edges.filter((e) => e.sourceId === node.id).length} OUT
            </span>
          </div>

          <div className="flex gap-1.5">
            <select
              value={connectTargetId}
              onChange={(e) => setConnectTargetId(e.target.value)}
              className="flex-1 h-8 px-2 rounded-lg border text-xs min-w-0"
            >
              <option value="">Select destination shape…</option>
              {map.nodes
                .filter((candidate) => candidate.id !== node.id)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.stepCode} · {candidate.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!connectTargetId}
              onClick={() => {
                if (connectTargetId) {
                  onCreateEdge(node.id, connectTargetId);
                  setConnectTargetId('');
                }
              }}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-950 disabled:opacity-35 shrink-0"
              style={{ backgroundColor: 'var(--prism-primary)' }}
            >
              Wire
            </button>
          </div>
        </div>

        <div
          className="rounded-xl border p-3 space-y-2.5"
          style={{
            borderColor: node.hasFriction ? 'var(--prism-danger)' : 'var(--plx-border)',
            backgroundColor: 'var(--plx-bg)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="w-4 h-4"
                style={{
                  color: node.hasFriction ? 'var(--prism-danger)' : 'var(--plx-text-muted)',
                }}
              />
              <span className="tabular-nums-mono text-[10px] tracking-[0.14em] uppercase">
                Friction / Bottleneck
              </span>
            </div>

            <button
              type="button"
              onClick={() => onUpdateNode(node.id, { hasFriction: !node.hasFriction })}
              className="h-6 px-2.5 rounded-md border tabular-nums-mono text-[10px] uppercase"
              style={{
                borderColor: node.hasFriction ? 'var(--prism-danger)' : 'var(--plx-border)',
                color: node.hasFriction ? 'var(--prism-danger)' : 'var(--plx-text-muted)',
              }}
            >
              {node.hasFriction ? 'Flagged' : 'Mark'}
            </button>
          </div>

          {node.hasFriction && (
            <>
              <div className="grid grid-cols-3 gap-1">
                {SEVERITIES.map((sev) => (
                  <button
                    key={sev.id}
                    type="button"
                    onClick={() => onUpdateNode(node.id, { frictionSeverity: sev.id })}
                    className="h-7 rounded-lg border tabular-nums-mono text-[10px] uppercase"
                    style={{
                      borderColor:
                        node.frictionSeverity === sev.id
                          ? 'var(--prism-danger)'
                          : 'var(--plx-border)',
                      color:
                        node.frictionSeverity === sev.id
                          ? 'var(--prism-danger)'
                          : 'var(--plx-text-muted)',
                    }}
                  >
                    {sev.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={node.frictionNote}
                onChange={(e) => onUpdateNode(node.id, { frictionNote: e.target.value })}
                placeholder="Describe bottleneck cause or rework loop…"
                className="w-full p-2 rounded-lg border text-xs resize-y"
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleCopyTicket('md')}
                  className="h-7 px-2 rounded-lg border border-[var(--plx-border)] text-[10px] font-medium hover:border-[var(--prism-primary)] text-[var(--plx-text)]"
                >
                  {copiedTicketType === 'md' ? 'Copied Issue!' : 'Copy Markdown Issue'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyTicket('jira')}
                  className="h-7 px-2 rounded-lg border border-[var(--plx-border)] text-[10px] font-medium hover:border-[var(--prism-primary)] text-[var(--plx-text)]"
                >
                  {copiedTicketType === 'jira' ? 'Copied Jira!' : 'Copy Jira JSON'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
};
