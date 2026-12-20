import React from 'react';
import { Copy, Share2, Upload } from 'lucide-react';
import type { SuiteAdapterTarget } from '../../store/sanzoWada';

interface ThemeImportTabProps {
  importText: string;
  importStatus: string | null;
  suiteTarget: SuiteAdapterTarget;
  onSuiteTargetChange: (target: SuiteAdapterTarget) => void;
  onImportTextChange: (text: string) => void;
  onCopyActiveJson: () => void;
  onCopySuiteJson: () => void;
  onParseImport: () => void;
}

const SUITE_TARGETS: { id: SuiteAdapterTarget; label: string }[] = [
  { id: 'suite', label: 'Suite v1' },
  { id: 'parallax', label: 'Parallax' },
  { id: 'loom', label: 'Loom' },
  { id: 'apogee', label: 'Apogee' },
  { id: 'meridian', label: 'Meridian' },
];

export const ThemeImportTab: React.FC<ThemeImportTabProps> = ({
  importText,
  importStatus,
  suiteTarget,
  onSuiteTargetChange,
  onImportTextChange,
  onCopyActiveJson,
  onCopySuiteJson,
  onParseImport,
}) => (
  <div className="flex-1 overflow-y-auto p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-[var(--plx-text-muted)]">
        Paste Omarchy TOML, portable Suite Theme JSON, or Meridian / Parallax / Loom / Apogee theme JSON.
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onCopySuiteJson}
          className="h-8 px-3 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1.5 text-xs"
        >
          <Share2 className="w-3.5 h-3.5 text-[var(--prism-primary)]" />
          <span>Copy Suite JSON</span>
        </button>
        <button
          type="button"
          onClick={onCopyActiveJson}
          className="h-8 px-3 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] inline-flex items-center gap-1.5 text-xs"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Copy Active JSON</span>
        </button>
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/50">
      <span className="tabular-nums-mono text-[10px] uppercase text-[var(--plx-text-muted)]">
        Portable Suite Adapter Target
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {SUITE_TARGETS.map((target) => (
          <button
            key={target.id}
            type="button"
            onClick={() => onSuiteTargetChange(target.id)}
            className="px-2 py-0.5 rounded-md border text-[11px] transition-colors"
            style={{
              borderColor:
                suiteTarget === target.id ? 'var(--prism-primary)' : 'var(--plx-border)',
              color:
                suiteTarget === target.id ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
              backgroundColor:
                suiteTarget === target.id ? 'var(--plx-card-header)' : 'transparent',
            }}
          >
            {target.label}
          </button>
        ))}
      </div>
    </div>

    <textarea
      rows={10}
      value={importText}
      onChange={(e) => onImportTextChange(e.target.value)}
      placeholder='Paste JSON (Suite v1, Meridian, Parallax, Loom, Apogee) or TOML here…'
      className="w-full p-3 rounded-xl border tabular-nums-mono text-xs"
    />

    {importStatus && (
      <div className="text-xs tabular-nums-mono text-[var(--prism-primary)]">{importStatus}</div>
    )}

    <div className="flex justify-end">
      <button
        type="button"
        onClick={onParseImport}
        className="h-9 px-4 rounded-lg inline-flex items-center gap-2 text-xs font-semibold"
        style={{
          backgroundColor: 'var(--prism-primary)',
          color: 'var(--plx-bg)',
        }}
      >
        <Upload className="w-3.5 h-3.5" />
        <span>Load Into Custom Builder</span>
      </button>
    </div>
  </div>
);
