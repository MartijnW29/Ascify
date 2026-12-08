/**
 * Ready-made looks. A preset only sets how the ASCII looks: columns, tone, characters
 * and color. The source, camera, output and app settings stay as they are.
 */
import type { Settings } from './settings.svelte';

export type Look = Pick<
  Settings,
  | 'columns'
  | 'brightness'
  | 'contrast'
  | 'gamma'
  | 'glow'
  | 'invert'
  | 'charset'
  | 'fill'
  | 'font'
  | 'colorMode'
  | 'fg'
  | 'fg2'
  | 'bg'
>;

export interface Preset {
  id: string;
  name: { en: string; nl: string };
  desc: { en: string; nl: string };
  look: Look;
}

export const PRESETS: Preset[] = [
  {
    id: 'arctic',
    name: { en: 'Arctic', nl: 'Arctic' },
    desc: { en: 'Cool blue in the app colors', nl: 'Koel blauw in de app-kleuren' },
    look: {
      columns: 140,
      brightness: 0,
      contrast: 1.2,
      gamma: 1,
      glow: 0.6,
      invert: false,
      charset: 'classic',
      fill: false,
      font: 'plex',
      colorMode: 'theme',
      fg: '#7fdcff',
      fg2: '#c8f1ff',
      bg: '#020a14'
    }
  },
  {
    id: 'matrix',
    name: { en: 'Matrix', nl: 'Matrix' },
    desc: { en: 'Green code on black', nl: 'Groene code op zwart' },
    look: {
      columns: 170,
      brightness: 0.02,
      contrast: 1.4,
      gamma: 1.1,
      glow: 0.9,
      invert: false,
      charset: 'detailed',
      fill: false,
      font: 'jetbrains',
      colorMode: 'gradient',
      fg: '#0f8f3a',
      fg2: '#5dff8f',
      bg: '#000803'
    }
  },
  {
    id: 'amber',
    name: { en: 'Amber terminal', nl: 'Amber terminal' },
    desc: { en: 'Old monitor, warm orange', nl: 'Oude monitor, warm oranje' },
    look: {
      columns: 120,
      brightness: 0,
      contrast: 1.3,
      gamma: 1,
      glow: 0.75,
      invert: false,
      charset: 'classic',
      fill: false,
      font: 'consolas',
      colorMode: 'single',
      fg: '#ffb000',
      fg2: '#ffd27a',
      bg: '#120800'
    }
  },
  {
    id: 'synthwave',
    name: { en: 'Synthwave', nl: 'Synthwave' },
    desc: { en: 'Pink to cyan neon', nl: 'Neon van roze naar cyaan' },
    look: {
      columns: 150,
      brightness: 0.03,
      contrast: 1.35,
      gamma: 1,
      glow: 1.1,
      invert: false,
      charset: 'classic',
      fill: true,
      font: 'plex',
      colorMode: 'gradient',
      fg: '#ff3df2',
      fg2: '#3df0ff',
      bg: '#0a0016'
    }
  },
  {
    id: 'newspaper',
    name: { en: 'Newspaper', nl: 'Krant' },
    desc: { en: 'Black ink on paper', nl: 'Zwarte inkt op papier' },
    look: {
      columns: 160,
      brightness: 0,
      contrast: 1.5,
      gamma: 1,
      glow: 0,
      invert: true,
      charset: 'detailed',
      fill: false,
      font: 'plex',
      colorMode: 'single',
      fg: '#1c1a17',
      fg2: '#1c1a17',
      bg: '#efe9dc'
    }
  },
  {
    id: 'colour',
    name: { en: 'Full colour', nl: 'Vol kleur' },
    desc: { en: 'Real colours, touching letters', nl: 'Echte kleuren, letters tegen elkaar' },
    look: {
      columns: 220,
      brightness: 0.02,
      contrast: 1.15,
      gamma: 1,
      glow: 0.45,
      invert: false,
      charset: 'detailed',
      fill: true,
      font: 'plex',
      colorMode: 'original',
      fg: '#7fdcff',
      fg2: '#c8f1ff',
      bg: '#05070a'
    }
  },
  {
    id: 'fine',
    name: { en: 'Fine detail', nl: 'Fijn detail' },
    desc: { en: '600 columns, almost a photo', nl: '600 kolommen, bijna een foto' },
    look: {
      columns: 600,
      brightness: 0,
      contrast: 1.2,
      gamma: 1,
      glow: 0.3,
      invert: false,
      charset: 'detailed',
      fill: true,
      font: 'plex',
      colorMode: 'original',
      fg: '#7fdcff',
      fg2: '#c8f1ff',
      bg: '#020407'
    }
  },
  {
    id: 'ice',
    name: { en: 'Ice blocks', nl: 'IJsblokken' },
    desc: { en: 'Shaded blocks in icy blue', nl: 'Gearceerde blokken in ijsblauw' },
    look: {
      columns: 110,
      brightness: 0,
      contrast: 1.25,
      gamma: 1.1,
      glow: 0.8,
      invert: false,
      charset: 'blocks',
      fill: false,
      font: 'plex',
      colorMode: 'gradient',
      fg: '#2a7fff',
      fg2: '#e6fbff',
      bg: '#010612'
    }
  }
];

const KEYS = Object.keys(PRESETS[0].look) as (keyof Look)[];

export function applyPreset(s: Settings, p: Preset) {
  Object.assign(s, structuredClone(p.look));
}

/** The preset the current settings match exactly, if any. */
export function activePreset(s: Settings): string {
  return PRESETS.find((p) => KEYS.every((k) => s[k] === p.look[k]))?.id ?? '';
}
