import React, { useEffect, useState } from 'react';
import { Palette, X } from 'lucide-react';
import { SuiteAdapterTarget, formatSuiteAdapterPayload } from '../store/sanzoWada';
import { MERIDIAN_THEMES, ThemePreset, getThemeById } from '../store/themes';
import { ThemeCustomBuilderTab } from './theme-studio/ThemeCustomBuilderTab';
import { ThemeGalleryTab } from './theme-studio/ThemeGalleryTab';
import { ThemeImportTab } from './theme-studio/ThemeImportTab';
import {
  BrowseFilter,
  BuilderDraft,
  StudioTab,
  draftToTokens,
  isLightHex,
  parseThemeImportToDraft,
  presetToDraft,
} from './theme-studio/themeDraft';

interface ThemeStudioModalProps {
  isOpen: boolean;
  activeThemeId: string;
  customThemes: ThemePreset[];
  onSelectTheme: (themeId: string) => void;
  onSaveCustomTheme: (theme: ThemePreset) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onClose: () => void;
}

export const ThemeStudioModal: React.FC<ThemeStudioModalProps> = ({
  isOpen,
  activeThemeId,
  customThemes,
  onSelectTheme,
  onSaveCustomTheme,
  onDeleteCustomTheme,
  onClose,
}) => {
  const [tab, setTab] = useState<StudioTab>('browse');
  const [filter, setFilter] = useState<BrowseFilter>('all');
  const [draft, setDraft] = useState<BuilderDraft>(() =>
    presetToDraft(getThemeById(activeThemeId, customThemes), true)
  );
  const [livePreviewCanvas, setLivePreviewCanvas] = useState(true);
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [suiteTarget, setSuiteTarget] = useState<SuiteAdapterTarget>('suite');

  const allThemes = [...MERIDIAN_THEMES, ...customThemes];
  const activePreset = getThemeById(activeThemeId, customThemes);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(presetToDraft(activePreset, !activePreset.isCustom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || tab !== 'custom' || !livePreviewCanvas) return;
    const tokens = draftToTokens(draft);
    const root = document.documentElement;
    root.style.colorScheme = isLightHex(draft.bg) ? 'light' : 'dark';
    Object.entries(tokens).forEach(([k, v]) => root.style.setProperty(k, v));
  }, [isOpen, tab, livePreviewCanvas, draft]);

  const handleCloseModal = () => {
    const tokens = activePreset.tokens;
    const root = document.documentElement;
    root.style.colorScheme = activePreset.mode;
    Object.entries(tokens).forEach(([k, v]) => root.style.setProperty(k, v));
    onClose();
  };

  if (!isOpen) return null;

  const filteredThemes =
    filter === 'all' ? allThemes : allThemes.filter((t) => t.category === filter);

  const handleSaveCustom = () => {
    const id = draft.id || `custom-${Date.now().toString(36)}`;
    const newTheme: ThemePreset = {
      id,
      name: draft.name.trim() || 'Custom Meridian Theme',
      description: draft.sanzo
        ? `Sanzo Wada Combination ${draft.sanzo.combinationId} (${draft.sanzo.polarity === 'washi-paper' ? 'Washi Paper' : 'Dark Ink'}).`
        : 'Custom Apogee/Meridian studio palette.',
      category: 'Custom',
      mode: isLightHex(draft.bg) ? 'light' : 'dark',
      isCustom: true,
      ...(draft.sanzo ? { sanzo: draft.sanzo } : {}),
      tokens: draftToTokens(draft),
    };
    onSaveCustomTheme(newTheme);
    onSelectTheme(newTheme.id);
    setTab('browse');
  };

  const handleParseImport = () => {
    try {
      const parsed = parseThemeImportToDraft(importText, activePreset);
      setDraft(parsed.draft);
      setTab('custom');
      setImportStatus(parsed.message);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Invalid JSON or TOML.');
    }
  };

  const handleCopyActiveJson = () => {
    const payload = JSON.stringify(activePreset, null, 2);
    navigator.clipboard?.writeText(payload).then(() => {
      setImportStatus('Copied active theme JSON to clipboard.');
    });
  };

  const handleCopySuiteJson = () => {
    const payload = formatSuiteAdapterPayload(activePreset, suiteTarget);
    setImportText(payload);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).then(() => {
        setImportStatus(`Generated & copied ${suiteTarget} JSON adapter payload.`);
      });
    } else {
      setImportStatus(`Generated ${suiteTarget} JSON adapter payload below.`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={handleCloseModal}
    >
      <div
        className="w-full max-w-5xl h-[86vh] max-h-[820px] flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl overflow-hidden text-[var(--plx-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 plx-header-strip flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border border-[var(--plx-border)]"
              style={{ backgroundColor: 'var(--plx-bg)', color: 'var(--prism-primary)' }}
            >
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base">
                Meridian Theme Studio
              </h2>
              <p className="text-[11px] text-[var(--plx-text-muted)]">
                Customise backgrounds, cards, shape fills, outlines, lines, and pulse animations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-0.5 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/70">
              {(
                [
                  { id: 'browse', label: 'Gallery' },
                  { id: 'custom', label: 'Custom Builder' },
                  { id: 'import', label: 'TOML / JSON' },
                ] as { id: StudioTab; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: tab === item.id ? 'var(--plx-card-header)' : 'transparent',
                    color: tab === item.id ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {tab === 'browse' && (
            <ThemeGalleryTab
              filteredThemes={filteredThemes}
              customThemeCount={customThemes.length}
              activeThemeId={activeThemeId}
              filter={filter}
              onFilterChange={setFilter}
              onSelectTheme={onSelectTheme}
              onNewCustomTheme={() => {
                setDraft(presetToDraft(activePreset, true));
                setTab('custom');
              }}
              onEditCustomTheme={(preset) => {
                setDraft(presetToDraft(preset, false));
                setTab('custom');
              }}
              onDeleteCustomTheme={onDeleteCustomTheme}
            />
          )}

          {tab === 'custom' && (
            <ThemeCustomBuilderTab
              draft={draft}
              allThemes={allThemes}
              livePreviewCanvas={livePreviewCanvas}
              onDraftChange={setDraft}
              onLivePreviewChange={setLivePreviewCanvas}
              onSave={handleSaveCustom}
              onReset={() => setDraft(presetToDraft(activePreset, !activePreset.isCustom))}
            />
          )}

          {tab === 'import' && (
            <ThemeImportTab
              importText={importText}
              importStatus={importStatus}
              suiteTarget={suiteTarget}
              onSuiteTargetChange={setSuiteTarget}
              onImportTextChange={setImportText}
              onCopyActiveJson={handleCopyActiveJson}
              onCopySuiteJson={handleCopySuiteJson}
              onParseImport={handleParseImport}
            />
          )}
        </div>
      </div>
    </div>
  );
};
