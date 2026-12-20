/**
 * Sanzo Wada Colour Engine & Cross-App Suite Standard
 *
 * Uses the MIT-licensed dataset from Matt DesLauriers'
 * `dictionary-of-colour-combinations` (348 curated 2-, 3-, and 4-colour
 * combinations from Sanzo Wada's "A Dictionary of Colour Combinations").
 *
 * Provides:
 * - Indexed access to all 348 combinations + 6 pigment families
 * - Dark Ink <-> Washi Paper contrast-safe canvas surface synthesis
 * - Semantic colour protection (danger/friction, success, warning)
 * - Lightweight canonical Suite Theme JSON schema & adapters for
 *   Meridian, Parallax, Loom, and Apogee
 */

import rawColors from 'dictionary-of-colour-combinations/colors.json';
import type { ThemePreset, ThemeTokens } from './themes';

export type SanzoPolarity = 'dark-ink' | 'washi-paper';

export type SanzoColourFamily =
  | 'crimson'
  | 'ochre'
  | 'botanical'
  | 'indigo'
  | 'plum'
  | 'sumi';

export interface SanzoSwatch {
  name: string;
  hex: string;
  rgb: [number, number, number];
  lab: [number, number, number];
  chapter: number;
  family: SanzoColourFamily;
}

export interface SanzoCombination {
  id: number;
  swatchCount: 2 | 3 | 4;
  title: string;
  swatches: SanzoSwatch[];
  families: SanzoColourFamily[];
}

export interface SanzoSeedMetadata {
  combinationId: number;
  polarity: SanzoPolarity;
  rotationOffset: number;
  swatchNames: string[];
  swatchHexes: string[];
}

export interface CanonicalSuitePalette {
  bg: string;
  surface: string;
  card: string;
  cardHeader: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  secondary: string;
  tertiary: string;
  quaternary: string;
  success: string;
  warning: string;
  danger: string;
  lineColor: string;
  linePulse: string;
  spineLine: string;
  gridDot: string;
}

export interface SuiteThemeJson {
  schema: 'meridian.suite-theme.v1';
  id: string;
  name: string;
  description: string;
  mode: 'dark' | 'light';
  sanzo?: SanzoSeedMetadata;
  palette: CanonicalSuitePalette;
}

export type SuiteAdapterTarget = 'suite' | 'meridian' | 'parallax' | 'loom' | 'apogee';

interface RawSanzoColorEntry {
  name: string;
  combinations: number[];
  swatch: number;
  lab: number[];
  rgb: number[];
  hex: string;
}

const CHAPTER_TO_FAMILY: Record<number, SanzoColourFamily> = {
  0: 'crimson',
  1: 'ochre',
  2: 'botanical',
  3: 'indigo',
  4: 'plum',
  5: 'sumi',
};

export const SANZO_FAMILY_LABELS: { id: SanzoColourFamily | 'all'; label: string }[] = [
  { id: 'all', label: 'All Families' },
  { id: 'crimson', label: 'Crimson & Earth' },
  { id: 'ochre', label: 'Ochre & Gold' },
  { id: 'botanical', label: 'Botanical' },
  { id: 'indigo', label: 'Indigo & Teal' },
  { id: 'plum', label: 'Plum & Violet' },
  { id: 'sumi', label: 'Sumi & Paper' },
];

// ---------------------------------------------------------------------------
// Colour Science & Contrast Helpers
// ---------------------------------------------------------------------------

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(hex: string, fallback = '#0b0f19'): string {
  const c = (hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toLowerCase();
  }
  const rgba = c.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgba) {
    const h = (v: string) => clampByte(Number(v)).toString(16).padStart(2, '0');
    return `#${h(rgba[1])}${h(rgba[2])}${h(rgba[3])}`;
  }
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbTupleToHex([r, g, b]: [number, number, number]): string {
  const h = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const [r1, g1, b1] = hexToRgbTuple(hexA);
  const [r2, g2, b2] = hexToRgbTuple(hexB);
  return rgbTupleToHex([
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w,
  ]);
}

export function rgbaFromHex(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function srgbToLinear(c255: number): number {
  const c = c255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Adjusts `pigmentHex` along lightness (pulling toward ivory on dark grounds or
 * toward deep ink on paper grounds) until it satisfies `minRatio` against both
 * `surfaceA` and `surfaceB`. Preserves original hex when already compliant.
 */
export function ensureMinContrast(
  pigmentHex: string,
  surfaceA: string,
  surfaceB: string,
  minRatio: number,
  polarity: SanzoPolarity
): string {
  const clean = normalizeHex(pigmentHex);
  const worstContrast = (candidate: string) =>
    Math.min(wcagContrastRatio(candidate, surfaceA), wcagContrastRatio(candidate, surfaceB));

  if (worstContrast(clean) >= minRatio) {
    return clean;
  }

  const targetAnchor = polarity === 'dark-ink' ? '#f6f4ee' : '#14151a';
  let best = clean;
  for (let step = 1; step <= 24; step++) {
    const candidate = mixHex(clean, targetAnchor, step / 24);
    best = candidate;
    if (worstContrast(candidate) >= minRatio) {
      return candidate;
    }
  }
  return best;
}

function classifyFamily(chapter: number, lab: number[]): SanzoColourFamily {
  const [, a = 0, b = 0] = lab;
  const chroma = Math.hypot(a, b);
  if (chroma < 8) return 'sumi';
  return CHAPTER_TO_FAMILY[chapter] ?? 'sumi';
}

// ---------------------------------------------------------------------------
// Dataset Index (348 Combinations)
// ---------------------------------------------------------------------------

function buildSanzoCombinations(): SanzoCombination[] {
  const entries = rawColors as RawSanzoColorEntry[];
  const byId = new Map<number, SanzoSwatch[]>();

  for (const entry of entries) {
    const family = classifyFamily(entry.swatch, entry.lab);
    const rgb: [number, number, number] = [
      entry.rgb[0] ?? 0,
      entry.rgb[1] ?? 0,
      entry.rgb[2] ?? 0,
    ];
    const lab: [number, number, number] = [
      entry.lab[0] ?? 0,
      entry.lab[1] ?? 0,
      entry.lab[2] ?? 0,
    ];
    const swatch: SanzoSwatch = {
      name: entry.name,
      hex: normalizeHex(entry.hex),
      rgb,
      lab,
      chapter: entry.swatch,
      family,
    };
    for (const comboId of entry.combinations) {
      const list = byId.get(comboId);
      if (list) list.push(swatch);
      else byId.set(comboId, [swatch]);
    }
  }

  return Array.from(byId.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([id, swatches]) => {
      const families = Array.from(new Set(swatches.map((s) => s.family)));
      const swatchCount = (Math.min(4, Math.max(2, swatches.length)) as 2 | 3 | 4);
      const title = swatches.map((s) => s.name).join(' · ');
      return {
        id,
        swatchCount,
        title,
        swatches,
        families,
      };
    });
}

export const SANZO_WADA_COMBINATIONS: readonly SanzoCombination[] = buildSanzoCombinations();

export function getSanzoCombinationById(id: number): SanzoCombination | undefined {
  return SANZO_WADA_COMBINATIONS.find((combo) => combo.id === id);
}

// ---------------------------------------------------------------------------
// Dark Ink <-> Washi Paper Polarity Engine & Semantic Protection
// ---------------------------------------------------------------------------

export interface DerivedSanzoThemeData {
  mode: 'dark' | 'light';
  palette: CanonicalSuitePalette;
  tokens: ThemeTokens;
  sanzo: SanzoSeedMetadata;
}

export function deriveSemanticProtections(
  bg: string,
  shapeBg: string,
  polarity: SanzoPolarity
): { danger: string; success: string; warning: string } {
  if (polarity === 'dark-ink') {
    return {
      danger: ensureMinContrast('#f43f5e', bg, shapeBg, 4.7, 'dark-ink'),
      success: ensureMinContrast('#34d399', bg, shapeBg, 4.7, 'dark-ink'),
      warning: ensureMinContrast('#fbbf24', bg, shapeBg, 4.7, 'dark-ink'),
    };
  }
  return {
    danger: ensureMinContrast('#dc2626', bg, shapeBg, 4.8, 'washi-paper'),
    success: ensureMinContrast('#047857', bg, shapeBg, 4.8, 'washi-paper'),
    warning: ensureMinContrast('#b45309', bg, shapeBg, 4.6, 'washi-paper'),
  };
}

export function deriveThemeFromSanzoCombination(
  combo: SanzoCombination,
  polarity: SanzoPolarity = 'dark-ink',
  rotationOffset = 0
): DerivedSanzoThemeData {
  const len = combo.swatches.length;
  const shift = ((rotationOffset % len) + len) % len;
  const rotated = combo.swatches.map((_, idx) => combo.swatches[(idx + shift) % len]);

  const anchor = rotated[0].hex;
  const rawPrimary = rotated[1 % len].hex;
  const rawSecondary = len >= 3 ? rotated[2].hex : mixHex(rotated[1].hex, rotated[0].hex, 0.35);
  const rawTertiary =
    len >= 4 ? rotated[3].hex : mixHex(rawPrimary, rawSecondary, 0.45);

  let bg: string;
  let surface: string;
  let cardHex: string;
  let cardHeaderHex: string;
  let shapeBg: string;
  let shapeOutline: string;
  let text: string;
  let textMuted: string;
  let spineBase: string;
  let gridDotBase: string;

  if (polarity === 'dark-ink') {
    // Deep sumi ink pulled to safe low luminance while preserving subtle pigment undertone
    bg = mixHex('#0d0e12', anchor, 0.13);
    if (relativeLuminance(bg) > 0.025) {
      bg = mixHex('#0b0c10', anchor, 0.08);
    }
    surface = mixHex('#15171d', anchor, 0.14);
    cardHex = mixHex('#191c24', anchor, 0.16);
    cardHeaderHex = mixHex('#232732', anchor, 0.17);
    shapeBg = mixHex('#171a22', anchor, 0.15);
    shapeOutline = ensureMinContrast(mixHex('#3a404f', anchor, 0.25), bg, shapeBg, 1.9, 'dark-ink');
    text = ensureMinContrast(mixHex('#f6f4ee', anchor, 0.05), bg, shapeBg, 11.0, 'dark-ink');
    textMuted = ensureMinContrast(mixHex('#9ca3af', anchor, 0.12), bg, shapeBg, 4.8, 'dark-ink');
    spineBase = ensureMinContrast(mixHex('#94a3b8', anchor, 0.22), bg, shapeBg, 3.2, 'dark-ink');
    gridDotBase = mixHex('#7c8596', anchor, 0.22);
  } else {
    // Warm unbleached Washi paper retaining mineral pigment undertone
    bg = mixHex('#f3ede0', anchor, 0.10);
    if (relativeLuminance(bg) < 0.78) {
      bg = mixHex('#f6f1e6', anchor, 0.07);
    }
    surface = mixHex('#fbf8f1', anchor, 0.06);
    cardHex = mixHex('#fcf9f2', anchor, 0.05);
    cardHeaderHex = mixHex('#ebe4d5', anchor, 0.11);
    shapeBg = mixHex('#fcfaf4', anchor, 0.04);
    shapeOutline = ensureMinContrast(
      mixHex('#b6afa0', anchor, 0.25),
      bg,
      shapeBg,
      1.8,
      'washi-paper'
    );
    text = ensureMinContrast(mixHex('#18191e', anchor, 0.08), bg, shapeBg, 10.5, 'washi-paper');
    textMuted = ensureMinContrast(
      mixHex('#52525b', anchor, 0.16),
      bg,
      shapeBg,
      4.8,
      'washi-paper'
    );
    spineBase = ensureMinContrast(
      mixHex('#475569', anchor, 0.22),
      bg,
      shapeBg,
      3.4,
      'washi-paper'
    );
    gridDotBase = mixHex('#6b7280', anchor, 0.25);
  }

  const primary = ensureMinContrast(rawPrimary, bg, shapeBg, 4.3, polarity);
  const secondary = ensureMinContrast(rawSecondary, bg, shapeBg, 4.2, polarity);
  const tertiary = ensureMinContrast(rawTertiary, bg, shapeBg, 4.0, polarity);
  const lineColor = ensureMinContrast(
    mixHex(spineBase, secondary, 0.32),
    bg,
    shapeBg,
    3.0,
    polarity
  );
  const linePulse = primary;
  const semantic = deriveSemanticProtections(bg, shapeBg, polarity);

  const palette: CanonicalSuitePalette = {
    bg,
    surface,
    card: rgbaFromHex(cardHex, polarity === 'dark-ink' ? 0.82 : 0.92),
    cardHeader: rgbaFromHex(cardHeaderHex, polarity === 'dark-ink' ? 0.86 : 0.92),
    border: rgbaFromHex(shapeOutline, polarity === 'dark-ink' ? 0.78 : 0.92),
    text,
    textMuted,
    primary,
    secondary,
    tertiary,
    quaternary: semantic.danger,
    success: semantic.success,
    warning: semantic.warning,
    danger: semantic.danger,
    lineColor,
    linePulse,
    spineLine: rgbaFromHex(spineBase, polarity === 'dark-ink' ? 0.62 : 0.56),
    gridDot: rgbaFromHex(gridDotBase, polarity === 'dark-ink' ? 0.16 : 0.18),
  };

  const mode = polarity === 'washi-paper' ? 'light' : 'dark';
  const tokens: ThemeTokens = {
    '--plx-bg': palette.bg,
    '--plx-surface': palette.surface,
    '--plx-card': palette.card,
    '--plx-card-header': palette.cardHeader,
    '--plx-border': palette.border,
    '--plx-border-hover': shapeOutline,
    '--plx-border-focus': palette.primary,
    '--plx-text': palette.text,
    '--plx-text-muted': palette.textMuted,
    '--plx-accent': palette.primary,
    '--plx-accent-glow': rgbaFromHex(palette.primary, polarity === 'dark-ink' ? 0.32 : 0.22),
    '--prism-primary': palette.primary,
    '--prism-secondary': palette.secondary,
    '--prism-tertiary': palette.tertiary,
    '--prism-quaternary': palette.quaternary,
    '--prism-success': palette.success,
    '--prism-warning': palette.warning,
    '--prism-danger': palette.danger,
    '--plx-grid-dot': palette.gridDot,
    '--plx-guide-line': palette.primary,
    '--m-spine-line': palette.spineLine,
    '--m-shape-bg': shapeBg,
    '--m-shape-outline': shapeOutline,
    '--m-line-color': palette.lineColor,
    '--m-line-pulse': palette.linePulse,
    '--m-pulse-duration': '1.4s',
  };

  return {
    mode,
    palette,
    tokens,
    sanzo: {
      combinationId: combo.id,
      polarity,
      rotationOffset: shift,
      swatchNames: rotated.map((s) => s.name),
      swatchHexes: rotated.map((s) => s.hex),
    },
  };
}

// ---------------------------------------------------------------------------
// Curated Gallery Presets (7 contrast-verified Dark Ink & Washi Paper sets)
// ---------------------------------------------------------------------------

interface CuratedSanzoSpec {
  id: string;
  comboId: number;
  polarity: SanzoPolarity;
  rotationOffset: number;
  name: string;
  description: string;
}

const CURATED_SANZO_SPECS: CuratedSanzoSpec[] = [
  {
    id: 'sanzo-no-1-ink',
    comboId: 1,
    polarity: 'dark-ink',
    rotationOffset: 1,
    name: 'Sanzo No. 1 · Cerulean & Vermilion',
    description:
      'Sanzo Wada Combination 1: deep cerulean-ink ground paired with vivid English Red and cool cyan optics.',
  },
  {
    id: 'sanzo-no-42-ink',
    comboId: 42,
    polarity: 'dark-ink',
    rotationOffset: 1,
    name: 'Sanzo No. 42 · Violet & Yellow Ocher',
    description:
      'Sanzo Wada Combination 42: plum-indigo sumi ink illuminated by luminous Yellow Ocher highlights.',
  },
  {
    id: 'sanzo-no-189-ink',
    comboId: 189,
    polarity: 'dark-ink',
    rotationOffset: 1,
    name: 'Sanzo No. 189 · Slate Olive & Venice',
    description:
      'Sanzo Wada Combination 189: deep slate olive ink with crisp Venice Green and Lemon Yellow flow pulses.',
  },
  {
    id: 'sanzo-no-281-ink',
    comboId: 281,
    polarity: 'dark-ink',
    rotationOffset: 3,
    name: 'Sanzo No. 281 · Antwarp & Benzol Teal',
    description:
      'Sanzo Wada Combination 281: midnight Antwarp Blue ground balanced by Benzol Green and Pale Lemon accents.',
  },
  {
    id: 'sanzo-no-152-washi',
    comboId: 152,
    polarity: 'washi-paper',
    rotationOffset: 2,
    name: 'Sanzo No. 152 · Glaucous Washi',
    description:
      'Sanzo Wada Combination 152: warm glaucous-tinted Washi paper set with Etruscan Red and deep russet inks.',
  },
  {
    id: 'sanzo-no-214-washi',
    comboId: 214,
    polarity: 'washi-paper',
    rotationOffset: 0,
    name: 'Sanzo No. 214 · Ivory Buff & Violet',
    description:
      'Sanzo Wada Combination 214: archival Ivory Buff paper grounded in Violet and Sudan Brown linework.',
  },
  {
    id: 'sanzo-no-344-washi',
    comboId: 344,
    polarity: 'washi-paper',
    rotationOffset: 0,
    name: 'Sanzo No. 344 · Lyons Blue Washi',
    description:
      'Sanzo Wada Combination 344: cinnamon-washed Washi paper with Deep Lyons Blue and Aconite Violet ink.',
  },
];

export function buildCuratedSanzoGalleryThemes(): ThemePreset[] {
  const presets: ThemePreset[] = [];
  for (const spec of CURATED_SANZO_SPECS) {
    const combo = getSanzoCombinationById(spec.comboId);
    if (!combo) continue;
    const derived = deriveThemeFromSanzoCombination(combo, spec.polarity, spec.rotationOffset);
    presets.push({
      id: spec.id,
      name: spec.name,
      description: spec.description,
      category: 'Sanzo Wada',
      mode: derived.mode,
      sanzo: derived.sanzo,
      tokens: derived.tokens,
    });
  }
  return presets;
}

// ---------------------------------------------------------------------------
// Cross-App Suite JSON & Per-App Token Adapters
// ---------------------------------------------------------------------------

export function presetToSuiteThemeJson(preset: ThemePreset): SuiteThemeJson {
  const t = preset.tokens;
  return {
    schema: 'meridian.suite-theme.v1',
    id: preset.id,
    name: preset.name,
    description: preset.description,
    mode: preset.mode,
    ...(preset.sanzo ? { sanzo: preset.sanzo } : {}),
    palette: {
      bg: normalizeHex(t['--plx-bg']),
      surface: normalizeHex(t['--plx-surface']),
      card: t['--plx-card'],
      cardHeader: t['--plx-card-header'],
      border: t['--plx-border'],
      text: normalizeHex(t['--plx-text']),
      textMuted: normalizeHex(t['--plx-text-muted']),
      primary: normalizeHex(t['--prism-primary']),
      secondary: normalizeHex(t['--prism-secondary']),
      tertiary: normalizeHex(t['--prism-tertiary']),
      quaternary: normalizeHex(t['--prism-quaternary']),
      success: normalizeHex(t['--prism-success']),
      warning: normalizeHex(t['--prism-warning']),
      danger: normalizeHex(t['--prism-danger']),
      lineColor: normalizeHex(t['--m-line-color']),
      linePulse: normalizeHex(t['--m-line-pulse']),
      spineLine: t['--m-spine-line'],
      gridDot: t['--plx-grid-dot'],
    },
  };
}

export function adaptSuiteThemeToMeridian(suite: SuiteThemeJson): ThemeTokens {
  const p = suite.palette;
  const shapeBg = normalizeHex(p.card, p.surface);
  const shapeOutline = normalizeHex(p.border, p.lineColor);
  return {
    '--plx-bg': p.bg,
    '--plx-surface': p.surface,
    '--plx-card': p.card,
    '--plx-card-header': p.cardHeader,
    '--plx-border': p.border,
    '--plx-border-hover': shapeOutline,
    '--plx-border-focus': p.primary,
    '--plx-text': p.text,
    '--plx-text-muted': p.textMuted,
    '--plx-accent': p.primary,
    '--plx-accent-glow': rgbaFromHex(p.primary, suite.mode === 'light' ? 0.22 : 0.35),
    '--prism-primary': p.primary,
    '--prism-secondary': p.secondary,
    '--prism-tertiary': p.tertiary,
    '--prism-quaternary': p.quaternary,
    '--prism-success': p.success,
    '--prism-warning': p.warning,
    '--prism-danger': p.danger,
    '--plx-grid-dot': p.gridDot,
    '--plx-guide-line': p.primary,
    '--m-spine-line': p.spineLine,
    '--m-shape-bg': shapeBg,
    '--m-shape-outline': shapeOutline,
    '--m-line-color': p.lineColor,
    '--m-line-pulse': p.linePulse,
    '--m-pulse-duration': '1.4s',
  };
}

export function adaptSuiteThemeToParallax(suite: SuiteThemeJson) {
  const p = suite.palette;
  const outlineHex = normalizeHex(p.border, p.lineColor);
  return {
    id: suite.id,
    name: suite.name,
    description: suite.description,
    category: 'Custom' as const,
    tokens: {
      '--plx-bg': p.bg,
      '--plx-surface': p.surface,
      '--plx-card': p.card,
      '--plx-card-header': p.cardHeader,
      '--plx-border': p.border,
      '--plx-border-hover': rgbaFromHex(outlineHex, 0.9),
      '--plx-border-focus': p.primary,
      '--plx-text': p.text,
      '--plx-text-muted': p.textMuted,
      '--plx-accent': p.primary,
      '--plx-accent-glow': rgbaFromHex(p.primary, suite.mode === 'light' ? 0.22 : 0.35),
      '--prism-primary': p.primary,
      '--prism-secondary': p.secondary,
      '--prism-tertiary': p.tertiary,
      '--prism-quaternary': p.quaternary,
      '--prism-success': p.success,
      '--prism-warning': p.warning,
      '--prism-danger': p.danger,
      '--plx-grid-dot': p.gridDot,
      '--plx-guide-line': p.primary,
    },
  };
}

export function adaptSuiteThemeToLoom(suite: SuiteThemeJson) {
  const p = suite.palette;
  const borderHex = normalizeHex(p.border, p.lineColor);
  return {
    id: suite.id,
    name: suite.name,
    category: suite.sanzo ? 'Sanzo Wada' : 'Custom',
    description: suite.description,
    tokens: {
      bgCanvas: p.bg,
      bgSurface: p.surface,
      bgElev: normalizeHex(p.cardHeader, p.surface),
      bgHover: mixHex(p.surface, p.primary, 0.12),
      border: borderHex,
      borderDim: mixHex(p.bg, borderHex, 0.45),
      wireDim: p.lineColor,
      ink: p.text,
      inkSecondary: p.textMuted,
      inkMuted: mixHex(p.textMuted, p.bg, 0.28),
      accent: p.primary,
      accentSecondary: p.secondary,
      online: p.success,
      processing: p.warning,
      danger: p.danger,
    },
  };
}

export function adaptSuiteThemeToApogee(suite: SuiteThemeJson) {
  const p = suite.palette;
  const borderHex = normalizeHex(p.border, p.lineColor);
  return {
    id: suite.id,
    name: suite.name,
    category: suite.sanzo ? 'Sanzo Wada' : 'Cosmic Studio',
    inner: p.secondary,
    middle: p.tertiary,
    outer: p.lineColor,
    core: p.primary,
    coreGlow: rgbaFromHex(p.primary, 0.42),
    coreFill: p.surface,
    bg: p.bg,
    sidebar: rgbaFromHex(p.surface, 0.96),
    card: p.card,
    cardHeader: p.cardHeader,
    cardHeaderHover: mixHex(p.surface, p.primary, 0.14),
    border: p.border,
    borderHover: rgbaFromHex(borderHex, 0.92),
    accent: p.primary,
    taskStroke: p.primary,
    desc: suite.description,
  };
}

export function formatSuiteAdapterPayload(
  preset: ThemePreset,
  target: SuiteAdapterTarget
): string {
  const suite = presetToSuiteThemeJson(preset);
  switch (target) {
    case 'suite':
      return JSON.stringify(suite, null, 2);
    case 'meridian':
      return JSON.stringify(preset, null, 2);
    case 'parallax':
      return JSON.stringify(adaptSuiteThemeToParallax(suite), null, 2);
    case 'loom':
      return JSON.stringify(adaptSuiteThemeToLoom(suite), null, 2);
    case 'apogee':
      return JSON.stringify(adaptSuiteThemeToApogee(suite), null, 2);
  }
}
