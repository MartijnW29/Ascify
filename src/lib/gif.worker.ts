/// <reference lib="webworker" />
/**
 * Builds a GIF from live frames off the main thread, so recording does not stutter.
 * Each frame is written once the next one arrives, because only then its display time is known.
 */
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

type Msg =
  | { type: 'start'; w: number; h: number }
  | { type: 'frame'; data: ArrayBuffer; t: number }
  | { type: 'end'; t: number };

let gif: ReturnType<typeof GIFEncoder> | null = null;
let w = 0;
let h = 0;
let prev: Uint8ClampedArray | null = null;
let prevT = 0;

function write(until: number) {
  if (!gif || !prev) return;
  // Whole hundredths of a second, rounded on absolute time so the total does not drift.
  const cs = Math.max(2, Math.round(until / 10) - Math.round(prevT / 10));
  const palette = quantize(prev, 256);
  const index = applyPalette(prev, palette);
  gif.writeFrame(index, w, h, { palette, delay: cs * 10, repeat: 0 });
}

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'start') {
    gif = GIFEncoder({ initialCapacity: 1 << 22 });
    w = m.w;
    h = m.h;
    prev = null;
  } else if (m.type === 'frame') {
    write(m.t);
    prev = new Uint8ClampedArray(m.data);
    prevT = m.t;
    self.postMessage({ type: 'ack' });
  } else if (m.type === 'end' && gif) {
    write(Math.max(m.t, prevT + 33));
    gif.finish();
    const bytes = gif.bytes();
    gif = null;
    prev = null;
    self.postMessage({ type: 'done', bytes }, [bytes.buffer]);
  }
};
