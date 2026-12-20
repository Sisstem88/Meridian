// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeStudioModal } from './ThemeStudioModal';
import { MERIDIAN_THEMES } from '../store/themes';

afterEach(() => {
  cleanup();
});

describe('ThemeStudioModal Sanzo Wada UX', () => {
  const baseProps = {
    isOpen: true,
    activeThemeId: 'standard-cosmic',
    customThemes: [],
    onSelectTheme: vi.fn(),
    onSaveCustomTheme: vi.fn(),
    onDeleteCustomTheme: vi.fn(),
    onClose: vi.fn(),
  };

  it('filters curated Sanzo Wada presets in Gallery while preserving existing 3 top tabs', () => {
    render(<ThemeStudioModal {...baseProps} />);

    expect(screen.getByRole('button', { name: 'Gallery' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Custom Builder' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'TOML / JSON' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sanzo Wada' }));
    expect(screen.getByText('Sanzo No. 1 · Cerulean & Vermilion')).toBeTruthy();
    expect(screen.getByText('Sanzo No. 152 · Glaucous Washi')).toBeTruthy();
    expect(screen.queryByText('Standard Cosmic')).toBeNull();
  });

  it('keeps the Sanzo Wada seed browser collapsed at rest and expands with family, count, polarity, and rotation controls', () => {
    const onSaveCustomTheme = vi.fn();
    render(<ThemeStudioModal {...baseProps} onSaveCustomTheme={onSaveCustomTheme} />);

    fireEvent.click(screen.getByRole('button', { name: 'Custom Builder' }));

    // Collapsed by default: no 348 search input visible yet
    expect(screen.queryByPlaceholderText(/Search pigment/i)).toBeNull();

    // Expand seed bar
    const seedToggle = screen.getByRole('button', { name: /Seed from Palette/i });
    expect(seedToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(seedToggle);
    expect(seedToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByPlaceholderText(/Search pigment/i)).toBeTruthy();

    // Filter to 4-swatch combinations & search #281
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    fireEvent.change(screen.getByPlaceholderText(/Search pigment/i), {
      target: { value: '281' },
    });
    const comboBtn = screen.getByRole('button', { name: /No\. 281 · 4 swatches/i });
    fireEvent.click(comboBtn);

    // Rotate Swatch Roles appears once Sanzo seed is attached
    const rotateBtn = screen.getByRole('button', { name: /Rotate Swatch Roles/i });
    fireEvent.click(rotateBtn);

    // Toggle Washi Paper polarity & save custom theme
    fireEvent.click(screen.getByRole('button', { name: 'Washi Paper' }));
    fireEvent.click(screen.getByRole('button', { name: /Save & Apply Custom Theme/i }));

    expect(onSaveCustomTheme).toHaveBeenCalledTimes(1);
    const saved = onSaveCustomTheme.mock.calls[0][0];
    expect(saved.mode).toBe('light');
    expect(saved.sanzo?.combinationId).toBe(281);
    expect(saved.sanzo?.polarity).toBe('washi-paper');
    expect(saved.sanzo?.rotationOffset).toBe(1);
  });

  it('supports portable Suite Theme JSON import and adapter generation in TOML / JSON tab', () => {
    render(
      <ThemeStudioModal
        {...baseProps}
        activeThemeId={MERIDIAN_THEMES.find((t) => t.id === 'sanzo-no-42-ink')?.id || 'standard-cosmic'}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'TOML / JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'Loom' }));
    fireEvent.click(screen.getByRole('button', { name: /Copy Suite JSON/i }));

    const textarea = screen.getByPlaceholderText(/Paste JSON/i) as HTMLTextAreaElement;
    expect(textarea.value).toContain('"bgCanvas"');
    expect(textarea.value).toContain('"ink"');

    fireEvent.click(screen.getByRole('button', { name: /Load Into Custom Builder/i }));
    expect(screen.getByRole('button', { name: /Save & Apply Custom Theme/i })).toBeTruthy();
  });
});
