/**
 * "Ascify Camera": the virtual camera Teams and other apps can pick.
 * The camera driver (vcam/) runs inside Windows; frames reach it through shared memory
 * via the Rust commands in src-tauri/src/vcam.rs. Frames are only rendered and sent
 * while an app is actually showing the camera.
 */
import { invoke } from '@tauri-apps/api/core';
import type { AsciiRenderer, RenderOptions } from './renderer';

interface Link {
  consumers: number;
  outW: number;
  outH: number;
}
interface Status extends Link {
  installed: boolean;
  height: number;
}

export const vcam = $state({
  available: '__TAURI_INTERNALS__' in window, // false in a plain browser preview
  installed: false,
  height: 720,
  consumers: 0,
  outW: 0,
  outH: 0,
  busy: '' as '' | 'install' | 'uninstall',
  error: '' as '' | 'cancelled' | 'failed'
});

export function vcamState(): 'off' | 'ready' | 'live' {
  if (!vcam.installed) return 'off';
  return vcam.consumers > 0 ? 'live' : 'ready';
}

async function refresh() {
  if (!vcam.available || vcam.busy) return;
  try {
    const s = await invoke<Status>('vcam_status');
    Object.assign(vcam, s);
  } catch (e) {
    console.warn('vcam_status', e);
  }
}

/** Polls the camera status; returns a stop function. */
export function watchVcam(): () => void {
  if (!vcam.available) return () => {};
  refresh();
  const timer = setInterval(refresh, 1000);
  return () => clearInterval(timer);
}

async function run(kind: 'install' | 'uninstall') {
  vcam.busy = kind;
  vcam.error = '';
  try {
    await invoke(kind === 'install' ? 'vcam_install' : 'vcam_uninstall');
  } catch (e) {
    vcam.error = String(e) === 'cancelled' ? 'cancelled' : 'failed';
    console.warn(kind, e);
  } finally {
    vcam.busy = '';
    await refresh();
  }
}

export const installVcam = () => run('install');
export const uninstallVcam = () => run('uninstall');

export async function setVcamResolution(height: number) {
  vcam.height = height;
  try {
    await invoke('vcam_set_resolution', { height });
  } catch (e) {
    console.warn('vcam_set_resolution', e);
  }
}

const FRAME_MS = 1000 / 30;
let inFlight = false;
let lastSend = 0;
let buf: Uint8Array | null = null;

/** Called every animation frame. Renders and sends a frame when one is due. */
export function pumpVcam(
  r: AsciiRenderer | undefined,
  el: HTMLVideoElement | HTMLImageElement | null,
  o: RenderOptions,
  now: number
) {
  if (!r || !el || inFlight || vcamState() !== 'live' || now - lastSend < FRAME_MS) return;
  const h = vcam.outH || vcam.height;
  const w = vcam.outW || Math.round((h * 16) / 9);
  const size = 8 + w * h * 4;
  if (buf?.length !== size) buf = new Uint8Array(size);

  if (!r.upload(el)) return;
  r.render({ ...o, mirror: false }, true, { w, h }); // never mirrored for other people
  const head = new DataView(buf.buffer);
  head.setUint32(0, w, true);
  head.setUint32(4, h, true);
  r.readPixels(buf, 8);

  inFlight = true;
  lastSend = now;
  invoke<Link>('vcam_frame', buf)
    .then((l) => Object.assign(vcam, l))
    .catch((e) => console.warn('vcam_frame', e))
    .finally(() => (inFlight = false));
}
