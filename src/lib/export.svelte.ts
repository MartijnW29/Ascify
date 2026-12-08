/**
 * Export: PNG, text, HTML (one frame) and GIF, MP4 (animation).
 * Everything is rendered by a separate off-screen renderer at 1x, 2x or 4x the on-screen size,
 * so it looks exactly like the view. Video is converted frame by frame; the camera records a
 * short clip first (small source frames in memory), then converts it the same way.
 * Files are written by Rust to the path the user picked in the Windows save dialog.
 */
import { invoke } from '@tauri-apps/api/core';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import plexWoff2 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?inline';
import jetbrainsWoff2 from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?inline';
import type { AsciiRenderer, Drawable, RenderOptions } from './renderer';
import { drawableSize } from './renderer';

export type Format = 'png' | 'txt' | 'html' | 'gif' | 'mp4';
export const FORMATS: Format[] = ['png', 'txt', 'html', 'gif', 'mp4'];
export const ANIMATED: Format[] = ['gif', 'mp4'];

const FPS = 30;
/** Longest side caps: H.264 at 4K, and GIFs beyond this get huge and slow. */
const MAX_SIDE: Partial<Record<Format, number>> = { mp4: 3840, gif: 2560 };
const MIME: Record<Format, string> = {
  png: 'image/png',
  txt: 'text/plain',
  html: 'text/html',
  gif: 'image/gif',
  mp4: 'video/mp4'
};

const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const exp = $state({
  phase: '' as '' | 'countdown' | 'capture' | 'encode' | 'save',
  format: 'png' as Format,
  countdown: 0,
  /** Seconds recorded so far (camera clip). */
  captured: 0,
  done: 0,
  total: 0,
  /** Last saved file: full path in the app, file name in a browser. */
  saved: '',
  error: '',
  /** What the toast reports on: a normal export or a REC take. */
  kind: 'export' as 'export' | 'rec',
  cancel: false
});

export const exporting = () => exp.phase !== '';

/** Output size in pixels for a format, from the on-screen grid size and the scale. */
export function outputSize(view: { w: number; h: number }, scale: number, f: Format) {
  let w = view.w * scale;
  let h = view.h * scale;
  const max = MAX_SIDE[f];
  if (max && Math.max(w, h) > max) {
    const k = max / Math.max(w, h);
    w *= k;
    h *= k;
  }
  w = Math.max(2, Math.round(w));
  h = Math.max(2, Math.round(h));
  if (f === 'mp4') {
    // Video encoders want even sizes.
    w -= w % 2;
    h -= h % 2;
  }
  return { w, h };
}

export interface ExportJob {
  format: Format;
  scale: number;
  /** On-screen grid size in device pixels. */
  view: { w: number; h: number };
  source: 'camera' | 'image' | 'video';
  /** Renderer used only for export; its glyphs are kept in sync by the page. */
  renderer: AsciiRenderer;
  options: () => RenderOptions;
  /** The current frame (image, camera or video element). */
  current: () => Drawable | null;
  video: HTMLVideoElement;
  clipSeconds: number;
  fontId: string;
  fontCss: string;
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `ascify-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const LABEL: Record<Format, string> = {
  png: 'PNG image',
  txt: 'Text',
  html: 'Web page',
  gif: 'GIF animation',
  mp4: 'MP4 video'
};

/** Ask where to save. Returns false when cancelled. In a plain browser the download is decided at the end. */
async function pickTarget(f: Format): Promise<boolean> {
  if (!inTauri) return true;
  const path = await invoke<string | null>('export_pick', { name: `${stamp()}.${f}`, label: LABEL[f], ext: f });
  if (!path) return false;
  exp.saved = path;
  return true;
}

async function writeTarget(f: Format, bytes: Uint8Array) {
  if (inTauri) {
    await invoke('export_write', bytes);
    return;
  }
  const name = `${stamp()}.${f}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[f] }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  exp.saved = name;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

class Cancelled extends Error {}
function checkCancel() {
  if (exp.cancel) throw new Cancelled();
}

export async function runExport(job: ExportJob) {
  if (exporting()) return;
  const f = job.format;
  if (ANIMATED.includes(f) && job.source === 'image') return;
  if (!job.current()) return;

  exp.format = f;
  exp.kind = 'export';
  exp.error = '';
  exp.saved = '';
  exp.cancel = false;
  exp.done = exp.total = 0;
  exp.phase = 'save';

  try {
    if (!(await pickTarget(f))) {
      exp.phase = '';
      return;
    }
    let bytes: Uint8Array;
    if (f === 'gif' || f === 'mp4') bytes = await animated(job);
    else bytes = await still(job);
    exp.phase = 'save';
    await writeTarget(f, bytes);
  } catch (e) {
    if (inTauri) await invoke('export_cancel').catch(() => {});
    exp.saved = '';
    if (!(e instanceof Cancelled)) {
      console.warn('export', e);
      exp.error = String((e as Error)?.message ?? e);
    }
  } finally {
    exp.phase = '';
    exp.cancel = false;
  }
}

/* ---------- one frame ---------- */

async function still(job: ExportJob): Promise<Uint8Array> {
  const el = job.current()!;
  const o = job.options();
  const r = job.renderer;
  const size = outputSize(job.view, job.scale, job.format);
  r.upload(el);
  r.render(o, true, size);

  if (job.format === 'png') {
    const blob = await new Promise<Blob | null>((res) => r.canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('PNG failed');
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (job.format === 'txt') return new TextEncoder().encode(r.toText(el, o));
  return new TextEncoder().encode(toHtml(r, el, o, job));
}

/* ---------- HTML ---------- */

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const esc = (c: string) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c);

function toHtml(r: AsciiRenderer, el: Drawable, o: RenderOptions, job: ExportJob): string {
  const { cols, rows, chars, colors } = r.sampleCells(el, o);
  const bg = hexRgb(o.bg);
  // Characters glow on top of the background, like in the app (additive).
  // Colors are rounded to 4 bits per channel: short class names and long same-color runs.
  const hex = (v: number) => Math.min(15, Math.round(v / 17)).toString(16);
  const used = new Set<string>();
  let body = '';
  for (let y = 0; y < rows; y++) {
    let run = '';
    let runCls = '';
    for (let x = 0; x < cols; x++) {
      const k = y * cols + x;
      const ch = chars[k];
      const cls =
        ch === ' '
          ? runCls || '_'
          : hex(bg[0] + colors[k * 3]) + hex(bg[1] + colors[k * 3 + 1]) + hex(bg[2] + colors[k * 3 + 2]);
      if (cls !== runCls && run) {
        body += runCls === '_' ? run : `<i class=c${runCls}>${run}</i>`;
        run = '';
      }
      runCls = cls;
      run += esc(ch);
      if (cls !== '_') used.add(cls);
    }
    if (run) body += runCls === '_' ? run : `<i class=c${runCls}>${run}</i>`;
    body += '\n';
  }

  const embed = job.fontId === 'plex' ? plexWoff2 : job.fontId === 'jetbrains' ? jetbrainsWoff2 : '';
  const face = embed ? `@font-face{font-family:AscifyGlyphs;src:url(${embed}) format('woff2')}` : '';
  const family = `${embed ? 'AscifyGlyphs,' : ''}${job.fontCss},Consolas,monospace`;
  const aspect = (job.view.w / cols) / (job.view.h / rows) * 1.25; // character width in em
  const glow = o.glow > 0 ? `text-shadow:0 0 ${(0.35 * o.glow).toFixed(2)}em currentColor;` : '';
  const classes = [...used].map((c) => `.c${c}{color:#${c}}`).join('');

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ascify</title>
<meta name="generator" content="Ascify">
<style>
${face}
html,body{margin:0;background:${o.bg};}
body{min-height:100vh;display:grid;place-items:center;}
pre{margin:0;font-family:${family};line-height:1.25;letter-spacing:0;
font-size:min(calc(96vw / ${(cols * aspect).toFixed(2)}),calc(96vh / ${(rows * 1.25).toFixed(2)}));${glow}}
i{font-style:normal}
${classes}
</style></head>
<body><pre>${body}</pre></body></html>
`;
}

/* ---------- animation ---------- */

/** Something that yields the source frames to convert, one by one. */
interface FrameSource {
  count: number;
  /** Prepares frame i and returns it. */
  get(i: number): Promise<Drawable>;
  done(): void;
}

/** Seeks through the whole video, frame by frame. */
async function videoFrames(v: HTMLVideoElement): Promise<FrameSource> {
  const wasPlaying = !v.paused;
  const resumeAt = v.currentTime;
  v.pause();
  const seek = (t: number) =>
    new Promise<void>((res) => {
      const onSeeked = () => {
        v.removeEventListener('seeked', onSeeked);
        res();
      };
      v.addEventListener('seeked', onSeeked);
      v.currentTime = t;
    });
  // Some files (recorded WebM) report an infinite duration until you seek to the end.
  if (!Number.isFinite(v.duration)) await seek(1e9);
  if (!Number.isFinite(v.duration) || v.duration <= 0) throw new Error('Unknown video length');
  const count = Math.max(1, Math.floor(v.duration * FPS));
  return {
    count,
    async get(i) {
      await seek(Math.min(v.duration - 0.001, i / FPS));
      return v;
    },
    done() {
      v.currentTime = resumeAt;
      if (wasPlaying) v.play().catch(() => {});
    }
  };
}

/** Counts down, then records the camera for `seconds` as small bitmaps. */
async function cameraFrames(job: ExportJob): Promise<FrameSource> {
  exp.phase = 'countdown';
  for (let n = 3; n > 0; n--) {
    exp.countdown = n;
    const until = performance.now() + 1000;
    while (performance.now() < until) {
      checkCancel();
      await frame();
    }
  }

  const v = job.video;
  const { w: sw, h: sh } = drawableSize(v);
  // The shader samples each cell four times; three source pixels per column is plenty.
  const cols = Math.max(8, Math.round(job.options().columns));
  const bw = Math.min(sw, cols * 3);
  const bh = Math.max(1, Math.round((bw * sh) / sw));
  const frames: ImageBitmap[] = [];
  const total = Math.round(job.clipSeconds * FPS);

  exp.phase = 'capture';
  exp.captured = 0;
  const start = performance.now();
  let next = start;
  try {
    while (frames.length < total) {
      checkCancel();
      const now = await frame();
      if (now + 4 < next) continue;
      next += 1000 / FPS;
      if (next < now) next = now + 1000 / FPS; // fell behind: do not burst
      frames.push(await createImageBitmap(v, { resizeWidth: bw, resizeHeight: bh, resizeQuality: 'medium' }));
      exp.captured = Math.min(job.clipSeconds, (now - start) / 1000);
    }
  } catch (e) {
    frames.forEach((b) => b.close());
    throw e;
  }
  return {
    count: frames.length,
    async get(i) {
      return frames[i];
    },
    done() {
      frames.forEach((b) => b.close());
    }
  };
}

async function animated(job: ExportJob): Promise<Uint8Array> {
  const src = job.source === 'video' ? await videoFrames(job.video) : await cameraFrames(job);
  try {
    exp.phase = 'encode';
    exp.total = src.count;
    exp.done = 0;
    const size = outputSize(job.view, job.scale, job.format);
    const o = job.options();
    const r = job.renderer;
    const encoder = job.format === 'gif' ? gifSink(r.canvas, size) : await mp4Sink(r.canvas, size);
    for (let i = 0; i < src.count; i++) {
      checkCancel();
      const el = await src.get(i);
      r.upload(el);
      r.render(o, true, size);
      await encoder.add(i);
      exp.done = i + 1;
      if (i % 2 === 0) await tick(); // keep the progress bar moving
    }
    checkCancel();
    return await encoder.finish();
  } finally {
    src.done();
  }
}

interface Sink {
  add(i: number): Promise<void>;
  finish(): Promise<Uint8Array>;
}

function gifSink(gl: HTMLCanvasElement, size: { w: number; h: number }): Sink {
  const cv = document.createElement('canvas');
  cv.width = size.w;
  cv.height = size.h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  const gif = GIFEncoder({ initialCapacity: 1 << 22 });
  // GIF delays are whole hundredths of a second: alternate 3 and 4 to average 30 fps.
  const cs = (i: number) => Math.round(((i + 1) * 100) / FPS) - Math.round((i * 100) / FPS);
  return {
    async add(i) {
      ctx.drawImage(gl, 0, 0);
      const { data } = ctx.getImageData(0, 0, size.w, size.h);
      const palette = quantize(data, 256);
      const index = applyPalette(data, palette);
      gif.writeFrame(index, size.w, size.h, { palette, delay: cs(i) * 10, repeat: 0 });
    },
    async finish() {
      gif.finish();
      return gif.bytes();
    }
  };
}

async function mp4Sink(gl: HTMLCanvasElement, size: { w: number; h: number }): Promise<Sink> {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH, getFirstEncodableVideoCodec } =
    await import('mediabunny');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const codec = await getFirstEncodableVideoCodec(output.format.getSupportedVideoCodecs(), {
    width: size.w,
    height: size.h
  });
  if (!codec) throw new Error('No video encoder available');
  const source = new CanvasSource(gl, { codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  return {
    async add(i) {
      await source.add(i / FPS, 1 / FPS, i % (FPS * 2) === 0 ? { keyFrame: true } : undefined);
    },
    async finish() {
      await output.finalize();
      const buf = output.target.buffer;
      if (!buf) throw new Error('MP4 failed');
      return new Uint8Array(buf);
    }
  };
}

export async function revealSaved() {
  if (!inTauri || !exp.saved) return;
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(exp.saved);
}
