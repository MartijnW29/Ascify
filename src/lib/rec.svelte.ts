/**
 * REC: live recording of the ASCII view, for as long as you like.
 * MP4 is encoded while you record and streamed straight to Videos\Ascify (with the microphone
 * when switched on). GIF frames are encoded in a worker and written when you stop.
 * Frames are drawn by the export renderer at the export size, from the same source and
 * settings as the screen, so slider changes during a take are recorded too.
 */
import { invoke } from '@tauri-apps/api/core';
import type { AsciiRenderer, Drawable, RenderOptions } from './renderer';
import { exp, outputSize } from './export.svelte';

const FPS = 30;
/** GIF quantizing happens per frame, live: keep frames small enough for 30 fps. */
const GIF_LIVE_MAX = 960;

const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const rec = $state({
  on: false,
  /** Starting or finishing: the button waits. */
  busy: false,
  format: 'mp4' as 'mp4' | 'gif',
  seconds: 0,
  mic: false,
  /** Microphone was asked for but not available. */
  noMic: false
});

export interface RecJob {
  format: 'mp4' | 'gif';
  mic: boolean;
  scale: number;
  view: { w: number; h: number };
  renderer: AsciiRenderer;
}

interface Take {
  size: { w: number; h: number };
  renderer: AsciiRenderer;
  start: number;
  last: number;
  /** Draws the current frame into the take. */
  add(now: number): void;
  finish(now: number): Promise<void>;
  abort(): Promise<void>;
}

let take: Take | null = null;

function stem() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `ascify-rec-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ---------- where the bytes go ---------- */

interface FileOut {
  path: string;
  write(data: Uint8Array, pos: number): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

async function openFile(ext: 'mp4' | 'gif'): Promise<FileOut> {
  const name = stem();
  if (inTauri) {
    const path = await invoke<string>('rec_open', { stem: name, ext });
    return {
      path,
      write: (data, pos) => invoke('rec_write', data, { headers: { 'x-pos': String(pos) } }),
      close: () => invoke('rec_close'),
      abort: () => invoke('rec_abort')
    };
  }
  // Plain browser (development): assemble in memory and download at the end.
  let buf = new Uint8Array(1 << 20);
  let len = 0;
  return {
    path: `${name}.${ext}`,
    async write(data, pos) {
      const end = pos + data.length;
      if (end > buf.length) {
        const bigger = new Uint8Array(Math.max(end, buf.length * 2));
        bigger.set(buf.subarray(0, len));
        buf = bigger;
      }
      buf.set(data, pos);
      len = Math.max(len, end);
    },
    async close() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf.subarray(0, len)], { type: ext === 'mp4' ? 'video/mp4' : 'image/gif' }));
      a.download = `${name}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    async abort() {}
  };
}

/* ---------- MP4 ---------- */

async function mp4Take(job: RecJob, size: { w: number; h: number }): Promise<Take> {
  const {
    Output,
    Mp4OutputFormat,
    StreamTarget,
    CanvasSource,
    MediaStreamAudioTrackSource,
    QUALITY_HIGH,
    getFirstEncodableVideoCodec,
    getFirstEncodableAudioCodec
  } = await import('mediabunny');

  let mic: MediaStream | null = null;
  if (job.mic) {
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (e) {
      console.warn('mic', e);
      rec.noMic = true;
    }
  }

  const file = await openFile('mp4');
  let failed: unknown = null;
  const writable = new WritableStream<{ data: Uint8Array; position: number }>({
    write: (chunk) => file.write(chunk.data, chunk.position)
  });
  // No fast start: the index goes at the end, so nothing has to be kept in memory.
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(writable, { chunked: true, chunkSize: 1 << 22 })
  });

  const stopMic = () => mic?.getTracks().forEach((tr) => tr.stop());
  try {
    const codec = await getFirstEncodableVideoCodec(output.format.getSupportedVideoCodecs(), {
      width: size.w,
      height: size.h
    });
    if (!codec) throw new Error('No video encoder available');
    const video = new CanvasSource(job.renderer.canvas, { codec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(video, { frameRate: FPS });

    const track = mic?.getAudioTracks()[0];
    if (track) {
      const s = track.getSettings();
      const acodec = await getFirstEncodableAudioCodec(output.format.getSupportedAudioCodecs(), {
        numberOfChannels: s.channelCount ?? 1,
        sampleRate: s.sampleRate ?? 48000
      });
      if (acodec) {
        const audio = new MediaStreamAudioTrackSource(track, { codec: acodec, bitrate: QUALITY_HIGH });
        audio.errorPromise.catch((e) => (failed = e));
        output.addAudioTrack(audio);
      } else {
        rec.noMic = true;
      }
    }

    await output.start();
    const start = performance.now();
    let pending: Promise<void> | null = null;
    let lastKey = -Infinity;
    let sent = 0;

    return {
      size,
      renderer: job.renderer,
      start,
      last: 0,
      add(now) {
        // Encoder still busy with the previous frame: drop this one rather than stall the view.
        if (pending || failed) return;
        const ts = (now - start) / 1000;
        const key = ts - lastKey >= 2;
        if (key) lastKey = ts;
        sent++;
        pending = video
          .add(ts, 1 / FPS, key ? { keyFrame: true } : undefined)
          .catch((e) => {
            failed = e;
          })
          .finally(() => (pending = null));
      },
      async finish() {
        await pending;
        stopMic();
        if (failed) throw failed;
        if (!sent) throw new Error('Nothing recorded');
        await output.finalize();
        await file.close();
        exp.saved = file.path;
      },
      async abort() {
        stopMic();
        await output.cancel().catch(() => {});
        await file.abort().catch(() => {});
      }
    };
  } catch (e) {
    stopMic();
    await output.cancel().catch(() => {});
    await file.abort().catch(() => {});
    throw e;
  }
}

/* ---------- GIF ---------- */

async function gifTake(job: RecJob, size: { w: number; h: number }): Promise<Take> {
  const worker = new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' });
  const cv = document.createElement('canvas');
  cv.width = size.w;
  cv.height = size.h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  let inflight = 0;
  let failed: unknown = null;
  let resolveDone: (b: Uint8Array) => void = () => {};
  const done = new Promise<Uint8Array>((r) => (resolveDone = r));
  worker.onmessage = (e) => {
    if (e.data.type === 'ack') inflight--;
    else if (e.data.type === 'done') resolveDone(e.data.bytes);
  };
  worker.onerror = (e) => {
    failed = new Error(e.message || 'GIF worker failed');
    resolveDone(new Uint8Array());
  };
  worker.postMessage({ type: 'start', w: size.w, h: size.h });
  const start = performance.now();
  let sent = 0;

  return {
    size,
    renderer: job.renderer,
    start,
    last: 0,
    add(now) {
      if (inflight >= 2 || failed) return; // worker behind: drop, the delays stretch to match
      ctx.drawImage(job.renderer.canvas, 0, 0);
      const { data } = ctx.getImageData(0, 0, size.w, size.h);
      inflight++;
      sent++;
      worker.postMessage({ type: 'frame', data: data.buffer, t: now - start }, [data.buffer]);
    },
    async finish(now) {
      if (failed) throw failed;
      if (!sent) throw new Error('Nothing recorded');
      exp.phase = 'encode';
      worker.postMessage({ type: 'end', t: now - start });
      const bytes = await done;
      worker.terminate();
      if (failed) throw failed;
      exp.phase = 'save';
      const file = await openFile('gif');
      try {
        await file.write(bytes, 0);
        await file.close();
      } catch (e) {
        await file.abort().catch(() => {});
        throw e;
      }
      exp.saved = file.path;
    },
    async abort() {
      worker.terminate();
    }
  };
}

/* ---------- control ---------- */

function gifSize(view: { w: number; h: number }, scale: number) {
  const s = outputSize(view, scale, 'gif');
  const k = Math.min(1, GIF_LIVE_MAX / Math.max(s.w, s.h));
  return { w: Math.max(2, Math.round(s.w * k)), h: Math.max(2, Math.round(s.h * k)) };
}

export async function startRec(job: RecJob) {
  if (rec.on || rec.busy || exp.phase !== '' || !job.view.w) return;
  rec.busy = true;
  rec.noMic = false;
  rec.format = job.format;
  rec.mic = job.format === 'mp4' && job.mic;
  rec.seconds = 0;
  exp.error = '';
  exp.saved = '';
  exp.kind = 'rec';
  try {
    const size = job.format === 'mp4' ? outputSize(job.view, job.scale, 'mp4') : gifSize(job.view, job.scale);
    take = job.format === 'mp4' ? await mp4Take({ ...job, mic: rec.mic }, size) : await gifTake(job, size);
    rec.on = true;
  } catch (e) {
    console.warn('rec', e);
    take = null;
    // Shows the error toast (busy -> idle).
    exp.phase = 'save';
    exp.error = String((e as Error)?.message ?? e);
    queueMicrotask(() => (exp.phase = ''));
  } finally {
    rec.busy = false;
  }
}

/** Called from the render loop: adds the current frame when it is time for one. */
export function recFrame(now: number, el: Drawable | null, o: RenderOptions) {
  if (!take || !rec.on || !el) return;
  if (now - take.last < 1000 / FPS - 4) return;
  take.last = now;
  take.renderer.upload(el);
  take.renderer.render(o, true, take.size);
  take.add(now);
  rec.seconds = (now - take.start) / 1000;
}

export async function stopRec() {
  if (!take || !rec.on || rec.busy) return;
  const t = take;
  take = null;
  rec.on = false;
  rec.busy = true;
  exp.kind = 'rec';
  exp.total = 0;
  exp.phase = 'save';
  try {
    await t.finish(performance.now());
  } catch (e) {
    console.warn('rec', e);
    await t.abort();
    exp.saved = '';
    exp.error = String((e as Error)?.message ?? e);
  } finally {
    exp.phase = '';
    rec.busy = false;
  }
}

export function toggleRec(job: () => RecJob) {
  if (rec.on) stopRec();
  else startRec(job());
}
