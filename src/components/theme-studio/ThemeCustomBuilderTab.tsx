import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Eye,
  Flag,
  GitFork,
  Octagon,
  Palette,
  Play,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  SANZO_FAMILY_LABELS,
  SANZO_WADA_COMBINATIONS,
  SanzoColourFamily,
  SanzoPolarity,
} from '../../store/sanzoWada';
import { ThemePreset } from '../../store/themes';
import {
  BuilderDraft,
  applySanzoSeedToDraft,
  flipDraftPolarity,
  hexToRgba,
  isLightHex,
  presetToDraft,
  rotateDraftSanzoRoles,
  toHexColor,
} from './themeDraft';

const ColorControl: React.FC<{
  label: string;
  value: string;
  onChange: (hex: string) => void;
}> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-bg)]/65">
    <span className="text-[11px] font-medium text-[var(--plx-text)] truncate">{label}</span>
    <div className="flex items-center gap-1.5 shrink-0">
      <input
        type="color"
        value={toHexColor(value)}
        onChange={(e) => onChange(e.target.value)}
        className="w-5 h-5 rounded cursor-pointer border border-white/15 bg-transparent p-0"
      />
      <input
        type="text"
        value={value.toUpperCase()}
        onChange={(e) => onChange(e.target.value)}
        className="w-[68px] h-6 px-1.5 rounded border text-[10.5px] tabular-nums-mono uppercase"
      />
    </div>
  </div>
);

interface ThemeCustomBuilderTabProps {
  draft: BuilderDraft;
  allThemes: ThemePreset[];
  livePreviewCanvas: boolean;
  onDraftChange: (next: BuilderDraft) => void;
  onLivePreviewChange: (live: boolean) => void;
  onSave: () => void;
  onReset: () => void;
}

export const ThemeCustomBuilderTab: React.FC<ThemeCustomBuilderTabProps> = ({
  draft,
  allThemes,
  livePreviewCanvas,
  onDraftChange,
  onLivePreviewChange,
  onSave,
  onReset,
}) => {
  const [seedExpanded, setSeedExpanded] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<SanzoColourFamily | 'all'>('all');
  const [swatchCountFilter, setSwatchCountFilter] = useState<0 | 2 | 3 | 4>(0);
  const [seedQuery, setSeedQuery] = useState('');

  const currentPolarity: SanzoPolarity =
    draft.sanzo?.polarity ?? (draft.mode === 'light' || isLightHex(draft.bg) ? 'washi-paper' : 'dark-ink');

  const filteredCombinations = useMemo(() => {
    const q = seedQuery.trim().toLowerCase();
    return SANZO_WADA_COMBINATIONS.filter((combo) => {
      if (swatchCountFilter !== 0 && combo.swatchCount !== swatchCountFilter) return false;
      if (familyFilter !== 'all' && !combo.families.includes(familyFilter)) return false;
      if (!q) return true;
      return (
        String(combo.id) === q ||
        `#${combo.id}` === q ||
        combo.title.toLowerCase().includes(q)
      );
    });
  }, [familyFilter, swatchCountFilter, seedQuery]);

  const handlePolarityChange = (target: SanzoPolarity) => {
    onDraftChange(flipDraftPolarity(draft, target));
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] overflow-hidden">
      {/* LEFT: Scrollable Colour Controls + Collapsible Sanzo Wada Seed Drawer */}
      <div className="overflow-y-auto p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-[var(--plx-border)]">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block tabular-nums-mono text-[10px] uppercase text-[var(--plx-text-muted)] mb-1">
              Theme Name
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onDraftChange({ ...draft, name: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border text-xs"
            />
          </div>

          <div>
            <label className="block tabular-nums-mono text-[10px] uppercase text-[var(--plx-text-muted)] mb-1">
              Load Base Preset
            </label>
            <select
              value=""
              onChange={(e) => {
                const found = allThemes.find((t) => t.id === e.target.value);
                if (found) onDraftChange(presetToDraft(found, !found.isCustom));
              }}
              className="w-full h-9 px-2.5 rounded-lg border text-xs"
            >
              <option value="">Load from preset…</option>
              {allThemes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Progressive-Disclosure Collapsible Sanzo Wada Seed Bar */}
        <div className="rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/50 overflow-hidden">
          <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSeedExpanded((prev) => !prev)}
              aria-expanded={seedExpanded}
              className="inline-flex items-center gap-2 text-xs font-medium text-[var(--plx-text)] hover:text-[var(--prism-primary)] transition-colors"
            >
              {seedExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--prism-primary)]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[var(--plx-text-muted)]" />
              )}
              <Palette className="w-3.5 h-3.5 text-[var(--prism-primary)]" />
              <span>Seed from Palette</span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--plx-card-header)] border border-[var(--plx-border)] tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                Sanzo Wada (348)
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              {draft.sanzo && (
                <div className="hidden sm:flex items-center gap-1 pr-1.5 border-r border-[var(--plx-border)]">
                  <span className="tabular-nums-mono text-[10px] text-[var(--plx-text-muted)]">
                    #{draft.sanzo.combinationId}
                  </span>
                  {draft.sanzo.swatchHexes.map((hex, i) => (
                    <span
                      key={i}
                      className="w-2.5 h-2.5 rounded-full border border-white/25"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              )}

              <div
                role="group"
                aria-label="Canvas polarity"
                className="inline-flex items-center p-0.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-surface)]"
              >
                <button
                  type="button"
                  onClick={() => handlePolarityChange('dark-ink')}
                  className="px-2 py-0.5 rounded text-[10px] font-medium transition-colors"
                  style={{
                    backgroundColor:
                      currentPolarity === 'dark-ink' ? 'var(--plx-card-header)' : 'transparent',
                    color:
                      currentPolarity === 'dark-ink'
                        ? 'var(--prism-primary)'
                        : 'var(--plx-text-muted)',
                  }}
                >
                  Dark Ink
                </button>
                <button
                  type="button"
                  onClick={() => handlePolarityChange('washi-paper')}
                  className="px-2 py-0.5 rounded text-[10px] font-medium transition-colors"
                  style={{
                    backgroundColor:
                      currentPolarity === 'washi-paper' ? 'var(--plx-card-header)' : 'transparent',
                    color:
                      currentPolarity === 'washi-paper'
                        ? 'var(--prism-primary)'
                        : 'var(--plx-text-muted)',
                  }}
                >
                  Washi Paper
                </button>
              </div>

              {draft.sanzo && (
                <button
                  type="button"
                  onClick={() => onDraftChange(rotateDraftSanzoRoles(draft))}
                  title="Rotate Sanzo Wada swatch roles"
                  className="h-6 px-2 rounded-lg border border-[var(--plx-border)] hover:border-[var(--prism-primary)] text-[10px] font-medium inline-flex items-center gap-1 text-[var(--plx-text)]"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Rotate Swatch Roles</span>
                </button>
              )}
            </div>
          </div>

          {seedExpanded && (
            <div className="p-3 pt-2 border-t border-[var(--plx-border)] space-y-2.5 bg-[var(--plx-surface)]/45">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="tabular-nums-mono text-[9.5px] uppercase text-[var(--plx-text-muted)] mr-1">
                    Swatches:
                  </span>
                  {([0, 2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setSwatchCountFilter(cnt)}
                      className="px-2 py-0.5 rounded border text-[10px] tabular-nums-mono transition-colors"
                      style={{
                        borderColor:
                          swatchCountFilter === cnt ? 'var(--prism-primary)' : 'var(--plx-border)',
                        color:
                          swatchCountFilter === cnt
                            ? 'var(--prism-primary)'
                            : 'var(--plx-text-muted)',
                        backgroundColor:
                          swatchCountFilter === cnt ? 'var(--plx-card-header)' : 'transparent',
                      }}
                    >
                      {cnt === 0 ? 'All' : String(cnt)}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={seedQuery}
                  onChange={(e) => setSeedQuery(e.target.value)}
                  placeholder="Search pigment or #1–348…"
                  className="h-7 px-2.5 rounded-lg border text-[11px] w-44"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {SANZO_FAMILY_LABELS.map((fam) => (
                  <button
                    key={fam.id}
                    type="button"
                    onClick={() => setFamilyFilter(fam.id)}
                    className="px-2 py-0.5 rounded-md border text-[10px] transition-colors"
                    style={{
                      borderColor:
                        familyFilter === fam.id ? 'var(--prism-primary)' : 'var(--plx-border)',
                      color:
                        familyFilter === fam.id ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                      backgroundColor:
                        familyFilter === fam.id ? 'var(--plx-card-header)' : 'transparent',
                    }}
                  >
                    {fam.label}
                  </button>
                ))}
              </div>

              <div className="max-h-44 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredCombinations.map((combo) => {
                  const isSeeded = draft.sanzo?.combinationId === combo.id;
                  return (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() =>
                        onDraftChange(
                          applySanzoSeedToDraft(draft, combo.id, currentPolarity, 0)
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2"
                      style={{
                        borderColor: isSeeded ? 'var(--prism-primary)' : 'var(--plx-border)',
                        backgroundColor: isSeeded
                          ? 'var(--plx-card-header)'
                          : 'var(--plx-bg)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="tabular-nums-mono text-[9.5px] text-[var(--plx-text-muted)]">
                          No. {combo.id} · {combo.swatchCount} swatches
                        </div>
                        <div className="text-[11px] font-medium text-[var(--plx-text)] truncate">
                          {combo.title}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {combo.swatches.map((sw, idx) => (
                          <span
                            key={idx}
                            title={sw.name}
                            className="w-3 h-3 rounded-sm border border-black/20"
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
                {filteredCombinations.length === 0 && (
                  <div className="col-span-full py-4 text-center text-[11px] text-[var(--plx-text-muted)]">
                    No Sanzo Wada combinations match the current filter.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
              Background &amp; Chrome
            </div>
            <ColorControl
              label="Canvas Background"
              value={draft.bg}
              onChange={(bg) => onDraftChange({ ...draft, bg })}
            />
            <ColorControl
              label="Topbar & Chrome"
              value={draft.surface}
              onChange={(surface) => onDraftChange({ ...draft, surface })}
            />
            <ColorControl
              label="Dot-Grid Markers"
              value={draft.gridDot}
              onChange={(gridDot) => onDraftChange({ ...draft, gridDot })}
            />
            <ColorControl
              label="Primary Text"
              value={draft.text}
              onChange={(text) => onDraftChange({ ...draft, text })}
            />
            <ColorControl
              label="Muted Text"
              value={draft.textMuted}
              onChange={(textMuted) => onDraftChange({ ...draft, textMuted })}
            />
          </div>

          <div className="space-y-1.5">
            <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
              Cards &amp; Shapes
            </div>
            <ColorControl
              label="Card Background"
              value={draft.cardBg}
              onChange={(cardBg) => onDraftChange({ ...draft, cardBg })}
            />
            <ColorControl
              label="Card Header Strip"
              value={draft.cardHeader}
              onChange={(cardHeader) => onDraftChange({ ...draft, cardHeader })}
            />
            <ColorControl
              label="Shape Background"
              value={draft.shapeBg}
              onChange={(shapeBg) => onDraftChange({ ...draft, shapeBg })}
            />
            <ColorControl
              label="Shape Outline"
              value={draft.shapeOutline}
              onChange={(shapeOutline) => onDraftChange({ ...draft, shapeOutline })}
            />
            <ColorControl
              label="Friction / Bottleneck"
              value={draft.danger}
              onChange={(danger) => onDraftChange({ ...draft, danger })}
            />
          </div>

          <div className="space-y-1.5">
            <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
              Lines &amp; Animation
            </div>
            <ColorControl
              label="Connection Lines"
              value={draft.lineColor}
              onChange={(lineColor) => onDraftChange({ ...draft, lineColor })}
            />
            <ColorControl
              label="Line Pulse Animation"
              value={draft.linePulse}
              onChange={(linePulse) => onDraftChange({ ...draft, linePulse })}
            />
            <ColorControl
              label="Central Meridian Spine"
              value={draft.spineLine}
              onChange={(spineLine) => onDraftChange({ ...draft, spineLine })}
            />

            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-bg)]/65">
              <span className="text-[11px] font-medium text-[var(--plx-text)]">Pulse Speed</span>
              <div className="flex items-center gap-1">
                {[
                  { label: 'Fast', val: '0.65s' },
                  { label: 'Normal', val: '1.3s' },
                  { label: 'Calm', val: '2.4s' },
                ].map((spd) => (
                  <button
                    key={spd.val}
                    type="button"
                    onClick={() => onDraftChange({ ...draft, pulseDuration: spd.val })}
                    className="px-2 py-0.5 rounded text-[10px] tabular-nums-mono border"
                    style={{
                      borderColor:
                        draft.pulseDuration === spd.val
                          ? 'var(--prism-primary)'
                          : 'var(--plx-border)',
                      color:
                        draft.pulseDuration === spd.val
                          ? 'var(--prism-primary)'
                          : 'var(--plx-text-muted)',
                    }}
                  >
                    {spd.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="tabular-nums-mono text-[10px] uppercase tracking-wider text-[var(--plx-text-muted)]">
              Lane &amp; Accent Colours
            </div>
            <ColorControl
              label="Internal (INT) / Primary"
              value={draft.primary}
              onChange={(primary) => onDraftChange({ ...draft, primary })}
            />
            <ColorControl
              label="External (EXT) / Secondary"
              value={draft.secondary}
              onChange={(secondary) => onDraftChange({ ...draft, secondary })}
            />
            <ColorControl
              label="Neutral Spine / Tertiary"
              value={draft.tertiary}
              onChange={(tertiary) => onDraftChange({ ...draft, tertiary })}
            />
          </div>
        </div>
      </div>

      {/* RIGHT: Dedicated Tall Vertical Meridian Preview + Save/Reset Footer */}
      <div className="flex flex-col p-4 bg-[var(--plx-bg)]/45 min-h-0">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--plx-border)] shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--plx-text)]">
            <Eye className="w-3.5 h-3.5" style={{ color: draft.primary }} />
            <span>Live Vertical Preview</span>
          </span>
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--plx-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={livePreviewCanvas}
              onChange={(e) => onLivePreviewChange(e.target.checked)}
            />
            <span>Live on canvas</span>
          </label>
        </div>

        <div
          className="flex-1 my-3 rounded-xl border relative overflow-hidden flex items-center justify-center p-4"
          style={{
            backgroundColor: draft.bg,
            borderColor: draft.shapeOutline,
            backgroundImage: `radial-gradient(${hexToRgba(draft.gridDot, 0.28)} 1.25px, transparent 1.25px)`,
            backgroundSize: '20px 20px',
          }}
        >
          <div
            className="absolute top-3 bottom-3 left-1/2 -translate-x-1/2 w-px"
            style={{ borderLeft: `1.5px dashed ${hexToRgba(draft.spineLine, 0.55)}` }}
          />

          <div className="relative w-[320px] h-[360px]">
            <svg viewBox="0 0 320 360" className="absolute inset-0 w-full h-full pointer-events-none">
              <path d="M 160 318 L 160 296 Q 160 286 150 286 L 86 286 Q 76 286 76 276 L 76 254" fill="none" stroke={draft.lineColor} strokeWidth="1.75" />
              <path d="M 160 318 L 160 296 Q 160 286 150 286 L 86 286 Q 76 286 76 276 L 76 254" fill="none" stroke={draft.linePulse} strokeWidth="2.2" strokeLinecap="round" style={{ strokeDasharray: '4 18', animation: `meridianPulseFlow ${draft.pulseDuration} linear infinite` }} />
              <path d="M 76 202 L 76 184 Q 76 174 86 174 L 150 174 Q 160 174 160 164 L 160 156" fill="none" stroke={draft.lineColor} strokeWidth="1.75" />
              <path d="M 76 202 L 76 184 Q 76 174 86 174 L 150 174 Q 160 174 160 164 L 160 156" fill="none" stroke={draft.linePulse} strokeWidth="2.2" strokeLinecap="round" style={{ strokeDasharray: '4 18', animation: `meridianPulseFlow ${draft.pulseDuration} linear infinite` }} />
              <path d="M 196 132 L 234 132 Q 244 132 244 122 L 244 102" fill="none" stroke={draft.danger} strokeWidth="1.75" />
              <path d="M 196 132 L 234 132 Q 244 132 244 122 L 244 102" fill="none" stroke={draft.danger} strokeWidth="2.2" strokeLinecap="round" style={{ strokeDasharray: '4 18', animation: `meridianPulseFlow ${draft.pulseDuration} linear infinite` }} />
              <path d="M 244 50 L 244 42 Q 244 32 234 32 L 170 32 Q 160 32 160 22" fill="none" stroke={draft.lineColor} strokeWidth="1.75" />
              <rect x="155.5" y="281.5" width="9" height="9" rx="1.5" transform="rotate(45 160 286)" fill={draft.bg} stroke={draft.primary} strokeWidth="1.5" />
            </svg>

            <div className="absolute left-1/2 -translate-x-1/2 top-0 w-44 h-9 rounded-full border flex items-center justify-center gap-1.5 px-3" style={{ backgroundColor: draft.shapeBg, borderColor: draft.shapeOutline }}>
              <Flag className="w-3 h-3" style={{ color: draft.primary }} />
              <span className="font-display font-bold text-[11px] truncate" style={{ color: draft.text }}>
                Point B · Live
              </span>
            </div>

            <div className="absolute right-0 top-[48px] w-[144px] rounded-xl border overflow-hidden" style={{ backgroundColor: hexToRgba(draft.cardBg, 0.86), borderColor: draft.danger }}>
              <div className="px-2.5 py-1 flex items-center justify-between text-[9px] tabular-nums-mono" style={{ backgroundColor: hexToRgba(draft.cardHeader, 0.88), color: draft.primary }}>
                <span>03 · INT</span>
                <AlertTriangle className="w-2.5 h-2.5" style={{ color: draft.danger }} />
              </div>
              <div className="px-2.5 py-1.5 font-display font-bold text-[11px]" style={{ color: draft.text }}>
                AML Screening
              </div>
            </div>

            <div className="absolute left-1/2 -translate-x-1/2 top-[108px] w-[90px] h-[48px] flex items-center justify-center">
              <svg viewBox="0 0 90 48" className="absolute inset-0 w-full h-full">
                <polygon points="45,1 89,24 45,47 1,24" fill={draft.shapeBg} stroke={draft.shapeOutline} strokeWidth="1.25" />
              </svg>
              <span className="relative z-10 inline-flex items-center gap-1 tabular-nums-mono text-[9px] font-semibold" style={{ color: draft.tertiary }}>
                <GitFork className="w-2.5 h-2.5" />
                <span>Gate</span>
              </span>
            </div>

            <div className="absolute left-0 top-[200px] w-[144px] rounded-xl border overflow-hidden" style={{ backgroundColor: hexToRgba(draft.cardBg, 0.86), borderColor: draft.shapeOutline }}>
              <div className="px-2.5 py-1 flex items-center justify-between text-[9px] tabular-nums-mono" style={{ backgroundColor: hexToRgba(draft.cardHeader, 0.88), color: draft.secondary }}>
                <span>01 · EXT</span>
                <Octagon className="w-2.5 h-2.5" style={{ color: draft.tertiary }} />
              </div>
              <div className="px-2.5 py-1.5 font-display font-bold text-[11px]" style={{ color: draft.text }}>
                Client Intake
              </div>
            </div>

            <div className="absolute left-1/2 -translate-x-1/2 bottom-0 w-44 h-9 rounded-full border flex items-center justify-center gap-1.5 px-3" style={{ backgroundColor: draft.shapeBg, borderColor: draft.shapeOutline }}>
              <Play className="w-3 h-3" style={{ color: draft.success }} />
              <span className="font-display font-bold text-[11px] truncate" style={{ color: draft.text }}>
                Point A · Start
              </span>
            </div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-[var(--plx-border)] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSave}
              className="flex-1 h-9 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: draft.primary,
                color: isLightHex(draft.primary) ? '#0b0f19' : '#ffffff',
              }}
            >
              Save &amp; Apply Custom Theme
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Reset builder back to active theme"
              className="h-9 px-3 rounded-lg border border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)] hover:text-[var(--plx-text)] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
