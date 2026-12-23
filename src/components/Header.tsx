import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CircleDot,
  Diamond,
  Download,
  FileCode2,
  FileJson,
  FileText,
  GitBranch,
  GitCommitHorizontal,
  GitCompareArrows,
  Image as ImageIcon,
  Layers,
  Magnet,
  Octagon,
  Palette,
  Play,
  Plus,
  Redo2,
  SlidersHorizontal,
  Spline,
  Square,
  Table2,
  Undo2,
  Upload,
} from 'lucide-react';
import { MeridianViewState, ProcessMap, ShapeKind, WorkspaceTab } from '../types/process';

export interface HeaderProps {
  activeMap: ProcessMap;
  mapCount: number;
  viewState: MeridianViewState;
  frictionCount: number;
  isExportingPng: boolean;
  drillBreadcrumbs?: { id: string; code: string; title: string }[];
  onNavigateBreadcrumb?: (mapId: string) => void;
  onOpenVault: (side?: 'left' | 'right') => void;
  onSetWorkspaceTab: (tab: WorkspaceTab) => void;
  onAddShape: (shape: ShapeKind) => void;
  onToggleFlowDirection: () => void;
  onToggleEdgeRouting: () => void;
  onToggleFlowPulses: () => void;
  onToggleFrictionSpotlight: () => void;
  onToggleMagneticSnap: () => void;
  onAlignToSpine: () => void;
  onOpenThemeStudio: () => void;
  onOpenMapInspector: () => void;
  onExportExecutiveHtml: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onExportMermaid: () => void;
  onExportBpmn: () => void;
  onExportMarkdown: () => void;
  onExportJsonMap: () => void;
  onExportJsonWorkspace: () => void;
  onImportWorkflowFile: (file: File) => void;
  onTriggerDesktopOpen?: () => void;
  onOpenCsvCalibration: () => void;
  onCopyMcpConfig: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  isSyncBridgeActive?: boolean;
}

/**
 * Theme-reactive Meridian glyph matching Apogee & Parallax's dynamic CSS-variable logos.
 */
export const MeridianLogo: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 84 84"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="Meridian logo"
    className="block overflow-visible shrink-0"
  >
    <defs>
      <filter id="meridian-core-glow" x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="2.5" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
    </defs>

    {/* Bottom tail & node */}
    <path
      d="M42 57V70"
      stroke="var(--prism-secondary)"
      strokeWidth="5.5"
      strokeLinecap="round"
      opacity="0.7"
    />
    <circle cx="42" cy="70" r="5.5" fill="var(--prism-secondary)" opacity="0.85" />

    {/* Lower-right branch */}
    <path
      d="M42 43V57H62"
      stroke="var(--plx-text-muted)"
      strokeWidth="5.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.75"
    />
    <circle cx="62" cy="57" r="5.5" fill="var(--plx-text-muted)" />

    {/* Middle-left branch */}
    <path
      d="M42 29V43H22"
      stroke="var(--prism-secondary)"
      strokeWidth="5.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="22" cy="43" r="5.5" fill="var(--prism-secondary)" />

    {/* Top node & upper-right branch */}
    <path
      d="M42 14V29H62"
      stroke="var(--prism-primary)"
      strokeWidth="5.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      filter="url(#meridian-core-glow)"
    />
    <circle cx="42" cy="14" r="5.5" fill="var(--prism-primary)" filter="url(#meridian-core-glow)" />
    <circle cx="62" cy="29" r="5.5" fill="var(--prism-primary)" filter="url(#meridian-core-glow)" />
  </svg>
);

const SHAPE_OPTIONS: { kind: ShapeKind; label: string; sub: string; icon: React.ReactNode }[] = [
  {
    kind: 'action',
    label: 'BPMN Task Stage',
    sub: 'Manual, automated, rule, or loop task',
    icon: <Square className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    kind: 'terminal',
    label: 'Start / End Event',
    sub: 'Circle Event (Message, Timer, Rule)',
    icon: <CircleDot className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    kind: 'decision',
    label: 'Gateway (× / + / ○)',
    sub: 'Exclusive, Parallel, or Inclusive split',
    icon: <Diamond className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    kind: 'document',
    label: 'Data Object',
    sub: 'Folded-corner BPMN artefact',
    icon: <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    kind: 'touchpoint',
    label: 'Spine Touchpoint',
    sub: 'Cross-boundary neutral handshake',
    icon: <Octagon className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    kind: 'subprocess',
    label: 'Sub-Process [+] ',
    sub: 'Collapsed nested workflow (Call Activity)',
    icon: <Layers className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
];

export const Header: React.FC<HeaderProps> = ({
  activeMap,
  mapCount,
  viewState,
  frictionCount,
  isExportingPng,
  drillBreadcrumbs = [],
  onNavigateBreadcrumb,
  onOpenVault,
  onSetWorkspaceTab,
  onAddShape,
  onToggleFlowDirection,
  onToggleEdgeRouting,
  onToggleFlowPulses,
  onToggleFrictionSpotlight,
  onToggleMagneticSnap,
  onAlignToSpine,
  onOpenThemeStudio,
  onOpenMapInspector,
  onExportExecutiveHtml,
  onExportPng,
  onExportSvg,
  onExportMermaid,
  onExportBpmn,
  onExportMarkdown,
  onExportJsonMap,
  onExportJsonWorkspace,
  onImportWorkflowFile,
  onTriggerDesktopOpen,
  onOpenCsvCalibration,
  onCopyMcpConfig,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  isSyncBridgeActive = false,
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [routingOpen, setRoutingOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);

  const addRef = useRef<HTMLDivElement>(null);
  const routingRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
      if (routingRef.current && !routingRef.current.contains(e.target as Node)) {
        setRoutingOpen(false);
      }
      if (workspaceRef.current && !workspaceRef.current.contains(e.target as Node)) {
        setWorkspaceMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportWorkflowFile(file);
      e.target.value = '';
    }
  };

  const isBottomToTop = activeMap.flowDirection === 'bottom-to-top';

  return (
    <header className="h-14 shrink-0 border-b border-[var(--plx-border)] bg-[var(--plx-surface)] px-4 flex items-center justify-between select-none relative z-40 transition-colors duration-200">
      {/* Left: Dynamic Theme-Reactive Brand Mark + Subtle Map Title */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0 z-10">
        <div
          className="w-8 h-8 rounded-lg bg-[var(--plx-card)] border border-[var(--plx-border)] shadow-inner flex items-center justify-center shrink-0"
          title="Meridian · SISSTEM88"
        >
          <MeridianLogo size={20} />
        </div>
        <span className="font-display font-bold tracking-[0.2em] text-sm text-[var(--plx-text)] leading-none uppercase">
          MERIDIAN
        </span>

        <div className="hidden lg:block h-4 w-px bg-[var(--plx-border)] mx-1" />

        {drillBreadcrumbs.length > 0 && onNavigateBreadcrumb && (
          <div
            data-testid="drill-breadcrumbs"
            className="hidden lg:flex items-center gap-1 min-w-0"
          >
            {drillBreadcrumbs.map((crumb) => (
              <React.Fragment key={crumb.id}>
                <button
                  type="button"
                  onClick={() => onNavigateBreadcrumb(crumb.id)}
                  className="px-1.5 py-0.5 rounded-md hover:bg-[var(--plx-card)] tabular-nums-mono text-[10px] text-[var(--plx-text-muted)] hover:text-[var(--prism-primary)] transition-colors truncate max-w-[110px]"
                  title={`Return to ${crumb.title}`}
                >
                  {crumb.code || crumb.title}
                </button>
                <span className="text-[10px] text-[var(--plx-text-muted)] opacity-60">›</span>
              </React.Fragment>
            ))}
          </div>
        )}

        <button
          type="button"
          data-testid="header-map-switcher"
          onClick={() => onOpenVault('left')}
          title="Switch workflow map (Maps Vault)"
          className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--plx-card)] text-xs text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] transition-colors min-w-0"
        >
          <span className="tabular-nums-mono text-[10px] tracking-wider opacity-75">
            {activeMap.code || 'MAP'}
          </span>
          <span className="font-medium truncate max-w-[140px]">{activeMap.title}</span>
          <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
        </button>

        <button
          type="button"
          data-testid="header-map-spec-btn"
          onClick={onOpenMapInspector}
          title="Edit process map specification & review status"
          className="hidden lg:flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-[var(--plx-card)] transition-colors shrink-0"
        >
          {activeMap.reviewStatus === 'approved' ? (
            <span
              className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border shrink-0"
              style={{
                borderColor: 'var(--prism-success)',
                color: 'var(--prism-success)',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
              }}
            >
              ✓ Approved
            </span>
          ) : activeMap.reviewStatus === 'in-review' ? (
            <span
              className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border shrink-0"
              style={{
                borderColor: 'var(--prism-warning)',
                color: 'var(--prism-warning)',
                backgroundColor: 'rgba(251, 191, 36, 0.1)',
              }}
            >
              In Review
            </span>
          ) : (
            <span className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border border-[var(--plx-border)] text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] shrink-0">
              Spec
            </span>
          )}
        </button>
      </div>

      {/* Dead-Centre: Meridian Segmented Workspace & Routing Pill (Apogee + Parallax Hybrid) */}
      <div
        ref={routingRef}
        className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 flex items-center p-1 rounded-xl bg-[var(--plx-bg)]/80 border border-[var(--plx-border)] shadow-inner z-20"
      >
        <button
          type="button"
          onClick={() => {
            setRoutingOpen(false);
            onSetWorkspaceTab('spine');
          }}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 ${
            viewState.workspaceTab === 'spine' && !routingOpen
              ? 'bg-[var(--plx-card)] text-[var(--plx-text)] border border-[var(--plx-border)] shadow-sm'
              : 'text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-transparent'
          }`}
          style={{
            boxShadow:
              viewState.workspaceTab === 'spine' && !routingOpen
                ? '0 0 12px -2px var(--plx-accent-glow)'
                : undefined,
          }}
        >
          <GitBranch
            className="w-3.5 h-3.5"
            style={{
              color:
                viewState.workspaceTab === 'spine'
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
            }}
          />
          <span className="font-display tracking-wide">The Spine</span>
          <span
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              viewState.workspaceTab === 'spine' ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ backgroundColor: 'var(--prism-primary)' }}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setRoutingOpen(false);
            onSetWorkspaceTab('audit');
          }}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 ${
            viewState.workspaceTab === 'audit' && !routingOpen
              ? 'bg-[var(--plx-card)] text-[var(--plx-text)] border border-[var(--plx-border)] shadow-sm'
              : 'text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-transparent'
          }`}
          style={{
            boxShadow:
              viewState.workspaceTab === 'audit' && !routingOpen
                ? '0 0 12px -2px var(--plx-accent-glow)'
                : undefined,
          }}
        >
          <Table2
            className="w-3.5 h-3.5"
            style={{
              color:
                viewState.workspaceTab === 'audit'
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
            }}
          />
          <span className="font-display tracking-wide">Flow Audit</span>
          <span
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              viewState.workspaceTab === 'audit' ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ backgroundColor: 'var(--prism-primary)' }}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setRoutingOpen(false);
            onSetWorkspaceTab('story');
          }}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 ${
            viewState.workspaceTab === 'story' && !routingOpen
              ? 'bg-[var(--plx-card)] text-[var(--plx-text)] border border-[var(--plx-border)] shadow-sm'
              : 'text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-transparent'
          }`}
          style={{
            boxShadow:
              viewState.workspaceTab === 'story' && !routingOpen
                ? '0 0 12px -2px var(--plx-accent-glow)'
                : undefined,
          }}
        >
          <Play
            className="w-3.5 h-3.5"
            style={{
              color:
                viewState.workspaceTab === 'story'
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
            }}
          />
          <span className="font-display tracking-wide">Walkthrough</span>
          <span
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              viewState.workspaceTab === 'story' ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ backgroundColor: 'var(--prism-primary)' }}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setRoutingOpen(false);
            onSetWorkspaceTab('compare');
          }}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 ${
            viewState.workspaceTab === 'compare' && !routingOpen
              ? 'bg-[var(--plx-card)] text-[var(--plx-text)] border border-[var(--plx-border)] shadow-sm'
              : 'text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-transparent'
          }`}
          style={{
            boxShadow:
              viewState.workspaceTab === 'compare' && !routingOpen
                ? '0 0 12px -2px var(--plx-accent-glow)'
                : undefined,
          }}
        >
          <GitCompareArrows
            className="w-3.5 h-3.5"
            style={{
              color:
                viewState.workspaceTab === 'compare'
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
            }}
          />
          <span className="font-display tracking-wide">As-Is / To-Be</span>
          <span
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              viewState.workspaceTab === 'compare' ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ backgroundColor: 'var(--prism-primary)' }}
          />
        </button>

        {/* Meridian-Specific Routing & Optics Popover Trigger */}
        <button
          type="button"
          onClick={() => setRoutingOpen((p) => !p)}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-150 ${
            routingOpen
              ? 'bg-[var(--plx-card)] text-[var(--plx-text)] border border-[var(--plx-border)]'
              : 'text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] border border-transparent'
          }`}
        >
          <SlidersHorizontal
            className="w-3.5 h-3.5"
            style={{
              color:
                routingOpen || viewState.frictionSpotlight
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
            }}
          />
          <span className="font-display tracking-wide hidden sm:inline">Flow</span>
          {frictionCount > 0 && viewState.frictionSpotlight && (
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: 'var(--prism-danger)' }}
            />
          )}
        </button>

        {/* Anchored Apogee-Style Flow Popover */}
        {routingOpen && (
          <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2.5 w-72 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl p-3 space-y-3 z-50">
            <div>
              <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)] mb-1.5">
                Journey Direction
              </div>
              <button
                type="button"
                onClick={onToggleFlowDirection}
                className="w-full h-8 px-3 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-bg)]/60 hover:border-[var(--plx-border-hover)] flex items-center justify-between text-xs text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2">
                  {isBottomToTop ? (
                    <ArrowUp className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  ) : (
                    <ArrowDown className="w-3.5 h-3.5" style={{ color: 'var(--prism-secondary)' }} />
                  )}
                  <span>{isBottomToTop ? 'Bottom → Top (Ascending)' : 'Top → Bottom (Descending)'}</span>
                </span>
                <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                  Flip
                </span>
              </button>
            </div>

            <div>
              <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)] mb-1.5">
                River Path Geometry
              </div>
              <button
                type="button"
                onClick={onToggleEdgeRouting}
                className="w-full h-8 px-3 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-bg)]/60 hover:border-[var(--plx-border-hover)] flex items-center justify-between text-xs text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2">
                  {viewState.edgeRouting === 'orthogonal' ? (
                    <GitCommitHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  ) : (
                    <Spline className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  )}
                  <span>
                    {viewState.edgeRouting === 'orthogonal'
                      ? 'Rounded Orthogonal'
                      : 'Organic River S-Curve'}
                  </span>
                </span>
                <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                  Switch
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--plx-border)]">
              <button
                type="button"
                onClick={onToggleFrictionSpotlight}
                className="h-8 px-2.5 rounded-lg border flex items-center justify-between text-xs transition-colors"
                style={{
                  borderColor: viewState.frictionSpotlight
                    ? 'var(--prism-danger)'
                    : 'var(--plx-border)',
                  color: viewState.frictionSpotlight
                    ? 'var(--prism-danger)'
                    : 'var(--plx-text-muted)',
                  backgroundColor: viewState.frictionSpotlight
                    ? 'rgba(244, 63, 94, 0.1)'
                    : 'transparent',
                }}
              >
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Spotlight</span>
                </span>
                <span className="tabular-nums-mono text-[10px]">{frictionCount}</span>
              </button>

              <button
                type="button"
                onClick={onToggleFlowPulses}
                className="h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs transition-colors"
                style={{
                  borderColor: viewState.showFlowPulses
                    ? 'var(--prism-primary)'
                    : 'var(--plx-border)',
                  color: viewState.showFlowPulses
                    ? 'var(--prism-primary)'
                    : 'var(--plx-text-muted)',
                }}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Pulses</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleMagneticSnap}
              title="Toggle magnetic alignment snap (hold Alt to bypass temporarily)"
              className="w-full h-8 px-3 rounded-lg border flex items-center justify-between text-xs transition-colors"
              style={{
                borderColor: viewState.magneticSnap
                  ? 'var(--prism-primary)'
                  : 'var(--plx-border)',
                color: viewState.magneticSnap
                  ? 'var(--prism-primary)'
                  : 'var(--plx-text-muted)',
                backgroundColor: viewState.magneticSnap
                  ? 'var(--plx-card-header)'
                  : 'transparent',
              }}
            >
              <span className="flex items-center gap-2">
                <Magnet className="w-3.5 h-3.5" />
                <span>Magnetic Snap</span>
              </span>
              <span className="tabular-nums-mono text-[10px]">
                {viewState.magneticSnap ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onAlignToSpine();
                setRoutingOpen(false);
              }}
              className="w-full h-8 px-3 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] flex items-center justify-center gap-2 text-xs font-medium text-[var(--plx-text)] transition-colors"
            >
              <AlignCenterVertical className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
              <span>Align Shapes to Meridian</span>
            </button>
          </div>
        )}
      </div>

      {/* Right: Calm Parallax Utility Cluster (Undo/Redo, + Add Shape & Consolidated Workspace Menu) */}
      <div className="flex items-center gap-2 ml-auto z-10">
        {/* Undo / Redo Controls */}
        <div className="flex items-center rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] p-0.5">
          <button
            type="button"
            onClick={() => onUndo?.()}
            disabled={!canUndo || !onUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo (Ctrl+Z)"
            className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--plx-text)] hover:bg-[var(--plx-surface)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRedo?.()}
            disabled={!canRedo || !onRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo (Ctrl+Y)"
            className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--plx-text)] hover:bg-[var(--plx-surface)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* + Add Shape Primary CTA */}
        <div className="relative" ref={addRef}>
          <button
            type="button"
            onClick={() => setAddMenuOpen((p) => !p)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-sm"
            style={{
              backgroundColor: 'var(--prism-primary)',
              color: 'var(--plx-bg)',
              boxShadow: addMenuOpen ? '0 0 12px var(--plx-accent-glow)' : undefined,
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="font-display">Add Shape</span>
            <ChevronDown
              className={`w-3.5 h-3.5 opacity-80 transition-transform ${
                addMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {addMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl z-50 p-1.5">
              <div className="px-2.5 py-1 tabular-nums-mono text-[10px] tracking-wider uppercase text-[var(--plx-text-muted)]">
                Add Process Shape
              </div>
              {SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    onAddShape(opt.kind);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left hover:bg-[var(--plx-card)] transition-colors"
                >
                  <span style={{ color: 'var(--prism-primary)' }}>{opt.icon}</span>
                  <div>
                    <div className="text-xs font-semibold text-[var(--plx-text)]">{opt.label}</div>
                    <div className="text-[10.5px] text-[var(--plx-text-muted)]">{opt.sub}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Hidden Import Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".meridian,.json,application/json,.mmd,.mermaid,.bpmn,.xml,.vsdx"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Consolidated Workspace / Project Dropdown (Matches Parallax's Project Menu) */}
        <div className="relative" ref={workspaceRef}>
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((p) => !p)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-card)] hover:border-[var(--plx-border-hover)] text-xs font-medium text-[var(--plx-text)] transition-colors"
          >
            <Layers className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
            <span className="hidden sm:inline font-display">Workspace</span>
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: isSyncBridgeActive
                  ? 'var(--prism-success)'
                  : 'var(--prism-primary)',
              }}
            />
          </button>

          {workspaceMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-64 p-1.5 rounded-xl bg-[var(--plx-surface)] border border-[var(--plx-border)] shadow-2xl z-50 flex flex-col gap-0.5 text-xs">
              <div className="px-2.5 py-2 rounded-lg bg-[var(--plx-card)]/60 border border-[var(--plx-border)]/70 mb-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--plx-text)]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: isSyncBridgeActive
                          ? 'var(--prism-success)'
                          : 'var(--prism-warning)',
                      }}
                    />
                    <span>{isSyncBridgeActive ? 'MCP Live Sync' : 'Local Browser Storage'}</span>
                  </span>
                  <span className="tabular-nums-mono text-[9px] uppercase tracking-wider text-[var(--plx-text-muted)]">
                    {isSyncBridgeActive ? 'Synced' : 'Browser'}
                  </span>
                </div>
                {!isSyncBridgeActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      onExportJsonWorkspace();
                    }}
                    className="mt-1.5 w-full px-2 py-1 rounded-md border border-[var(--plx-border)] hover:border-[var(--prism-primary)] bg-[var(--plx-surface)] text-[10.5px] font-medium text-[var(--prism-primary)] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Save Workspace (.meridian)</span>
                  </button>
                )}
              </div>

              <div className="px-2.5 py-1 text-[9px] uppercase font-bold text-[var(--plx-text-muted)] tracking-wider opacity-70">
                Maps &amp; Studio
              </div>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onOpenVault('right');
                }}
                className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2.5">
                  <Layers className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  <span>Maps Vault</span>
                </span>
                <span className="tabular-nums-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--plx-card)] border border-[var(--plx-border)] text-[var(--prism-primary)]">
                  {mapCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onOpenThemeStudio();
                }}
                className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2.5">
                  <Palette className="w-3.5 h-3.5" style={{ color: 'var(--prism-secondary)' }} />
                  <span>Theme Studio</span>
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/20"
                  style={{ backgroundColor: 'var(--prism-primary)' }}
                />
              </button>

              <div className="my-1 border-t border-[var(--plx-border)]/50" />

              <div className="px-2.5 py-0.5 text-[9px] uppercase font-bold text-[var(--plx-text-muted)] tracking-wider opacity-70">
                Export &amp; Data
              </div>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportExecutiveHtml();
                }}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2.5">
                  <Layers className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                  <span>Export Executive HTML Pack</span>
                </span>
                <span className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded bg-[var(--plx-card)] border border-[var(--plx-border)] text-[var(--prism-primary)]">
                  HTML
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportPng();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>{isExportingPng ? 'Exporting PNG…' : 'Export PNG (2× Retina)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportSvg();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>Export Vector SVG</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportMermaid();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <GitBranch className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>Export Mermaid (.mmd)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportBpmn();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>Export BPMN 2.0 XML (.bpmn)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportMarkdown();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>Export Markdown Spec</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportJsonMap();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <Download className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
                <span>Export Map JSON</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onExportJsonWorkspace();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>Export Workspace (.meridian)</span>
              </button>

              <div className="my-1 border-t border-[var(--plx-border)]/50" />

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  if (onTriggerDesktopOpen) {
                    onTriggerDesktopOpen();
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <Upload className="w-3.5 h-3.5" style={{ color: 'var(--prism-primary)' }} />
                <span>Import .meridian / JSON / BPMN…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onOpenCsvCalibration();
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text)]"
              >
                <Activity className="w-3.5 h-3.5" style={{ color: 'var(--prism-secondary)' }} />
                <span>Calibrate Timings (CSV)…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  onCopyMcpConfig();
                }}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--plx-card)] text-left text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
              >
                <span className="flex items-center gap-2.5">
                  <FileCode2 className="w-3.5 h-3.5" style={{ color: 'var(--prism-secondary)' }} />
                  <span>Copy Offline MCP Config</span>
                </span>
                <span className="tabular-nums-mono text-[9px] px-1.5 py-0.5 rounded border border-[var(--plx-border)] text-[var(--prism-secondary)]">
                  MCP
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
