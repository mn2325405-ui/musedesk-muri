export { EDITORIAL_SWATCHES as ACCENT_PALETTES, SWATCH_LIST as ACCENT_LIST } from './theme/tokens';

export type UrlPresetCategory = 'agent';

export interface UrlPreset {
  label: string;
  url: string;
  hint: string;
  category: UrlPresetCategory;
}

export const URL_PRESETS: UrlPreset[] = [
  { label: 'Muse AI', url: 'https://muse.ai', hint: 'muse.ai', category: 'agent' },
];
