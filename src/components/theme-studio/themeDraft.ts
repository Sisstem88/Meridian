import {
  SanzoPolarity,
  SanzoSeedMetadata,
  SuiteThemeJson,
  adaptSuiteThemeToMeridian,
  deriveSemanticProtections,
  deriveThemeFromSanzoCombination,
  ensureMinContrast,
  getSanzoCombinationById,
  mixHex,
  relativeLuminance,
} from '../../store/sanzoWada';
import { ThemePreset, ThemeTokens } from '../../store/themes';

export type StudioTab = 'browse' | 'custom' | 'import';
export type BrowseFilter =
  | 'all'
  | 'Standard'
  | 'Omarchy'
  | 'Sensory & Accessibility'
  | 'Sanzo Wada'
  | 'Custom';

export interface BuilderDraft {
  id: string;
  name: string;
  mode: 'dark' | 'light';
  bg: string;
  surface: string;
  gridDot: string;
  cardBg: string;
  cardHeader: string;
  shapeBg: string;
  shapeOutline: string;
  lineColor: string;
  linePulse: string;
  pulseDuration: string;
  spineLine: string;
  primary: string;
  secondary: string;
  tertiary: string;
  success: string;
  warning: string;
  danger: string;
  text: string;
  textMuted: string;
  sanzo?: SanzoSeedMetadata;
}

export function toHexColor(value: string, fallback = '#0b0f19'): string {
  const c = (value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toLowerCase();
  }
  const match = c.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (match) {
    const hex = (n: string) =>
      Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
  }
  return fallback;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = toHexColor(hex, '#111827').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isLightHex(hex: string): boolean {
  const clean = toHexColor(hex, '#111827').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58;
}

export function presetToDraft(preset: ThemePreset, asNew = false): BuilderDraft {
  const t = preset.tokens;
  return {
    id: asNew ? '' : preset.id,
    name: asNew ? `${preset.name} (Custom)` : preset.name,
    mode: preset.mode,
    bg: toHexColor(t['--plx-bg'], '#0b0f19'),
    surface: toHexColor(t['--plx-surface'], '#111827'),
    gridDot: toHexColor(t['--plx-grid-dot'], '#475569'),
    cardBg: toHexColor(t['--plx-card'], '#111827'),
    cardHeader: toHexColor(t['--plx-card-header'], '#1f2937'),
    shapeBg: toHexColor(t['--m-shape-bg'], '#111827'),
    shapeOutline: toHexColor(t['--m-shape-outline'], '#374151'),
    lineColor: toHexColor(t['--m-line-color'], '#64748b'),
    linePulse: toHexColor(t['--m-line-pulse'], '#38bdf8'),
    pulseDuration: t['--m-pulse-duration'] || '1.3s',
    spineLine: toHexColor(t['--m-spine-line'], '#64748b'),
    primary: toHexColor(t['--prism-primary'], '#38bdf8'),
    secondary: toHexColor(t['--prism-secondary'], '#818cf8'),
    tertiary: toHexColor(t['--prism-tertiary'], '#c084fc'),
    success: toHexColor(t['--prism-success'], preset.mode === 'light' ? '#047857' : '#34d399'),
    warning: toHexColor(t['--prism-warning'], preset.mode === 'light' ? '#b45309' : '#fbbf24'),
    danger: toHexColor(t['--prism-danger'], preset.mode === 'light' ? '#dc2626' : '#f43f5e'),
    text: toHexColor(t['--plx-text'], preset.mode === 'light' ? '#18191e' : '#f8fafc'),
    textMuted: toHexColor(t['--plx-text-muted'], preset.mode === 'light' ? '#52525b' : '#94a3b8'),
    ...(preset.sanzo ? { sanzo: { ...preset.sanzo } } : {}),
  };
}

export function draftToTokens(d: BuilderDraft): ThemeTokens {
  const light = isLightHex(d.bg);
  return {
    '--plx-bg': d.bg,
    '--plx-surface': d.surface,
    '--plx-card': hexToRgba(d.cardBg, light ? 0.92 : 0.82),
    '--plx-card-header': hexToRgba(d.cardHeader, light ? 0.92 : 0.85),
    '--plx-border': hexToRgba(d.shapeOutline, light ? 0.92 : 0.75),
    '--plx-border-hover': d.shapeOutline,
    '--plx-border-focus': d.primary,
    '--plx-text': d.text,
    '--plx-text-muted': d.textMuted,
    '--plx-accent': d.primary,
    '--plx-accent-glow': hexToRgba(d.primary, light ? 0.22 : 0.35),
    '--prism-primary': d.primary,
    '--prism-secondary': d.secondary,
    '--prism-tertiary': d.tertiary,
    '--prism-quaternary': d.danger,
    '--prism-success': d.success,
    '--prism-warning': d.warning,
    '--prism-danger': d.danger,
    '--plx-grid-dot': hexToRgba(d.gridDot, light ? 0.18 : 0.22),
    '--plx-guide-line': d.primary,
    '--m-spine-line': hexToRgba(d.spineLine, light ? 0.56 : 0.45),
    '--m-shape-bg': d.shapeBg,
    '--m-shape-outline': d.shapeOutline,
    '--m-line-color': d.lineColor,
    '--m-line-pulse': d.linePulse,
    '--m-pulse-duration': d.pulseDuration,
  };
}

export function applySanzoSeedToDraft(
  draft: BuilderDraft,
  combinationId: number,
  polarity: SanzoPolarity,
  rotationOffset = 0
): BuilderDraft {
  const combo = getSanzoCombinationById(combinationId);
  if (!combo) return draft;
  const derived = deriveThemeFromSanzoCombination(combo, polarity, rotationOffset);
  const t = derived.tokens;
  return {
    ...draft,
    name: `Sanzo No. ${combo.id} · ${polarity === 'washi-paper' ? 'Washi Paper' : 'Dark Ink'}`,
    mode: derived.mode,
    bg: toHexColor(t['--plx-bg']),
    surface: toHexColor(t['--plx-surface']),
    gridDot: toHexColor(t['--plx-grid-dot']),
    cardBg: toHexColor(t['--plx-card']),
    cardHeader: toHexColor(t['--plx-card-header']),
    shapeBg: toHexColor(t['--m-shape-bg']),
    shapeOutline: toHexColor(t['--m-shape-outline']),
    lineColor: toHexColor(t['--m-line-color']),
    linePulse: toHexColor(t['--m-line-pulse']),
    spineLine: toHexColor(t['--m-spine-line']),
    primary: toHexColor(t['--prism-primary']),
    secondary: toHexColor(t['--prism-secondary']),
    tertiary: toHexColor(t['--prism-tertiary']),
    success: toHexColor(t['--prism-success']),
    warning: toHexColor(t['--prism-warning']),
    danger: toHexColor(t['--prism-danger']),
    text: toHexColor(t['--plx-text']),
    textMuted: toHexColor(t['--plx-text-muted']),
    sanzo: derived.sanzo,
  };
}

export function flipDraftPolarity(
  draft: BuilderDraft,
  targetPolarity: SanzoPolarity
): BuilderDraft {
  if (draft.sanzo) {
    return applySanzoSeedToDraft(
      draft,
      draft.sanzo.combinationId,
      targetPolarity,
      draft.sanzo.rotationOffset
    );
  }

  // Pull non-Sanzo custom drafts cleanly to Dark Ink or Washi Paper while
  // keeping existing pigment undertones and protecting semantic danger/success/warning
  const undertone = draft.primary;
  let bg: string;
  let surface: string;
  let cardBg: string;
  let cardHeader: string;
  let shapeBg: string;
  let shapeOutline: string;
  let text: string;
  let textMuted: string;
  let spineLine: string;

  if (targetPolarity === 'dark-ink') {
    bg = mixHex('#0d0e12', undertone, 0.11);
    if (relativeLuminance(bg) > 0.025) bg = '#0d0e12';
    surface = mixHex('#15171d', undertone, 0.12);
    cardBg = mixHex('#191c24', undertone, 0.14);
    cardHeader = mixHex('#232732', undertone, 0.15);
    shapeBg = mixHex('#171a22', undertone, 0.13);
    shapeOutline = ensureMinContrast(mixHex('#3a404f', undertone, 0.2), bg, shapeBg, 1.9, 'dark-ink');
    text = ensureMinContrast('#f6f4ee', bg, shapeBg, 11.0, 'dark-ink');
    textMuted = ensureMinContrast('#9ca3af', bg, shapeBg, 4.8, 'dark-ink');
    spineLine = ensureMinContrast('#94a3b8', bg, shapeBg, 3.2, 'dark-ink');
  } else {
    bg = mixHex('#f3ede0', undertone, 0.09);
    if (relativeLuminance(bg) < 0.78) bg = '#f5efe4';
    surface = mixHex('#fbf8f1', undertone, 0.05);
    cardBg = mixHex('#fcf9f2', undertone, 0.04);
    cardHeader = mixHex('#ebe4d5', undertone, 0.1);
    shapeBg = mixHex('#fcfaf4', undertone, 0.04);
    shapeOutline = ensureMinContrast(
      mixHex('#b6afa0', undertone, 0.22),
      bg,
      shapeBg,
      1.8,
      'washi-paper'
    );
    text = ensureMinContrast('#18191e', bg, shapeBg, 10.5, 'washi-paper');
    textMuted = ensureMinContrast('#52525b', bg, shapeBg, 4.8, 'washi-paper');
    spineLine = ensureMinContrast('#475569', bg, shapeBg, 3.4, 'washi-paper');
  }

  const primary = ensureMinContrast(draft.primary, bg, shapeBg, 4.3, targetPolarity);
  const secondary = ensureMinContrast(draft.secondary, bg, shapeBg, 4.2, targetPolarity);
  const tertiary = ensureMinContrast(draft.tertiary, bg, shapeBg, 4.0, targetPolarity);
  const lineColor = ensureMinContrast(mixHex(spineLine, secondary, 0.3), bg, shapeBg, 3.0, targetPolarity);
  const semantic = deriveSemanticProtections(bg, shapeBg, targetPolarity);

  return {
    ...draft,
    mode: targetPolarity === 'washi-paper' ? 'light' : 'dark',
    bg,
    surface,
    cardBg,
    cardHeader,
    shapeBg,
    shapeOutline,
    text,
    textMuted,
    spineLine,
    gridDot: mixHex('#7c8596', undertone, 0.2),
    primary,
    secondary,
    tertiary,
    lineColor,
    linePulse: primary,
    danger: semantic.danger,
    success: semantic.success,
    warning: semantic.warning,
  };
}

export function rotateDraftSanzoRoles(draft: BuilderDraft): BuilderDraft {
  if (!draft.sanzo) return draft;
  return applySanzoSeedToDraft(
    draft,
    draft.sanzo.combinationId,
    draft.sanzo.polarity,
    draft.sanzo.rotationOffset + 1
  );
}

export function parseThemeImportToDraft(
  rawText: string,
  basePreset: ThemePreset
): { draft: BuilderDraft; message: string } {
  const raw = rawText.trim();
  if (!raw) {
    throw new Error('Paste JSON or Omarchy/Apogee TOML first.');
  }

  if (raw.startsWith('{')) {
    const obj = JSON.parse(raw) as Record<string, unknown>;

    // 1. Canonical Cross-App Suite Theme JSON (meridian.suite-theme.v1)
    if (obj.schema === 'meridian.suite-theme.v1' && obj.palette && typeof obj.palette === 'object') {
      const suite = obj as unknown as SuiteThemeJson;
      const adaptedTokens = adaptSuiteThemeToMeridian(suite);
      const presetFromSuite: ThemePreset = {
        id: '',
        name: suite.name || 'Imported Suite Theme',
        description: suite.description || 'Portable cross-app suite theme.',
        category: suite.sanzo ? 'Sanzo Wada' : 'Custom',
        mode: suite.mode === 'light' ? 'light' : 'dark',
        sanzo: suite.sanzo,
        tokens: adaptedTokens,
      };
      return {
        draft: presetToDraft(presetFromSuite, false),
        message: 'Imported portable Suite Theme JSON into Custom Builder — review or save.',
      };
    }

    const rawTokens = (obj.tokens ?? obj) as Record<string, string>;
    const base = presetToDraft(basePreset, true);

    // Detect Loom token object (`bgCanvas` / `ink`)
    if (typeof rawTokens.bgCanvas === 'string') {
      const bg = toHexColor(rawTokens.bgCanvas, base.bg);
      const mode: 'dark' | 'light' = isLightHex(bg) ? 'light' : 'dark';
      return {
        draft: {
          ...base,
          id: '',
          name: typeof obj.name === 'string' ? `${obj.name} (Loom)` : 'Loom Suite Theme',
          mode,
          bg,
          surface: toHexColor(rawTokens.bgSurface || bg, bg),
          cardBg: toHexColor(rawTokens.bgElev || rawTokens.bgSurface || bg, bg),
          cardHeader: toHexColor(rawTokens.bgHover || rawTokens.bgElev || bg, bg),
          shapeBg: toHexColor(rawTokens.bgSurface || bg, bg),
          shapeOutline: toHexColor(rawTokens.border || base.shapeOutline, base.shapeOutline),
          lineColor: toHexColor(rawTokens.wireDim || rawTokens.border || base.lineColor, base.lineColor),
          linePulse: toHexColor(rawTokens.accent || base.linePulse, base.linePulse),
          text: toHexColor(rawTokens.ink || base.text, base.text),
          textMuted: toHexColor(rawTokens.inkSecondary || base.textMuted, base.textMuted),
          primary: toHexColor(rawTokens.accent || base.primary, base.primary),
          secondary: toHexColor(rawTokens.accentSecondary || base.secondary, base.secondary),
          success: toHexColor(rawTokens.online || base.success, base.success),
          warning: toHexColor(rawTokens.processing || base.warning, base.warning),
          danger: toHexColor(rawTokens.danger || base.danger, base.danger),
          sanzo: undefined,
        },
        message: 'Imported Loom theme into Custom Builder — review or save.',
      };
    }

    // Detect Meridian / Parallax / Apogee JSON
    const bgHex = toHexColor(rawTokens['--plx-bg'] || rawTokens.bg || base.bg, base.bg);
    const derivedMode: 'dark' | 'light' =
      obj.mode === 'light' || isLightHex(bgHex) ? 'light' : 'dark';
    return {
      draft: {
        ...base,
        id: '',
        name: typeof obj.name === 'string' ? obj.name : 'Imported Theme',
        mode: derivedMode,
        bg: bgHex,
        surface: toHexColor(
          rawTokens['--plx-surface'] || rawTokens.sidebar || rawTokens.bg || base.surface,
          base.surface
        ),
        cardBg: toHexColor(rawTokens['--plx-card'] || rawTokens.card || base.cardBg, base.cardBg),
        cardHeader: toHexColor(
          rawTokens['--plx-card-header'] || rawTokens.cardHeader || base.cardHeader,
          base.cardHeader
        ),
        shapeBg: toHexColor(rawTokens['--m-shape-bg'] || rawTokens.coreFill || rawTokens.bg || base.shapeBg, base.shapeBg),
        shapeOutline: toHexColor(
          rawTokens['--m-shape-outline'] ||
            rawTokens['--plx-border'] ||
            rawTokens.border ||
            base.shapeOutline,
          base.shapeOutline
        ),
        lineColor: toHexColor(
          rawTokens['--m-line-color'] || rawTokens.outer || base.lineColor,
          base.lineColor
        ),
        linePulse: toHexColor(
          rawTokens['--m-line-pulse'] ||
            rawTokens['--prism-primary'] ||
            rawTokens.core ||
            rawTokens.accent ||
            base.linePulse,
          base.linePulse
        ),
        primary: toHexColor(
          rawTokens['--prism-primary'] || rawTokens.core || rawTokens.accent || base.primary,
          base.primary
        ),
        secondary: toHexColor(
          rawTokens['--prism-secondary'] || rawTokens.inner || base.secondary,
          base.secondary
        ),
        tertiary: toHexColor(
          rawTokens['--prism-tertiary'] || rawTokens.middle || base.tertiary,
          base.tertiary
        ),
        text: toHexColor(rawTokens['--plx-text'] || base.text, base.text),
        textMuted: toHexColor(rawTokens['--plx-text-muted'] || base.textMuted, base.textMuted),
        success: toHexColor(rawTokens['--prism-success'] || base.success, base.success),
        warning: toHexColor(rawTokens['--prism-warning'] || base.warning, base.warning),
        danger: toHexColor(rawTokens['--prism-danger'] || base.danger, base.danger),
        sanzo:
          obj.sanzo && typeof obj.sanzo === 'object'
            ? (obj.sanzo as SanzoSeedMetadata)
            : undefined,
      },
      message: 'Imported into Custom Builder — review or save.',
    };
  }

  const hexMatches = raw.match(/#[0-9a-fA-F]{6}/g) ?? [];
  const bgMatch = raw.match(/background\s*=\s*["'](#[0-9a-fA-F]{6})["']/i);
  const fgMatch = raw.match(/foreground\s*=\s*["'](#[0-9a-fA-F]{6})["']/i);
  const accentMatch =
    raw.match(/accent\s*=\s*["'](#[0-9a-fA-F]{6})["']/i) ||
    raw.match(/blue\s*=\s*["'](#[0-9a-fA-F]{6})["']/i) ||
    raw.match(/cyan\s*=\s*["'](#[0-9a-fA-F]{6})["']/i);

  if (hexMatches.length < 2) {
    throw new Error('Could not find hex colours in pasted TOML.');
  }

  const base = presetToDraft(basePreset, true);
  const bg = bgMatch?.[1] || hexMatches[0] || base.bg;
  const fg = fgMatch?.[1] || '#f8fafc';
  const primary = accentMatch?.[1] || hexMatches[2] || hexMatches[1];
  const secondary = hexMatches[3] || hexMatches[1];

  return {
    draft: {
      ...base,
      id: '',
      name: 'Omarchy TOML Theme',
      bg,
      surface: bg,
      cardBg: bg,
      shapeBg: bg,
      text: fg,
      primary,
      linePulse: primary,
      secondary,
      sanzo: undefined,
    },
    message: 'Parsed TOML into Custom Builder — review or save.',
  };
}
