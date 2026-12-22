import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Cog,
  Copy,
  FileText,
  Flag,
  Layers,
  Link2,
  Mail,
  Octagon,
  Play,
  Plus,
  RotateCw,
  SlidersHorizontal,
  Table2,
  Trash2,
  User,
} from 'lucide-react';
import {
  EventRole,
  EventTrigger,
  GatewayKind,
  LaneFilter,
  PortSide,
  ProcessNode,
  TaskKind,
} from '../types/process';
import { SubProcessSummary, formatMinutes } from '../utils/analytics';
import { NodeDiffStatus } from '../utils/diff';
import { VisualBounds } from '../utils/geometry';

const DIFF_BADGE_CONFIG: Record<
  Exclude<NodeDiffStatus, 'unchanged'>,
  { label: string; color: string; bg: string }
> = {
  added: {
    label: '+ Added',
    color: 'var(--prism-primary)',
    bg: 'rgba(56, 189, 248, 0.14)',
  },
  removed: {
    label: 'Removed',
    color: 'var(--prism-danger)',
    bg: 'rgba(244, 63, 94, 0.14)',
  },
  'resolved-friction': {
    label: '✓ Resolved',
    color: 'var(--prism-success)',
    bg: 'rgba(16, 185, 129, 0.14)',
  },
  changed: {
    label: 'Modified',
    color: 'var(--prism-warning)',
    bg: 'rgba(251, 191, 36, 0.14)',
  },
};

interface ProcessShapeNodeProps {
  node: ProcessNode;
  bounds: VisualBounds;
  isSelected: boolean;
  isDragging: boolean;
  isConnecting: boolean;
  isConnectionSource: boolean;
  highlightedTargetPort: PortSide | null;
  connectMode: boolean;
  frictionSpotlight: boolean;
  laneFilter: LaneFilter;
  storyMode?: boolean;
  readOnly?: boolean;
  isStoryActive?: boolean;
  isStoryDimmed?: boolean;
  spotlightMetricText?: string | null;
  diffStatus?: NodeDiffStatus | null;
  subProcessSummary?: SubProcessSummary;
  onOpenSubProcess?: (nodeId: string) => void;
  onInspectNode?: (nodeId: string) => void;
  onPointerDownNode: (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onPointerUpNode: (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onStartConnect: (
    e: React.PointerEvent<HTMLElement>,
    nodeId: string,
    port: PortSide,
    forceClickLatch?: boolean
  ) => void;
  onCompleteConnect: (nodeId: string, port: PortSide) => void;
  onRenameNode: (nodeId: string, title: string) => void;
  onToggleFriction: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

const PORTS: { side: PortSide; style: React.CSSProperties }[] = [
  { side: 'top', style: { left: '50%', top: 0, transform: 'translate(-50%, -50%)' } },
  { side: 'bottom', style: { left: '50%', bottom: 0, transform: 'translate(-50%, 50%)' } },
  { side: 'left', style: { left: 0, top: '50%', transform: 'translate(-50%, -50%)' } },
  { side: 'right', style: { right: 0, top: '50%', transform: 'translate(50%, -50%)' } },
];

export const ProcessShapeNode: React.FC<ProcessShapeNodeProps> = ({
  node,
  bounds,
  isSelected,
  isDragging,
  isConnecting,
  isConnectionSource,
  highlightedTargetPort,
  connectMode,
  frictionSpotlight,
  laneFilter,
  storyMode = false,
  readOnly = false,
  isStoryActive = false,
  isStoryDimmed = false,
  spotlightMetricText = null,
  diffStatus = null,
  subProcessSummary,
  onOpenSubProcess,
  onInspectNode,
  onPointerDownNode,
  onPointerUpNode,
  onStartConnect,
  onCompleteConnect,
  onRenameNode,
  onToggleFriction,
  onDuplicateNode,
  onDeleteNode,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(node.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(node.title);
  }, [node.title]);

  useEffect(() => {
    if (editingTitle && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingTitle]);

  const commitRename = () => {
    setEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== node.title) {
      onRenameNode(node.id, trimmed);
    } else {
      setDraftTitle(node.title);
    }
  };

  const effectiveFriction =
    node.hasFriction || (node.shape === 'subprocess' && (subProcessSummary?.frictionCount ?? 0) > 0);

  const matchesLane = laneFilter === 'all' || laneFilter === node.lane;
  const dimmed = storyMode
    ? isStoryDimmed
    : !matchesLane || (frictionSpotlight && !effectiveFriction);

  const laneColor =
    node.lane === 'external'
      ? 'var(--prism-secondary)'
      : node.lane === 'internal'
        ? 'var(--prism-primary)'
        : 'var(--prism-tertiary)';

  const accentColor = effectiveFriction
    ? 'var(--prism-danger)'
    : node.shape === 'terminal'
      ? (node.eventRole ?? (node.stepCode === 'B' ? 'end' : 'start')) === 'end'
        ? 'var(--prism-danger)'
        : (node.eventRole ?? (node.stepCode === 'B' ? 'end' : 'start')) === 'intermediate'
          ? 'var(--prism-tertiary)'
          : 'var(--prism-success)'
      : node.shape === 'decision'
        ? 'var(--prism-warning)'
        : laneColor;

  const eventRole: EventRole =
    node.eventRole ?? (node.stepCode === 'B' ? 'end' : node.stepCode === 'A' ? 'start' : 'intermediate');
  const eventTrigger: EventTrigger = node.eventTrigger ?? 'none';
  const taskKind: TaskKind = node.taskKind ?? 'manual';
  const gatewayKind: GatewayKind = node.gatewayKind ?? 'xor';

  const renderTaskGlyph = (color: string) => {
    switch (taskKind) {
      case 'service':
        return <Cog className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
      case 'rule':
        return <Table2 className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
      case 'loop':
        return <RotateCw className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
      default:
        return <User className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    }
  };

  const renderEventGlyph = (color: string) => {
    switch (eventTrigger) {
      case 'message':
        return <Mail className="w-5 h-5" style={{ color }} />;
      case 'timer':
        return <Clock className="w-5 h-5" style={{ color }} />;
      case 'rule':
        return <FileText className="w-5 h-5" style={{ color }} />;
      default:
        if (eventRole === 'start') return <Play className="w-4 h-4 translate-x-[1px]" style={{ color }} />;
        if (eventRole === 'end') return <Flag className="w-4 h-4" style={{ color }} />;
        return null;
    }
  };

  const isTargetHighlighted = highlightedTargetPort !== null;

  const borderColor = isStoryActive || isTargetHighlighted
    ? 'var(--prism-primary)'
    : isSelected || isConnectionSource
      ? 'var(--prism-primary)'
      : effectiveFriction
        ? 'var(--prism-danger)'
        : 'var(--m-shape-outline)';

  const isHighlightedShape =
    isSelected || isTargetHighlighted || isConnectionSource || isStoryActive;

  const strokeThickness =
    node.shape === 'subprocess'
      ? isHighlightedShape
        ? 2.75
        : 2.25
      : isHighlightedShape
        ? 2.25
        : effectiveFriction
          ? 1.75
          : 1.5;

  const glowShadow =
    isHighlightedShape
      ? '0 0 24px -3px var(--plx-accent-glow)'
      : effectiveFriction && frictionSpotlight
        ? '0 0 20px -3px rgba(244, 63, 94, 0.35)'
        : 'none';

  const isCircleEvent = node.shape === 'terminal' && bounds.width <= 120;
  const gatewayLabelText = node.title || 'Gateway';

  const renderTitleOrInput = (className: string) =>
    editingTitle ? (
      <input
        ref={inputRef}
        type="text"
        value={draftTitle}
        onChange={(e) => setDraftTitle(e.target.value)}
        onBlur={commitRename}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') commitRename();
          if (e.key === 'Escape') {
            setDraftTitle(node.title);
            setEditingTitle(false);
          }
        }}
        className={`w-full px-1.5 py-0.5 rounded border text-center ${className}`}
      />
    ) : (
      <div
        onDoubleClick={
          !onInspectNode
            ? (e) => {
                e.stopPropagation();
                if (!storyMode && !readOnly) setEditingTitle(true);
              }
            : undefined
        }
        title={
          storyMode || readOnly
            ? undefined
            : onInspectNode
              ? 'Double-click to open menu'
              : 'Double-click to rename'
        }
        className={className}
      >
        {node.title || 'Untitled Stage'}
      </div>
    );

  return (
    <div
      data-node-id={node.id}
      onPointerDown={(e) => onPointerDownNode(e, node.id)}
      onPointerUp={(e) => onPointerUpNode(e, node.id)}
      onDoubleClick={
        !storyMode && onInspectNode
          ? (e) => {
              e.stopPropagation();
              onInspectNode(node.id);
            }
          : node.shape === 'subprocess' && onOpenSubProcess && !storyMode
            ? (e) => {
                e.stopPropagation();
                onOpenSubProcess(node.id);
              }
            : undefined
      }
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: bounds.width,
        height: bounds.height,
        transform: `translate3d(${bounds.left}px, ${bounds.top}px, 0)`,
        opacity: diffStatus === 'removed' ? 0.62 : dimmed ? 0.22 : 1,
        zIndex: isStoryActive || isSelected || isTargetHighlighted || isConnectionSource ? 25 : 15,
      }}
      className={`group select-none transition-opacity duration-150 ${
        storyMode || readOnly
          ? 'cursor-pointer'
          : connectMode || isConnecting
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      {/* Clean As-Is vs To-Be Scenario Diff Pill */}
      {diffStatus && diffStatus !== 'unchanged' && (
        <div
          data-testid={`diff-badge-${diffStatus}`}
          className="pointer-events-none absolute -top-5 left-1.5 px-2 py-0.5 rounded-full border bg-[var(--plx-surface)] shadow-md tabular-nums-mono text-[9px] tracking-[0.08em] uppercase whitespace-nowrap z-30"
          style={{
            borderColor: DIFF_BADGE_CONFIG[diffStatus].color,
            color: DIFF_BADGE_CONFIG[diffStatus].color,
            backgroundColor: DIFF_BADGE_CONFIG[diffStatus].bg,
          }}
        >
          {DIFF_BADGE_CONFIG[diffStatus].label}
        </div>
      )}

      {/* Quick Floating Toolbar on Selected Shape (hidden while dragging, Story Mode, or read-only) */}
      {!storyMode && !readOnly && isSelected && !isConnecting && !isDragging && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute -top-10 right-0 flex items-center gap-1 px-1.5 py-1 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-xl z-40"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStartConnect(e as unknown as React.PointerEvent<HTMLElement>, node.id, 'top', true);
            }}
            title="Click then click another shape to wire a connection"
            className="px-2 py-0.5 rounded inline-flex items-center gap-1 text-[10.5px] font-semibold hover:bg-[var(--plx-card-header)] transition-colors"
            style={{ color: 'var(--prism-primary)' }}
          >
            <Link2 className="w-3 h-3" />
            <span>Connect</span>
          </button>
          <div className="h-3.5 w-px bg-[var(--plx-border)]" />
          {onInspectNode && (
            <button
              type="button"
              onClick={() => onInspectNode(node.id)}
              title="Open Stage Inspector (or double-click shape)"
              className="p-1 rounded text-[var(--plx-text-muted)] hover:text-[var(--prism-primary)] hover:bg-[var(--plx-card-header)] transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFriction(node.id)}
            title={node.hasFriction ? 'Clear friction flag' : 'Flag friction bottleneck'}
            className="p-1 rounded hover:bg-[var(--plx-card-header)] transition-colors"
            style={{ color: node.hasFriction ? 'var(--prism-danger)' : 'var(--plx-text-muted)' }}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicateNode(node.id)}
            title="Duplicate shape"
            className="p-1 rounded text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] hover:bg-[var(--plx-card-header)] transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteNode(node.id)}
            title="Delete shape"
            className="p-1 rounded text-[var(--plx-text-muted)] hover:text-[var(--prism-danger)] hover:bg-[var(--plx-card-header)] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Territory Indicator Pill — visible ONLY while actively dragging */}
      {isDragging && (
        <div
          className="pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full border bg-[var(--plx-surface)] shadow-lg tabular-nums-mono text-[9.5px] tracking-[0.14em] uppercase whitespace-nowrap z-40"
          style={{
            borderColor: laneColor,
            color: laneColor,
          }}
        >
          {node.lane === 'external'
            ? '← EXTERNAL'
            : node.lane === 'internal'
              ? 'INTERNAL →'
              : '◆ NEUTRAL SPINE'}
        </div>
      )}

      {/* SHAPE 1: BPMN EVENT CIRCLE (Start thin, Intermediate double-ring, End thick) */}
      {node.shape === 'terminal' && (
        isCircleEvent ? (
          <div className="w-full h-full relative flex items-center justify-center">
            <div
              className="w-full h-full rounded-full flex items-center justify-center transition-all relative"
              style={{
                backgroundColor: 'var(--m-shape-bg)',
                borderStyle: 'solid',
                borderColor: isHighlightedShape ? 'var(--prism-primary)' : accentColor,
                borderWidth: eventRole === 'end' ? '4.5px' : '2px',
                boxShadow: glowShadow,
              }}
            >
              {eventRole === 'intermediate' && (
                <div
                  className="absolute inset-[5px] rounded-full pointer-events-none"
                  style={{
                    border: `1.5px solid ${isHighlightedShape ? 'var(--prism-primary)' : accentColor}`,
                  }}
                />
              )}
              {renderEventGlyph(isHighlightedShape ? 'var(--prism-primary)' : accentColor)}
            </div>
            {/* Clean Event label outside the circle, clear of vertical connectors */}
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-max max-w-[200px] px-2.5 py-1 rounded-lg bg-[var(--plx-bg)]/90 backdrop-blur-sm border border-[var(--plx-border)]/75 shadow-sm ${
                node.lane === 'external' ? 'right-[calc(100%+12px)]' : 'left-[calc(100%+12px)]'
              }`}
            >
              {renderTitleOrInput(
                'font-display font-bold text-[13.5px] text-[var(--plx-text)] leading-tight text-left whitespace-nowrap'
              )}
            </div>
          </div>
        ) : (
          <div
            className="w-full h-full rounded-full plx-glass flex items-center justify-center gap-2.5 px-5 text-center transition-all"
            style={{
              backgroundColor: 'var(--m-shape-bg)',
              borderColor: isHighlightedShape ? 'var(--prism-primary)' : accentColor,
              borderWidth: eventRole === 'end' ? '3.5px' : `${strokeThickness}px`,
              boxShadow: glowShadow,
            }}
          >
            {renderEventGlyph(accentColor)}
            {renderTitleOrInput(
              'font-display font-bold text-[15px] text-[var(--plx-text)] leading-tight truncate max-w-full'
            )}
          </div>
        )
      )}

      {/* SHAPE 2: BPMN GATEWAY DIAMOND (× XOR, + AND, ○ OR + clear diagonal label) */}
      {node.shape === 'decision' && (
        <div className="w-full h-full relative flex items-center justify-center">
          <svg
            viewBox={`0 0 ${bounds.width} ${bounds.height}`}
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            style={{
              filter:
                isHighlightedShape
                  ? 'drop-shadow(0 0 12px var(--plx-accent-glow))'
                  : undefined,
            }}
          >
            <polygon
              points={`${bounds.width / 2},2 ${bounds.width - 2},${bounds.height / 2} ${bounds.width / 2},${bounds.height - 2} 2,${bounds.height / 2}`}
              fill="var(--m-shape-bg)"
              fillOpacity={0.96}
              stroke={borderColor}
              strokeWidth={strokeThickness}
            />
            {gatewayKind === 'and' ? (
              <g
                stroke={isHighlightedShape ? 'var(--prism-primary)' : accentColor}
                strokeWidth="3.5"
                strokeLinecap="round"
              >
                <line
                  x1={bounds.width / 2}
                  y1={bounds.height / 2 - 12}
                  x2={bounds.width / 2}
                  y2={bounds.height / 2 + 12}
                />
                <line
                  x1={bounds.width / 2 - 12}
                  y1={bounds.height / 2}
                  x2={bounds.width / 2 + 12}
                  y2={bounds.height / 2}
                />
              </g>
            ) : gatewayKind === 'or' ? (
              <circle
                cx={bounds.width / 2}
                cy={bounds.height / 2}
                r={12}
                fill="none"
                stroke={isHighlightedShape ? 'var(--prism-primary)' : accentColor}
                strokeWidth="3.2"
              />
            ) : (
              <g
                stroke={isHighlightedShape ? 'var(--prism-primary)' : accentColor}
                strokeWidth="3.5"
                strokeLinecap="round"
              >
                <line
                  x1={bounds.width / 2 - 10}
                  y1={bounds.height / 2 - 10}
                  x2={bounds.width / 2 + 10}
                  y2={bounds.height / 2 + 10}
                />
                <line
                  x1={bounds.width / 2 + 10}
                  y1={bounds.height / 2 - 10}
                  x2={bounds.width / 2 - 10}
                  y2={bounds.height / 2 + 10}
                />
              </g>
            )}
          </svg>
          <div
            data-testid="gateway-label-pill"
            className="absolute left-[calc(100%+4px)] -top-4 w-max max-w-[185px] px-2.5 py-1 rounded-lg bg-[var(--plx-bg)]/92 backdrop-blur-sm border border-[var(--plx-border)]/80 shadow-sm z-20"
          >
            {editingTitle ? (
              renderTitleOrInput(
                'font-display font-bold text-[13px] text-[var(--plx-text)] leading-tight'
              )
            ) : (
              <div
                onDoubleClick={
                  !onInspectNode
                    ? (e) => {
                        e.stopPropagation();
                        if (!storyMode) setEditingTitle(true);
                      }
                    : undefined
                }
                title={
                  storyMode
                    ? undefined
                    : onInspectNode
                      ? 'Double-click to open menu'
                      : 'Double-click to rename'
                }
                className="font-display font-bold text-[13px] text-[var(--plx-text)] leading-tight whitespace-nowrap"
              >
                {gatewayLabelText}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SHAPE 3: SPINE TOUCHPOINT (Minimal Octagon + BPMN Task Icon) */}
      {node.shape === 'touchpoint' && (
        <div className="w-full h-full relative flex items-center justify-between gap-3 px-6 py-2.5">
          <svg
            viewBox={`0 0 ${bounds.width} ${bounds.height}`}
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            style={{
              filter:
                isHighlightedShape
                  ? 'drop-shadow(0 0 12px var(--plx-accent-glow))'
                  : undefined,
            }}
          >
            <polygon
              points={`16,1 ${bounds.width - 16},1 ${bounds.width - 1},16 ${bounds.width - 1},${bounds.height - 16} ${bounds.width - 16},${bounds.height - 1} 16,${bounds.height - 1} 1,${bounds.height - 16} 1,16`}
              fill="var(--m-shape-bg)"
              fillOpacity={0.96}
              stroke={borderColor}
              strokeWidth={strokeThickness}
            />
          </svg>
          <div className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-[var(--plx-border)] bg-[var(--plx-surface)]/80"
              title={`BPMN ${taskKind} touchpoint`}
            >
              {node.taskKind ? renderTaskGlyph(accentColor) : <Octagon className="w-3.5 h-3.5" style={{ color: accentColor }} />}
            </span>
            <div className="min-w-0 flex-1">
              {renderTitleOrInput(
                'font-display font-bold text-[15.5px] text-[var(--plx-text)] leading-tight text-left line-clamp-2'
              )}
            </div>
          </div>
          {(node.hasFriction || node.duration) && (
            <div className="relative z-10 shrink-0">
              {node.hasFriction ? (
                <span
                  className="inline-flex items-center gap-1 tabular-nums-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded"
                  style={{
                    color: 'var(--prism-danger)',
                    backgroundColor: 'rgba(244, 63, 94, 0.16)',
                  }}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>{node.frictionSeverity}</span>
                </span>
              ) : (
                <span className="tabular-nums-mono text-[10.5px] font-medium text-[var(--plx-text-muted)] whitespace-nowrap">
                  {node.duration}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* SHAPE 4: BPMN DATA OBJECT (Compact Folded-Corner Artefact) */}
      {node.shape === 'document' && (
        <div className="w-full h-full relative flex items-center gap-2.5 px-4 py-2.5">
          <svg
            viewBox={`0 0 ${bounds.width} ${bounds.height}`}
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            style={{
              filter:
                isHighlightedShape
                  ? 'drop-shadow(0 0 12px var(--plx-accent-glow))'
                  : undefined,
            }}
          >
            <polygon
              points={`8,1 ${bounds.width - 18},1 ${bounds.width - 1},18 ${bounds.width - 1},${bounds.height - 8} ${bounds.width - 8},${bounds.height - 1} 8,${bounds.height - 1} 1,${bounds.height - 8} 1,8`}
              fill="var(--m-shape-bg)"
              fillOpacity={0.96}
              stroke={borderColor}
              strokeWidth={strokeThickness}
            />
            <polyline
              points={`${bounds.width - 18},1 ${bounds.width - 18},18 ${bounds.width - 1},18`}
              fill="none"
              stroke={borderColor}
              strokeWidth={1.35}
            />
          </svg>

          <FileText className="relative z-10 w-4 h-4 shrink-0" style={{ color: laneColor }} />
          <div className="relative z-10 min-w-0 flex-1 pr-4">
            {renderTitleOrInput(
              'font-display font-bold text-[14.5px] text-[var(--plx-text)] leading-tight text-left line-clamp-2'
            )}
          </div>
          {node.hasFriction && (
            <span
              className="pointer-events-none absolute -top-2.5 right-6 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border bg-[var(--plx-bg)]/95 tabular-nums-mono text-[9px] font-semibold uppercase shadow-sm z-20"
              style={{
                borderColor: 'rgba(244, 63, 94, 0.5)',
                color: 'var(--prism-danger)',
              }}
            >
              <AlertTriangle className="w-2.5 h-2.5" />
              <span>{node.frictionSeverity}</span>
            </span>
          )}
        </div>
      )}

      {/* SHAPE 5: CLEAN BPMN STAGE / TASK CARD (Task Icon + Bold Title, zero redundant code/lane noise) */}
      {node.shape === 'action' && (
        <div
          className="w-full h-full rounded-xl plx-glass overflow-hidden flex items-center gap-3 px-3.5 py-2.5 transition-all relative"
          style={{
            backgroundColor: 'var(--m-shape-bg)',
            borderColor,
            borderWidth: `${strokeThickness}px`,
            boxShadow: glowShadow,
          }}
        >
          {/* Left Lane Accent Hairline */}
          <div
            className="absolute left-0 top-0 bottom-0 w-1"
            style={{ backgroundColor: node.hasFriction ? 'var(--prism-danger)' : laneColor }}
          />

          {/* BPMN Task Type Icon */}
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-[var(--plx-border)] bg-[var(--plx-card-header)] ml-1"
            title={`BPMN ${taskKind} task`}
          >
            {renderTaskGlyph(laneColor)}
          </span>

          {/* Bold Uncluttered Title */}
          <div className="min-w-0 flex-1">
            {renderTitleOrInput(
              'font-display font-bold text-[15.5px] text-[var(--plx-text)] leading-tight text-left line-clamp-2'
            )}
          </div>

          {/* Single Compact Indicator (Friction OR Concise Duration) */}
          {(node.hasFriction || node.duration) && (
            <div className="shrink-0">
              {node.hasFriction ? (
                <span
                  className="inline-flex items-center gap-1 tabular-nums-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded"
                  style={{
                    color: 'var(--prism-danger)',
                    backgroundColor: 'rgba(244, 63, 94, 0.16)',
                  }}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>{node.frictionSeverity}</span>
                </span>
              ) : (
                <span className="tabular-nums-mono text-[10.5px] font-medium text-[var(--plx-text-muted)] whitespace-nowrap">
                  {node.duration}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* SHAPE 6: BPMN CALL ACTIVITY / COLLAPSED SUB-PROCESS (Double Border + Territory Deviation Bar + [+] Badge) */}
      {node.shape === 'subprocess' && (() => {
        const sub = subProcessSummary;
        const hasExt = sub?.hasExternal ?? false;
        const hasSpine = sub?.hasSpine ?? false;
        const hasInt = sub?.hasInternal ?? false;
        const deviatesOutsideLane =
          (node.lane === 'internal' && hasExt) ||
          (node.lane === 'external' && hasInt) ||
          (node.lane === 'spine' && (hasExt || hasInt));
        const leadMins = sub && !sub.isMissing && !sub.isCycle
          ? sub.isManualOverride
            ? (node.touchMinutes ?? 15) + (node.waitMinutes ?? 0)
            : sub.touchMinutes + sub.waitMinutes
          : 0;
        const summaryLabel = sub?.isCycle
          ? 'Cycle detected'
          : sub?.isMissing || !sub
            ? 'Unlinked'
            : `${sub.stepCount} steps · ${formatMinutes(leadMins)}`;

        return (
          <div
            className="w-full h-full rounded-xl plx-glass overflow-hidden flex flex-col justify-between px-3.5 py-2 transition-all relative"
            style={{
              backgroundColor: 'var(--m-shape-bg)',
              borderColor,
              borderWidth: `${strokeThickness}px`,
              boxShadow: glowShadow,
            }}
          >
            {/* Inner Call-Activity double hairline */}
            <div
              className="pointer-events-none absolute inset-[3px] rounded-[9px] border opacity-55"
              style={{ borderColor }}
            />
            {/* Left Lane Accent Hairline */}
            <div
              className="absolute left-0 top-0 bottom-0 w-1.5"
              style={{ backgroundColor: effectiveFriction ? 'var(--prism-danger)' : laneColor }}
            />

            {/* Top Row: Nested icon + Title */}
            <div className="relative z-10 flex items-center gap-2.5 pl-1 pr-6 min-w-0">
              <span
                className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 border border-[var(--plx-border)] bg-[var(--plx-card-header)]"
                title="Collapsed Sub-Process (double-click or [+] to open)"
              >
                <Layers className="w-3.5 h-3.5" style={{ color: laneColor }} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold text-[14.5px] text-[var(--plx-text)] leading-tight text-left truncate">
                  {node.title || sub?.childMapTitle || 'Sub-Process'}
                </div>
              </div>
              {effectiveFriction && (
                <span
                  className="inline-flex items-center gap-0.5 tabular-nums-mono text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    color: 'var(--prism-danger)',
                    backgroundColor: 'rgba(244, 63, 94, 0.16)',
                  }}
                >
                  <AlertTriangle className="w-2.5 h-2.5" />
                  <span>{sub?.frictionCount ? `${sub.frictionCount}F` : node.frictionSeverity}</span>
                </span>
              )}
            </div>

            {/* Bottom Row: Territory Deviation Bar + Compact Step/Lead Pill + [+] Expand Badge */}
            <div className="relative z-10 flex items-center justify-between gap-2 pl-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <div
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border bg-[var(--plx-bg)]/70 tabular-nums-mono text-[8.5px] tracking-[0.06em] uppercase shrink-0"
                  style={{
                    borderColor: deviatesOutsideLane
                      ? 'var(--prism-warning)'
                      : 'var(--plx-border)',
                  }}
                  title={
                    deviatesOutsideLane
                      ? 'Sub-process crosses outside this box’s territory'
                      : 'Territories visited inside sub-process'
                  }
                >
                  <span
                    style={{
                      color: hasExt ? 'var(--prism-secondary)' : 'var(--plx-text-muted)',
                      opacity: hasExt ? 1 : 0.3,
                      fontWeight: hasExt ? 700 : 400,
                    }}
                  >
                    EXT
                  </span>
                  <span className="opacity-30">·</span>
                  <span
                    style={{
                      color: hasSpine ? 'var(--prism-tertiary)' : 'var(--plx-text-muted)',
                      opacity: hasSpine ? 1 : 0.3,
                      fontWeight: hasSpine ? 700 : 400,
                    }}
                  >
                    SPN
                  </span>
                  <span className="opacity-30">·</span>
                  <span
                    style={{
                      color: hasInt ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                      opacity: hasInt ? 1 : 0.3,
                      fontWeight: hasInt ? 700 : 400,
                    }}
                  >
                    INT
                  </span>
                </div>

                <span
                  className="tabular-nums-mono text-[10px] truncate"
                  style={{
                    color:
                      sub?.isCycle || sub?.isMissing
                        ? 'var(--prism-danger)'
                        : 'var(--plx-text-muted)',
                  }}
                >
                  {summaryLabel}
                </span>
              </div>

              {onOpenSubProcess && !storyMode && (
                <button
                  type="button"
                  data-testid="subprocess-open-badge"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSubProcess(node.id);
                  }}
                  title="Open nested sub-process window"
                  className="h-5 px-1.5 rounded border flex items-center gap-0.5 tabular-nums-mono text-[9.5px] font-bold transition-colors hover:brightness-110 shrink-0"
                  style={{
                    borderColor: 'var(--prism-primary)',
                    color: 'var(--prism-primary)',
                    backgroundColor: 'var(--plx-surface)',
                  }}
                >
                  <Plus className="w-2.5 h-2.5" strokeWidth={2.5} />
                  <span>Open</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Subtle Hover Owner / System Peek Pill (keeps resting overview cards crisp & clean) */}
      {!isDragging && !storyMode && (node.owner || node.systems.length > 0) && (
        <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full border border-[var(--plx-border)] bg-[var(--plx-surface)]/95 backdrop-blur-sm tabular-nums-mono text-[10px] text-[var(--plx-text-muted)] whitespace-nowrap shadow-lg z-30 flex items-center gap-2">
          {node.owner && <span className="text-[var(--plx-text)] font-medium">{node.owner}</span>}
          {node.owner && node.systems.length > 0 && <span>·</span>}
          {node.systems.length > 0 && (
            <span style={{ color: 'var(--prism-primary)' }}>{node.systems.slice(0, 2).join(' · ')}</span>
          )}
        </div>
      )}

      {/* Calm Friction Telemetry Badge — revealed ONLY when Friction Spotlight is active */}
      {frictionSpotlight && node.hasFriction && spotlightMetricText && !isDragging && !storyMode && (
        <div
          className="pointer-events-none absolute -bottom-6 right-0 px-2 py-0.5 rounded-md border bg-[var(--plx-bg)]/95 backdrop-blur-sm tabular-nums-mono text-[9.5px] font-medium whitespace-nowrap z-30 shadow-md"
          style={{
            borderColor: 'rgba(244, 63, 94, 0.45)',
            color: 'var(--prism-danger)',
          }}
        >
          {spotlightMetricText}
        </div>
      )}

      {/* 4 Magnetic Connection Ports — hidden at rest, revealed cleanly on hover / select / connect */}
      {!storyMode && !readOnly && PORTS.map((port) => {
        const isPortHighlighted = highlightedTargetPort === port.side;
        const activePorts = isSelected || isConnecting || connectMode;
        return (
          <button
            key={port.side}
            type="button"
            data-port-node={node.id}
            data-port-side={port.side}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (isConnecting && !isConnectionSource) {
                onCompleteConnect(node.id, port.side);
              } else {
                onStartConnect(e, node.id, port.side, false);
              }
            }}
            onPointerUp={(e) => {
              if (isConnecting && !isConnectionSource) {
                e.stopPropagation();
                onCompleteConnect(node.id, port.side);
              }
            }}
            title={`Drag or click ${port.side} port to connect`}
            style={port.style}
            className={`absolute w-7 h-7 flex items-center justify-center z-30 cursor-crosshair transition-opacity ${
              activePorts ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <span
              className="w-3 h-3 rounded-full border-2 transition-transform"
              style={{
                backgroundColor: isPortHighlighted ? 'var(--prism-primary)' : 'var(--plx-surface)',
                borderColor: 'var(--prism-primary)',
                transform: isPortHighlighted ? 'scale(1.35)' : undefined,
                boxShadow: isPortHighlighted ? '0 0 10px var(--plx-accent-glow)' : undefined,
              }}
            />
          </button>
        );
      })}
    </div>
  );
};
