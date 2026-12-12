import type { AccentColorKey } from '../types';

export const WARM_FOLIO_TOKENS = {
  light: {
    canvas: '#F7F7F8',
    page: '#FFFFFF',
    well: '#EFEFF1',
    hairline: '#E2E2E6',
    ink: '#141416',
    secondary: '#55555C',
    tertiary: '#8E8E96',
    accent: '#D11425',
    accentHover: '#B30F20',
    accentSoft: '#FDE8EA',
    barMuted: '#F3B8BE',
    chip: '#EFEFF1',
    flag: '#D11425',
  },
  dark: {
    canvas: '#0A0A0B',
    page: '#141416',
    well: '#17171A',
    hairline: '#232327',
    ink: '#F5F5F6',
    secondary: '#9C9CA3',
    tertiary: '#77777F',
    accent: '#E11D2E',
    accentHover: '#FF2E3F',
    accentSoft: '#2A0D11',
    barMuted: '#5C1420',
    chip: '#1C1C1F',
    flag: '#FF2E3F',
  },
} as const;

export interface EditorialSwatch {
  key: AccentColorKey;
  label: string;
  hex: string;
  backdrop: string;
  softBg: string;
}

// Flat editorial ink & backdrop tones from Warm Folio (zero decorative gradients)
export const EDITORIAL_SWATCHES: Record<AccentColorKey, EditorialSwatch> = {
  sage: {
    key: 'sage',
    label: 'Verde-musgo',
    hex: '#2F5D46',
    backdrop: '#537165',
    softBg: 'rgba(47, 93, 70, 0.14)',
  },
  iris: {
    key: 'iris',
    label: 'Azul profundo',
    hex: '#3A4FA0',
    backdrop: '#27407E',
    softBg: 'rgba(58, 79, 160, 0.14)',
  },
  amber: {
    key: 'amber',
    label: 'Marrom ocre',
    hex: '#C8641E',
    backdrop: '#DC7C29',
    softBg: 'rgba(200, 100, 30, 0.14)',
  },
  rose: {
    key: 'rose',
    label: 'Vermelho',
    hex: '#E11D2E',
    backdrop: '#8F1220',
    softBg: 'rgba(225, 29, 46, 0.14)',
  },
  sky: {
    key: 'sky',
    label: 'Azul-petróleo',
    hex: '#386C82',
    backdrop: '#4C7C90',
    softBg: 'rgba(56, 108, 130, 0.14)',
  },
  plum: {
    key: 'plum',
    label: 'Roxo ameixa',
    hex: '#6B4E71',
    backdrop: '#624868',
    softBg: 'rgba(107, 78, 113, 0.14)',
  },
  coral: {
    key: 'coral',
    label: 'Laranja terracota',
    hex: '#B85A42',
    backdrop: '#A6523C',
    softBg: 'rgba(184, 90, 66, 0.14)',
  },
  slate: {
    key: 'slate',
    label: 'Cinza ardósia',
    hex: '#5B656E',
    backdrop: '#555E66',
    softBg: 'rgba(91, 101, 110, 0.14)',
  },
};

export const SWATCH_LIST = Object.values(EDITORIAL_SWATCHES);
