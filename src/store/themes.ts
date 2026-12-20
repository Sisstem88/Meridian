import {
  buildCuratedSanzoGalleryThemes,
  type SanzoSeedMetadata,
} from './sanzoWada';

export interface ThemeTokens {
  '--plx-bg': string;
  '--plx-surface': string;
  '--plx-card': string;
  '--plx-card-header': string;
  '--plx-border': string;
  '--plx-border-hover': string;
  '--plx-border-focus': string;
  '--plx-text': string;
  '--plx-text-muted': string;
  '--plx-accent': string;
  '--plx-accent-glow': string;
  '--prism-primary': string;
  '--prism-secondary': string;
  '--prism-tertiary': string;
  '--prism-quaternary': string;
  '--prism-success': string;
  '--prism-warning': string;
  '--prism-danger': string;
  '--plx-grid-dot': string;
  '--plx-guide-line': string;
  '--m-spine-line': string;
  '--m-shape-bg': string;
  '--m-shape-outline': string;
  '--m-line-color': string;
  '--m-line-pulse': string;
  '--m-pulse-duration': string;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  category: 'Standard' | 'Omarchy' | 'Sensory & Accessibility' | 'Sanzo Wada' | 'Custom';
  mode: 'dark' | 'light';
  isCustom?: boolean;
  sanzo?: SanzoSeedMetadata;
  tokens: ThemeTokens;
}

export const MERIDIAN_THEMES: ThemePreset[] = [
  {
    id: 'standard-cosmic',
    name: 'Standard Cosmic',
    description:
      'Signature Apogee & Parallax deep cosmic slate with translucent glass cards and cyan/indigo/amber optics.',
    category: 'Standard',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#0b0f19',
      '--plx-surface': '#111827',
      '--plx-card': 'rgba(17, 24, 39, 0.72)',
      '--plx-card-header': 'rgba(31, 41, 55, 0.75)',
      '--plx-border': 'rgba(55, 65, 81, 0.65)',
      '--plx-border-hover': 'rgba(75, 85, 99, 0.9)',
      '--plx-border-focus': '#38bdf8',
      '--plx-text': '#f8fafc',
      '--plx-text-muted': '#94a3b8',
      '--plx-accent': '#38bdf8',
      '--plx-accent-glow': 'rgba(56, 189, 248, 0.35)',
      '--prism-primary': '#38bdf8',
      '--prism-secondary': '#818cf8',
      '--prism-tertiary': '#c084fc',
      '--prism-quaternary': '#f472b6',
      '--prism-success': '#34d399',
      '--prism-warning': '#fbbf24',
      '--prism-danger': '#f43f5e',
      '--plx-grid-dot': 'rgba(148, 163, 184, 0.14)',
      '--plx-guide-line': '#38bdf8',
      '--m-spine-line': 'rgba(148, 163, 184, 0.68)',
      '--m-shape-bg': '#111827',
      '--m-shape-outline': '#374151',
      '--m-line-color': '#64748b',
      '--m-line-pulse': '#38bdf8',
      '--m-pulse-duration': '1.3s',
    },
  },
  {
    id: 'monochrome-slate',
    name: 'Monochrome Slate',
    description:
      'Distraction-free high-contrast silver and charcoal grayscale aligned with Meridian’s monochrome mark.',
    category: 'Sensory & Accessibility',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#0b0d11',
      '--plx-surface': '#13161c',
      '--plx-card': 'rgba(24, 27, 34, 0.78)',
      '--plx-card-header': 'rgba(34, 38, 47, 0.85)',
      '--plx-border': 'rgba(63, 69, 82, 0.7)',
      '--plx-border-hover': 'rgba(148, 163, 184, 0.85)',
      '--plx-border-focus': '#e2e8f0',
      '--plx-text': '#f5f6f7',
      '--plx-text-muted': '#969ba3',
      '--plx-accent': '#e2e8f0',
      '--plx-accent-glow': 'rgba(226, 232, 240, 0.25)',
      '--prism-primary': '#e2e8f0',
      '--prism-secondary': '#969ba3',
      '--prism-tertiary': '#cbd5e1',
      '--prism-quaternary': '#6e7278',
      '--prism-success': '#cbd5e1',
      '--prism-warning': '#94a3b8',
      '--prism-danger': '#ef4444',
      '--plx-grid-dot': 'rgba(150, 155, 163, 0.14)',
      '--plx-guide-line': '#e2e8f0',
      '--m-spine-line': 'rgba(180, 185, 193, 0.68)',
      '--m-shape-bg': '#181b22',
      '--m-shape-outline': '#3f4552',
      '--m-line-color': '#6e7278',
      '--m-line-pulse': '#e2e8f0',
      '--m-pulse-duration': '1.3s',
    },
  },
  {
    id: 'ristretto',
    name: 'Ristretto (Omarchy)',
    description: 'Warm roasted espresso backdrop with soothing peach terracotta, ochre, and sepia.',
    category: 'Omarchy',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#181414',
      '--plx-surface': '#211b1b',
      '--plx-card': 'rgba(44, 37, 37, 0.72)',
      '--plx-card-header': 'rgba(44, 37, 37, 0.88)',
      '--plx-border': 'rgba(64, 62, 65, 0.75)',
      '--plx-border-hover': 'rgba(114, 105, 106, 0.9)',
      '--plx-border-focus': '#f38d70',
      '--plx-text': '#f8fafc',
      '--plx-text-muted': '#a89984',
      '--plx-accent': '#f38d70',
      '--plx-accent-glow': 'rgba(243, 141, 112, 0.35)',
      '--prism-primary': '#f38d70',
      '--prism-secondary': '#f9cc6c',
      '--prism-tertiary': '#d4a373',
      '--prism-quaternary': '#e76f51',
      '--prism-success': '#a7c080',
      '--prism-warning': '#f9cc6c',
      '--prism-danger': '#e06c75',
      '--plx-grid-dot': 'rgba(168, 153, 132, 0.14)',
      '--plx-guide-line': '#f38d70',
      '--m-spine-line': 'rgba(168, 153, 132, 0.66)',
      '--m-shape-bg': '#241e1e',
      '--m-shape-outline': '#4a4242',
      '--m-line-color': '#85786c',
      '--m-line-pulse': '#f38d70',
      '--m-pulse-duration': '1.3s',
    },
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    description: 'Cozy pastel violet-slate with soothing sapphire, soft yellow, and lavender core.',
    category: 'Omarchy',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#1e1e2e',
      '--plx-surface': '#181825',
      '--plx-card': 'rgba(49, 50, 68, 0.65)',
      '--plx-card-header': 'rgba(49, 50, 68, 0.85)',
      '--plx-border': 'rgba(88, 91, 112, 0.7)',
      '--plx-border-hover': 'rgba(108, 112, 134, 0.9)',
      '--plx-border-focus': '#cba6f7',
      '--plx-text': '#cdd6f4',
      '--plx-text-muted': '#a6adc8',
      '--plx-accent': '#cba6f7',
      '--plx-accent-glow': 'rgba(203, 166, 247, 0.35)',
      '--prism-primary': '#cba6f7',
      '--prism-secondary': '#89b4fa',
      '--prism-tertiary': '#f5c2e7',
      '--prism-quaternary': '#fab387',
      '--prism-success': '#a6e3a1',
      '--prism-warning': '#f9e2af',
      '--prism-danger': '#f38ba8',
      '--plx-grid-dot': 'rgba(166, 173, 200, 0.12)',
      '--plx-guide-line': '#cba6f7',
      '--m-spine-line': 'rgba(166, 173, 200, 0.66)',
      '--m-shape-bg': '#262639',
      '--m-shape-outline': '#585b70',
      '--m-line-color': '#7f849c',
      '--m-line-pulse': '#cba6f7',
      '--m-pulse-duration': '1.3s',
    },
  },
  {
    id: 'nord-arctic',
    name: 'Nord Arctic',
    description: 'Arctic polar night with icy frost cyan, calm yellow, and minimal visual glare.',
    category: 'Omarchy',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#2e3440',
      '--plx-surface': '#242933',
      '--plx-card': 'rgba(46, 52, 64, 0.72)',
      '--plx-card-header': 'rgba(59, 66, 82, 0.85)',
      '--plx-border': 'rgba(76, 86, 106, 0.75)',
      '--plx-border-hover': 'rgba(136, 192, 208, 0.6)',
      '--plx-border-focus': '#88c0d0',
      '--plx-text': '#eceff4',
      '--plx-text-muted': '#d8dee9',
      '--plx-accent': '#88c0d0',
      '--plx-accent-glow': 'rgba(136, 192, 208, 0.35)',
      '--prism-primary': '#88c0d0',
      '--prism-secondary': '#81a1c1',
      '--prism-tertiary': '#b48ead',
      '--prism-quaternary': '#d08770',
      '--prism-success': '#a3be8c',
      '--prism-warning': '#ebcb8b',
      '--prism-danger': '#bf616a',
      '--plx-grid-dot': 'rgba(216, 222, 233, 0.14)',
      '--plx-guide-line': '#88c0d0',
      '--m-spine-line': 'rgba(216, 222, 233, 0.66)',
      '--m-shape-bg': '#3b4252',
      '--m-shape-outline': '#4c566a',
      '--m-line-color': '#81a1c1',
      '--m-line-pulse': '#88c0d0',
      '--m-pulse-duration': '1.3s',
    },
  },
  {
    id: 'sensory-calm',
    name: 'Sensory Calm',
    description: 'Low-stimulation desaturated slate pastels formulated to reduce sensory overload.',
    category: 'Sensory & Accessibility',
    mode: 'dark',
    tokens: {
      '--plx-bg': '#16191d',
      '--plx-surface': '#181c21',
      '--plx-card': 'rgba(33, 38, 45, 0.7)',
      '--plx-card-header': 'rgba(40, 46, 54, 0.88)',
      '--plx-border': 'rgba(60, 68, 79, 0.7)',
      '--plx-border-hover': 'rgba(147, 197, 253, 0.6)',
      '--plx-border-focus': '#a5b4fc',
      '--plx-text': '#e2e8f0',
      '--plx-text-muted': '#94a3b8',
      '--plx-accent': '#a5b4fc',
      '--plx-accent-glow': 'rgba(165, 180, 252, 0.25)',
      '--prism-primary': '#93c5fd',
      '--prism-secondary': '#d8b4fe',
      '--prism-tertiary': '#a5b4fc',
      '--prism-quaternary': '#fbcfe8',
      '--prism-success': '#86efac',
      '--prism-warning': '#fde047',
      '--prism-danger': '#fca5a5',
      '--plx-grid-dot': 'rgba(148, 163, 184, 0.1)',
      '--plx-guide-line': '#a5b4fc',
      '--m-spine-line': 'rgba(148, 163, 184, 0.56)',
      '--m-shape-bg': '#21262d',
      '--m-shape-outline': '#3c444f',
      '--m-line-color': '#6e7681',
      '--m-line-pulse': '#93c5fd',
      '--m-pulse-duration': '1.8s',
    },
  },
  {
    id: 'swiss-light',
    name: 'Swiss-Grid Light',
    description:
      'High-clarity daylight architectural surface with crisp slate hairlines and crimson friction accents.',
    category: 'Standard',
    mode: 'light',
    tokens: {
      '--plx-bg': '#f4f6f9',
      '--plx-surface': '#ffffff',
      '--plx-card': 'rgba(255, 255, 255, 0.92)',
      '--plx-card-header': 'rgba(241, 245, 249, 0.9)',
      '--plx-border': 'rgba(203, 213, 225, 0.9)',
      '--plx-border-hover': 'rgba(100, 116, 139, 0.85)',
      '--plx-border-focus': '#0284c7',
      '--plx-text': '#0f172a',
      '--plx-text-muted': '#475569',
      '--plx-accent': '#0284c7',
      '--plx-accent-glow': 'rgba(2, 132, 199, 0.22)',
      '--prism-primary': '#0284c7',
      '--prism-secondary': '#4f46e5',
      '--prism-tertiary': '#7c3aed',
      '--prism-quaternary': '#db2777',
      '--prism-success': '#059669',
      '--prism-warning': '#d97706',
      '--prism-danger': '#dc2626',
      '--plx-grid-dot': 'rgba(15, 23, 42, 0.12)',
      '--plx-guide-line': '#0284c7',
      '--m-spine-line': 'rgba(51, 65, 85, 0.58)',
      '--m-shape-bg': '#ffffff',
      '--m-shape-outline': '#cbd5e1',
      '--m-line-color': '#64748b',
      '--m-line-pulse': '#0284c7',
      '--m-pulse-duration': '1.3s',
    },
  },
  ...buildCuratedSanzoGalleryThemes(),
];

export function getThemeById(themeId: string, customThemes: ThemePreset[] = []): ThemePreset {
  const all = [...MERIDIAN_THEMES, ...customThemes];
  return all.find((t) => t.id === themeId) ?? MERIDIAN_THEMES[0];
}
