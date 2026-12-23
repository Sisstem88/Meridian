import React from 'react';
import { createDefaultWorkspaceMaps } from '../data/blankWorkspace';
import { STORAGE_KEYS } from '../store/persistence';
import { ProcessMap } from '../types/process';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Safely reads persisted process maps from localStorage, falling back to
 * a clean blank workspace if storage is empty, inaccessible, or malformed.
 */
export function readEmergencyWorkspaceMaps(): ProcessMap[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.maps);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ProcessMap[];
      }
    }
  } catch {
    // Fall back to a clean blank workspace if localStorage is unavailable or corrupt
  }
  return createDefaultWorkspaceMaps();
}

/**
 * Serialises the emergency workspace bundle and triggers a .meridian.json download.
 */
export function downloadEmergencyWorkspaceJson(maps: ProcessMap[] = readEmergencyWorkspaceMaps()): void {
  const payload = JSON.stringify({ suite: 'SISSTEM88-MERIDIAN', version: 2, maps }, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `meridian-emergency-workspace-${new Date().toISOString().slice(0, 10)}.meridian.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Top-level React error boundary providing a themed recovery card so users
 * can back up their workspace JSON, reload, or reset to a clean workspace.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[Meridian] Uncaught rendering error:', error, errorInfo);
  }

  private handleDownloadEmergencyJson = (): void => {
    const maps = readEmergencyWorkspaceMaps();
    downloadEmergencyWorkspaceJson(maps);
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetToSampleMaps = (): void => {
    try {
      localStorage.removeItem(STORAGE_KEYS.maps);
      localStorage.removeItem(STORAGE_KEYS.activeMapId);
    } catch {
      // Ignore storage cleanup failures before reloading
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const errorMessage = this.state.error?.message?.trim() || 'An unexpected rendering error occurred.';

    return (
      <div
        role="alert"
        className="min-h-screen w-full flex items-center justify-center p-6"
        style={{
          backgroundColor: 'var(--plx-bg, #0b0f19)',
          color: 'var(--plx-text, #f8fafc)',
        }}
      >
        <div
          className="w-full max-w-lg rounded-2xl p-6 shadow-2xl"
          style={{
            backgroundColor: 'var(--plx-surface, #111827)',
            border: '1px solid var(--plx-border, rgba(55, 65, 81, 0.75))',
          }}
        >
          <div className="flex items-center gap-3 mb-4">
            <span
              aria-hidden="true"
              className="inline-flex h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--prism-danger, #f43f5e)' }}
            />
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--prism-warning, #fbbf24)' }}
            >
              Meridian Recovery Console
            </span>
          </div>

          <h1 className="text-xl font-semibold mb-2" style={{ color: 'var(--plx-text, #f8fafc)' }}>
            Something interrupted the workspace view
          </h1>

          <p className="text-sm mb-4 leading-relaxed" style={{ color: 'var(--plx-text-muted, #94a3b8)' }}>
            Your saved maps remain intact in browser storage. Download an emergency workspace backup before
            reloading or resetting to a clean empty workspace.
          </p>

          <div
            className="rounded-lg px-3 py-2.5 mb-6 text-xs font-mono break-words"
            style={{
              backgroundColor: 'var(--plx-bg, #0b0f19)',
              border: '1px solid var(--plx-border, rgba(55, 65, 81, 0.65))',
              color: 'var(--prism-danger, #f43f5e)',
            }}
          >
            {errorMessage}
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={this.handleDownloadEmergencyJson}
              className="w-full rounded-lg px-4 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--plx-accent, #38bdf8)',
                color: '#0b0f19',
              }}
            >
              Download Emergency Workspace JSON
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full rounded-lg px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--plx-card-header, rgba(31, 41, 55, 0.75))',
                  border: '1px solid var(--plx-border, rgba(55, 65, 81, 0.65))',
                  color: 'var(--plx-text, #f8fafc)',
                }}
              >
                Reload Meridian
              </button>

              <button
                type="button"
                onClick={this.handleResetToSampleMaps}
                className="w-full rounded-lg px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'transparent',
                  border: '1px solid var(--prism-danger, #f43f5e)',
                  color: 'var(--prism-danger, #f43f5e)',
                }}
              >
                Reset Workspace
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
