import { describe, expect, it } from 'vitest';
import {
  SANZO_WADA_COMBINATIONS,
  adaptSuiteThemeToApogee,
  adaptSuiteThemeToLoom,
  adaptSuiteThemeToParallax,
  deriveThemeFromSanzoCombination,
  presetToSuiteThemeJson,
  relativeLuminance,
  wcagContrastRatio,
} from './sanzoWada';
import { MERIDIAN_THEMES } from './themes';
import {
  applySanzoSeedToDraft,
  flipDraftPolarity,
  parseThemeImportToDraft,
  presetToDraft,
  rotateDraftSanzoRoles,
} from '../components/theme-studio/themeDraft';

describe('Sanzo Wada Colour Engine', () => {
  it('indexes all 348 curated 2-, 3-, and 4-colour combinations', () => {
    expect(SANZO_WADA_COMBINATIONS).toHaveLength(348);
    expect(SANZO_WADA_COMBINATIONS[0].id).toBe(1);
    expect(SANZO_WADA_COMBINATIONS[347].id).toBe(348);

    const counts = { 2: 0, 3: 0, 4: 0 };
    for (const combo of SANZO_WADA_COMBINATIONS) {
      counts[combo.swatchCount] += 1;
      expect(combo.families.length).toBeGreaterThan(0);
    }
    expect(counts).toEqual({ 2: 120, 3: 120, 4: 108 });
  });

  it('maintains WCAG contrast & semantic danger/success/warning protection across all 348 combos in Dark Ink and Washi Paper', () => {
    for (const combo of SANZO_WADA_COMBINATIONS) {
      for (const polarity of ['dark-ink', 'washi-paper'] as const) {
        const derived = deriveThemeFromSanzoCombination(combo, polarity, 0);
        const bg = derived.tokens['--plx-bg'];
        const shapeBg = derived.tokens['--m-shape-bg'];

        if (polarity === 'dark-ink') {
          expect(derived.mode).toBe('dark');
          expect(relativeLuminance(bg)).toBeLessThanOrEqual(0.03);
        } else {
          expect(derived.mode).toBe('light');
          expect(relativeLuminance(bg)).toBeGreaterThanOrEqual(0.75);
        }

        // Primary text contrast >= 10:1
        expect(wcagContrastRatio(derived.tokens['--plx-text'], bg)).toBeGreaterThanOrEqual(10);
        expect(wcagContrastRatio(derived.tokens['--plx-text'], shapeBg)).toBeGreaterThanOrEqual(10);

        // Protected semantic colours >= 4.5:1 against both canvas and card fill
        expect(wcagContrastRatio(derived.tokens['--prism-danger'], bg)).toBeGreaterThanOrEqual(4.5);
        expect(wcagContrastRatio(derived.tokens['--prism-danger'], shapeBg)).toBeGreaterThanOrEqual(4.5);
        expect(wcagContrastRatio(derived.tokens['--prism-success'], bg)).toBeGreaterThanOrEqual(4.5);
        expect(wcagContrastRatio(derived.tokens['--prism-warning'], bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('includes 7 curated Dark Ink and Washi Paper Sanzo Wada gallery presets', () => {
    const sanzoPresets = MERIDIAN_THEMES.filter((t) => t.category === 'Sanzo Wada');
    expect(sanzoPresets).toHaveLength(7);
    expect(sanzoPresets.filter((t) => t.mode === 'dark')).toHaveLength(4);
    expect(sanzoPresets.filter((t) => t.mode === 'light')).toHaveLength(3);
  });

  it('supports swatch role rotation and Dark Ink <-> Washi Paper toggling on drafts', () => {
    const baseDraft = presetToDraft(MERIDIAN_THEMES[0], true);
    const seeded = applySanzoSeedToDraft(baseDraft, 281, 'dark-ink', 0);
    expect(seeded.mode).toBe('dark');
    expect(seeded.sanzo?.combinationId).toBe(281);

    const rotated = rotateDraftSanzoRoles(seeded);
    expect(rotated.sanzo?.rotationOffset).toBe(1);
    expect(rotated.sanzo?.swatchHexes).not.toEqual(seeded.sanzo?.swatchHexes);

    const washi = flipDraftPolarity(rotated, 'washi-paper');
    expect(washi.mode).toBe('light');
    expect(washi.sanzo?.polarity).toBe('washi-paper');
    expect(relativeLuminance(washi.bg)).toBeGreaterThan(0.75);
  });

  it('exports portable Suite Theme JSON and adapts cleanly for Parallax, Loom, and Apogee', () => {
    const sanzoPreset = MERIDIAN_THEMES.find((t) => t.id === 'sanzo-no-152-washi');
    expect(sanzoPreset).toBeDefined();
    const suite = presetToSuiteThemeJson(sanzoPreset!);

    expect(suite.schema).toBe('meridian.suite-theme.v1');
    expect(suite.sanzo?.combinationId).toBe(152);

    const parallax = adaptSuiteThemeToParallax(suite);
    expect(parallax.tokens['--plx-bg']).toBe(suite.palette.bg);
    expect(parallax.tokens['--prism-primary']).toBe(suite.palette.primary);

    const loom = adaptSuiteThemeToLoom(suite);
    expect(loom.tokens.bgCanvas).toBe(suite.palette.bg);
    expect(loom.tokens.ink).toBe(suite.palette.text);
    expect(loom.tokens.accent).toBe(suite.palette.primary);
    expect(loom.tokens.danger).toBe(suite.palette.danger);

    const apogee = adaptSuiteThemeToApogee(suite);
    expect(apogee.bg).toBe(suite.palette.bg);
    expect(apogee.core).toBe(suite.palette.primary);
    expect(apogee.inner).toBe(suite.palette.secondary);

    // Round-trip Suite JSON back into BuilderDraft
    const imported = parseThemeImportToDraft(JSON.stringify(suite), MERIDIAN_THEMES[0]);
    expect(imported.draft.mode).toBe('light');
    expect(imported.draft.sanzo?.combinationId).toBe(152);
    expect(imported.draft.bg).toBe(suite.palette.bg);

    // Cross-import Loom JSON directly into Meridian
    const importedFromLoom = parseThemeImportToDraft(JSON.stringify(loom), MERIDIAN_THEMES[0]);
    expect(importedFromLoom.draft.bg).toBe(loom.tokens.bgCanvas);
    expect(importedFromLoom.draft.primary).toBe(loom.tokens.accent);
  });
});
