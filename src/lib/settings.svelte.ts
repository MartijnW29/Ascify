export type Source = 'camera' | 'image' | 'video';
export type CharsetId = 'classic' | 'detailed' | 'blocks' | 'text' | 'custom';
export type ColorMode = 'theme' | 'original' | 'single' | 'gradient';
export type AppTheme = 'arctic' | 'red' | 'ice' | 'fire-ice';

export const CHARSETS: Record<Exclude<CharsetId, 'text' | 'custom'>, string> = {
  classic: ' .:-=+*#%@',
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  blocks: ' ░▒▓█'
};

export const FONTS = [
  { id: 'plex', label: 'IBM Plex Mono', css: "'IBM Plex Mono'" },
  { id: 'jetbrains', label: 'JetBrains Mono', css: "'JetBrains Mono Variable'" },
  { id: 'consolas', label: 'Consolas', css: 'Consolas' },
  { id: 'courier', label: 'Courier New', css: "'Courier New'" },
  { id: 'cascadia', label: 'Cascadia Mono', css: "'Cascadia Mono'" }
] as const;

export interface Settings {
  version: number;
  source: Source;
  columns: number;
  brightness: number;
  contrast: number;
  gamma: number;
  glow: number;
  invert: boolean;
  /** Mirror the camera (selfie view). */
  mirror: boolean;
  /** Flip images and videos; separate so a photo is not flipped by default. */
  mirrorMedia: boolean;
  charset: CharsetId;
  customChars: string;
  sortByDensity: boolean;
  /** Glyphs stretched over the whole cell, no gaps between characters. */
  fill: boolean;
  text: string;
  font: string;
  colorMode: ColorMode;
  fg: string;
  fg2: string;
  bg: string;
  appTheme: AppTheme;
  cameraId: string;
  /** True once the user picked a camera; otherwise Ascify prefers a real webcam. */
  cameraManual: boolean;
  exportScale: 1 | 2 | 4;
  clipSeconds: 3 | 5 | 10;
  recFormat: 'mp4' | 'gif';
  recMic: boolean;
  groups: Record<string, boolean>;
}

export const DEFAULTS: Settings = {
  source: 'camera',
  columns: 140,
  brightness: 0,
  contrast: 1.2,
  gamma: 1,
  glow: 0,
  invert: false,
  mirror: true,
  mirrorMedia: false,
  charset: 'detailed',
  customChars: ' .oO@',
  sortByDensity: true,
  fill: false,
  text: 'ASCIFY ',
  font: 'plex',
  version: 4,
  colorMode: 'original',
  fg: '#7fdcff',
  fg2: '#c8f1ff',
  bg: '#020a14',
  appTheme: 'arctic',
  cameraId: '',
  cameraManual: false,
  exportScale: 2,
  clipSeconds: 5,
  recFormat: 'mp4',
  recMic: false,
  groups: { render: true, characters: true, color: false, output: false, app: false }
};

const KEY = 'ascify.settings.v1';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      // v2 (08-12): the default glyph font moved from JetBrains Mono to IBM Plex Mono.
      if ((saved.version ?? 1) < 2 && saved.font === 'jetbrains') saved.font = 'plex';
      // v3: new defaults Detailed + Original. Only move people still on the old defaults.
      if ((saved.version ?? 1) < 3) {
        if (saved.charset === 'classic') saved.charset = 'detailed';
        if (saved.colorMode === 'theme') saved.colorMode = 'original';
      }
      // v4: default glow 0. Only move people still on the old default.
      if ((saved.version ?? 1) < 4 && saved.glow === 0.6) saved.glow = 0;
      saved.version = DEFAULTS.version;
      if (!['classic', 'detailed', 'blocks', 'text', 'custom'].includes(saved.charset)) delete saved.charset;
      return { ...DEFAULTS, ...saved };
    }
  } catch {
    /* corrupt storage: fall back to defaults */
  }
  return structuredClone(DEFAULTS);
}

export const settings = $state<Settings>(load());

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(settings)), 200);
}

export function resetSettings() {
  const keep = {
    source: settings.source,
    cameraId: settings.cameraId,
    cameraManual: settings.cameraManual,
    appTheme: settings.appTheme
  };
  Object.assign(settings, structuredClone(DEFAULTS), keep);
}

/** The characters the renderer draws, dark to bright. */
export function activeChars(s: Settings): string {
  if (s.charset === 'custom') return s.customChars.length ? s.customChars : ' ';
  if (s.charset === 'text') return s.text;
  return CHARSETS[s.charset];
}
