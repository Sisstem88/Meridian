import React from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import { ThemePreset } from '../../store/themes';
import { BrowseFilter } from './themeDraft';

interface ThemeGalleryTabProps {
  filteredThemes: ThemePreset[];
  customThemeCount: number;
  activeThemeId: string;
  filter: BrowseFilter;
  onFilterChange: (filter: BrowseFilter) => void;
  onSelectTheme: (themeId: string) => void;
  onNewCustomTheme: () => void;
  onEditCustomTheme: (preset: ThemePreset) => void;
  onDeleteCustomTheme: (themeId: string) => void;
}

export const ThemeGalleryTab: React.FC<ThemeGalleryTabProps> = ({
  filteredThemes,
  customThemeCount,
  activeThemeId,
  filter,
  onFilterChange,
  onSelectTheme,
  onNewCustomTheme,
  onEditCustomTheme,
  onDeleteCustomTheme,
}) => (
  <div className="flex-1 overflow-y-auto p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'Standard', label: 'Standard' },
            { id: 'Omarchy', label: 'Omarchy' },
            { id: 'Sensory & Accessibility', label: 'Sensory' },
            { id: 'Sanzo Wada', label: 'Sanzo Wada' },
            { id: 'Custom', label: `Custom (${customThemeCount})` },
          ] as { id: BrowseFilter; label: string }[]
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onFilterChange(f.id)}
            className="px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors"
            style={{
              borderColor: filter === f.id ? 'var(--prism-primary)' : 'var(--plx-border)',
              color: filter === f.id ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
              backgroundColor: filter === f.id ? 'var(--plx-card-header)' : 'transparent',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onNewCustomTheme}
        className="h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold"
        style={{
          backgroundColor: 'var(--prism-primary)',
          color: 'var(--plx-bg)',
        }}
      >
        <Plus className="w-3.5 h-3.5" />
        <span>New Custom Theme</span>
      </button>
    </div>

    {filteredThemes.length === 0 ? (
      <div className="py-12 text-center border border-dashed border-[var(--plx-border)] rounded-xl text-xs text-[var(--plx-text-muted)]">
        No saved custom themes yet. Click “New Custom Theme” to build one.
      </div>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {filteredThemes.map((preset) => {
          const isActive = preset.id === activeThemeId;
          const borderChrome =
            preset.mode === 'light' ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)';
          const swatchBorder =
            preset.mode === 'light' ? 'rgba(15, 23, 42, 0.2)' : 'rgba(255, 255, 255, 0.2)';
          return (
            <div
              key={preset.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectTheme(preset.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTheme(preset.id);
                }
              }}
              className="p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3"
              style={{
                backgroundColor: preset.tokens['--plx-bg'],
                borderColor: isActive
                  ? preset.tokens['--prism-primary']
                  : preset.tokens['--plx-border'],
                boxShadow: isActive
                  ? `0 0 18px -4px ${preset.tokens['--plx-accent-glow']}`
                  : 'none',
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className="font-display font-bold text-sm"
                    style={{ color: preset.tokens['--plx-text'] }}
                  >
                    {preset.name}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {isActive && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] tabular-nums-mono"
                        style={{
                          backgroundColor: preset.tokens['--plx-card-header'],
                          color: preset.tokens['--prism-primary'],
                          border: `1px solid ${preset.tokens['--prism-primary']}`,
                        }}
                      >
                        <Check className="w-2.5 h-2.5" />
                        Active
                      </span>
                    )}
                    {preset.isCustom && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditCustomTheme(preset);
                          }}
                          title="Edit custom theme"
                          className="p-1 rounded border hover:opacity-80"
                          style={{
                            borderColor: borderChrome,
                            color: preset.tokens['--plx-text-muted'],
                          }}
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomTheme(preset.id);
                          }}
                          title="Delete custom theme"
                          className="p-1 rounded border hover:border-rose-400 text-rose-400"
                          style={{ borderColor: borderChrome }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: preset.tokens['--plx-text-muted'] }}
                >
                  {preset.description}
                </p>
              </div>

              <div
                className="flex items-center justify-between pt-2 border-t"
                style={{ borderColor: borderChrome }}
              >
                <span
                  className="tabular-nums-mono text-[9.5px] uppercase"
                  style={{ color: preset.tokens['--plx-text-muted'] }}
                >
                  {preset.category}
                  {preset.sanzo ? ` · #${preset.sanzo.combinationId}` : ''}
                </span>
                <div className="flex items-center gap-1">
                  {[
                    preset.tokens['--m-shape-bg'],
                    preset.tokens['--m-shape-outline'],
                    preset.tokens['--m-line-color'],
                    preset.tokens['--prism-secondary'],
                    preset.tokens['--prism-primary'],
                  ].map((hex, i) => (
                    <span
                      key={i}
                      className="w-3.5 h-3.5 rounded-full border"
                      style={{ backgroundColor: hex, borderColor: swatchBorder }}
                    />
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    )}
  </div>
);
