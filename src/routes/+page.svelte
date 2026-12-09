<script lang="ts">
  import '$lib/theme.css';
  import { onMount } from 'svelte';
  import TitleBar from '$lib/TitleBar.svelte';
  import Panel from '$lib/Panel.svelte';
  import Splash from '$lib/splash/Splash.svelte';
  import { t, i18n } from '$lib/i18n.svelte';
  import { settings, activeChars, persist, FONTS } from '$lib/settings.svelte';
  import { AsciiRenderer, sortByDensity, type RenderOptions } from '$lib/renderer';
  import { vcamState, watchVcam, pumpVcam } from '$lib/vcam.svelte';
  import ExportOverlay from '$lib/ExportOverlay.svelte';
  import { runExport, exporting, type Format } from '$lib/export.svelte';
  import { rec, recFrame, toggleRec, stopRec } from '$lib/rec.svelte';

  let canvas: HTMLCanvasElement;
  let renderer = $state.raw<AsciiRenderer>();
  let vcamRenderer = $state.raw<AsciiRenderer>(); // off-screen, feeds "Ascify Camera"
  let exportRenderer = $state.raw<AsciiRenderer>(); // off-screen, for PNG/GIF/MP4/HTML export
  let view = $state({ w: 0, h: 0 });
  let hasInput = $state(false);
  let error = $state('');
  let fps = $state(0);
  let grid = $state({ cols: 0, rows: 0 });
  let cameras = $state<MediaDeviceInfo[]>([]);
  let copied = $state(false);
  let dragging = $state(false);

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  let image = $state.raw<HTMLImageElement | null>(null);
  let imageDirty = false;
  let stream: MediaStream | null = null;
  let videoUrl = $state('');
  let fileInput: HTMLInputElement;

  const fontCss = $derived(FONTS.find((f) => f.id === settings.font)?.css ?? 'monospace');

  // Glyphs: ramp (dark to bright) or the unique characters of the user's text.
  $effect(() => {
    if (!renderer) return;
    const chars = activeChars(settings);
    const font = fontCss;
    const charset = settings.charset;
    const sorted = settings.sortByDensity;
    const fill = settings.fill;
    document.fonts.load(`48px ${font}`).then(() => {
      for (const r of [renderer, vcamRenderer, exportRenderer]) {
        if (!r) continue;
        if (charset === 'text') {
          r.setText(chars);
          r.setGlyphs([...new Set(chars.replace(/\s+/g, ' '))].join(''), font, fill);
        } else if (charset === 'custom' && sorted) {
          r.setGlyphs(sortByDensity(chars, font), font, fill);
        } else {
          r.setGlyphs(chars, font, fill);
        }
      }
    });
  });

  const camState = $derived(vcamState());

  $effect(() => {
    document.documentElement.dataset.theme = settings.appTheme;
    document.documentElement.lang = i18n.lang;
  });

  // Start or stop the camera when the source or chosen device changes.
  $effect(() => {
    const src = settings.source;
    const id = settings.cameraId;
    if (src === 'camera') startCamera(id);
    else stopCamera();
    if (src === 'video' && videoUrl) {
      video.srcObject = null;
      video.src = videoUrl;
      video.play().catch(() => {});
    }
    error = '';
  });

  // Ascify's own virtual camera is never an input: it would show itself.
  const OWN_CAMERA = /ascify/i;
  // Virtual cameras come after a real webcam when Ascify picks one itself.
  const VIRTUAL_CAMERA = /virtual|broadcast|obs|snap camera|xsplit|manycam|droidcam|ndi|camo|iriun|epoccam/i;

  async function listCameras() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'videoinput' && !OWN_CAMERA.test(d.label));
  }

  async function refreshCameras() {
    try {
      cameras = await listCameras();
    } catch {
      /* no media devices at all */
    }
  }

  let camRun = 0; // a newer start or stop makes an older start give up
  // A camera the permission probe could open while the default one was busy.
  // Kept across restarts so the automatic pick sticks with it.
  let opened = '';

  async function startCamera(deviceId: string) {
    stopCamera();
    const run = camRun;
    try {
      let list = await listCameras();
      // Before camera access is granted, browsers hide labels and ids (at most one
      // placeholder with deviceId ''), or list no cameras at all. Ask for any
      // camera first so the permission prompt shows, then list again.
      if (list.every((c) => !c.label)) {
        try {
          const probe = await navigator.mediaDevices.getUserMedia({ video: true });
          probe.getTracks().forEach((tr) => tr.stop());
        } catch (e) {
          const name = (e as DOMException)?.name;
          // refused, or really no camera: nothing else will work either
          if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') throw e;
          // the default camera is busy: try the others one by one, and use the
          // first one that opens
          for (const c of list) {
            if (!c.deviceId) continue;
            try {
              const p = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: c.deviceId } } });
              p.getTracks().forEach((tr) => tr.stop());
              opened = c.deviceId;
              break;
            } catch {
              /* busy or refused: try the next one */
            }
          }
        }
        list = await listCameras();
      }
      if (run !== camRun) return;
      cameras = list;
      if (!list.length) throw new DOMException('', 'NotFoundError');

      const manual = settings.cameraManual && list.some((c) => c.deviceId === deviceId);
      const auto =
        list.find((c) => c.deviceId === opened) ?? list.find((c) => !VIRTUAL_CAMERA.test(c.label)) ?? list[0];
      const id = manual ? deviceId : auto.deviceId;
      if (!manual) settings.cameraManual = false;
      if (id !== settings.cameraId) {
        settings.cameraId = id; // the effect above starts the camera again with this id
        persist();
        return;
      }

      const s = await navigator.mediaDevices.getUserMedia({
        // an empty id (labels still hidden) would fail as an exact constraint
        video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
        audio: false
      });
      if (run !== camRun) {
        s.getTracks().forEach((tr) => tr.stop());
        return;
      }
      stream = s;
      video.removeAttribute('src');
      video.srcObject = s;
      await video.play();
    } catch (e) {
      if (run !== camRun) return;
      console.warn(e);
      const name = (e as DOMException)?.name;
      error =
        name === 'NotFoundError' ? t('noCameraFound') : name === 'NotReadableError' ? t('cameraBusy') : t('noCamera');
      refreshCameras();
    }
  }

  function stopCamera() {
    camRun++;
    stream?.getTracks().forEach((tr) => tr.stop());
    stream = null;
    if (video.srcObject) video.srcObject = null;
  }

  // A camera plugged in or out: update the list, and restart if ours is gone.
  async function onDeviceChange() {
    await refreshCameras();
    if (settings.source === 'camera' && !cameras.some((c) => c.deviceId === settings.cameraId)) {
      startCamera(settings.cameraId);
    }
  }

  function openFile(file: File) {
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('video/')) {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      videoUrl = url;
      settings.source = 'video';
      video.srcObject = null;
      video.src = url;
      video.play().catch(() => {});
    } else if (file.type.startsWith('image/')) {
      const img = new Image();
      img.onload = () => {
        image = img;
        imageDirty = true;
      };
      img.src = url;
      settings.source = 'image';
    }
    persist();
  }

  function pickFile() {
    fileInput.accept = settings.source === 'video' ? 'video/*' : 'image/*';
    fileInput.click();
  }

  function themeColors() {
    const cs = getComputedStyle(document.documentElement);
    return { fg: cs.getPropertyValue('--accent').trim(), fg2: cs.getPropertyValue('--accent-2').trim() };
  }

  function options(): RenderOptions {
    const tc = settings.colorMode === 'theme' ? themeColors() : null;
    return {
      columns: settings.columns,
      brightness: settings.brightness,
      contrast: settings.contrast,
      gamma: settings.gamma,
      glow: settings.glow,
      invert: settings.invert,
      mirror: settings.source === 'camera' ? settings.mirror : settings.mirrorMedia,
      textMode: settings.charset === 'text',
      fill: settings.fill,
      colorMode: (['theme', 'original', 'single', 'gradient'] as const).indexOf(settings.colorMode) as 0,
      fg: tc?.fg ?? settings.fg,
      fg2: tc?.fg2 ?? settings.fg2,
      bg: settings.bg
    };
  }

  function currentDrawable() {
    if (settings.source === 'image') return image;
    return video.readyState >= 2 ? video : null;
  }

  function startExport(format: Format) {
    if (!exportRenderer || !renderer) return;
    runExport({
      format,
      scale: settings.exportScale,
      view: { ...renderer.view },
      source: settings.source,
      renderer: exportRenderer,
      options,
      current: currentDrawable,
      video,
      clipSeconds: settings.clipSeconds,
      fontId: settings.font,
      fontCss
    });
  }

  function toggleRecording() {
    if (!exportRenderer || !renderer) return;
    toggleRec(() => ({
      format: settings.recFormat,
      mic: settings.recMic,
      scale: settings.exportScale,
      view: { ...renderer!.view },
      renderer: exportRenderer!
    }));
  }

  // Esc stops a take; Ctrl+R starts or stops one.
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && rec.on) stopRec();
    else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      if (rec.on || hasInput) toggleRecording();
    }
  }

  async function copyText() {
    const el = currentDrawable();
    if (!el || !renderer) return;
    await navigator.clipboard.writeText(renderer.toText(el, options()));
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  onMount(() => {
    try {
      renderer = new AsciiRenderer(canvas);
      vcamRenderer = new AsciiRenderer(document.createElement('canvas'));
      exportRenderer = new AsciiRenderer(document.createElement('canvas'));
    } catch (e) {
      error = String(e);
      return;
    }
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    let lastSource = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const src = settings.source;
      if (src !== lastSource) {
        lastSource = src;
        imageDirty = true;
      }
      if (src === 'image') {
        if (image && imageDirty) imageDirty = !renderer!.upload(image);
      } else if (video.readyState >= 2) {
        renderer!.upload(video);
      }
      const input = src === 'image' ? !!image : video.readyState >= 2;
      if (input !== hasInput) hasInput = input;
      const o = options();
      renderer!.render(o, input);
      grid = renderer!.grid;
      const v = renderer!.view;
      if (input && (v.w !== view.w || v.h !== view.h)) view = { ...v };
      frames++;
      const now = performance.now();
      if (input) pumpVcam(vcamRenderer, currentDrawable(), o, now);
      if (rec.on) recFrame(now, currentDrawable(), o);
      if (now - last >= 500) {
        fps = Math.round((frames * 1000) / (now - last));
        frames = 0;
        last = now;
      }
    };
    loop();
    const stopVcam = watchVcam();
    navigator.mediaDevices?.addEventListener('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', onDeviceChange);
      stopVcam();
      cancelAnimationFrame(raf);
      stopCamera();
    };
  });

  const needsFile = $derived(
    (settings.source === 'image' && !image) || (settings.source === 'video' && !videoUrl)
  );
</script>

<svelte:window onkeydown={onKey} />

<div class="app">
  <TitleBar {view} {hasInput} onexport={startExport} onrec={toggleRecording} />

  <div class="main">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="stage"
      class:dragging
      ondragover={(e) => {
        e.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={(e) => {
        e.preventDefault();
        dragging = false;
        const f = e.dataTransfer?.files[0];
        if (f) openFile(f);
      }}
    >
      <canvas bind:this={canvas}></canvas>
      <span class="corner tl"></span><span class="corner tr"></span>
      <span class="corner bl"></span><span class="corner br"></span>
      <span class="hud mono">
        {settings.source === 'camera' ? 'CAM 01' : settings.source === 'image' ? 'IMG' : 'VID'}
        {#if grid.cols > 1}· {grid.cols}×{grid.rows}{/if}
      </span>

      {#if error}
        <div class="empty">
          <p>{error}</p>
          {#if settings.source === 'camera'}
            <button class="open" onclick={() => { settings.source = 'image'; pickFile(); }}>
              {t('openImage')}
            </button>
          {/if}
        </div>
      {:else if needsFile}
        <div class="empty">
          <button class="open" onclick={pickFile}>
            {settings.source === 'video' ? t('openVideo') : t('openImage')}
          </button>
          <p>{t('dropHere')}</p>
        </div>
      {:else if settings.source !== 'camera' && !exporting() && !rec.on}
        <button class="reopen" onclick={pickFile}>
          {settings.source === 'video' ? t('openVideo') : t('openImage')}
        </button>
      {/if}
      <ExportOverlay />
    </div>

    <Panel {cameras} onsnapshot={() => startExport('png')} oncopy={copyText} {copied} />
  </div>

  <footer class="mono">
    <span class="cam {camState}"><span class="dot"></span>{t(camState === 'live' ? 'camLive' : camState === 'ready' ? 'camReady' : 'camOff')}</span>
    <span>{grid.cols > 1 ? `${grid.cols}×${grid.rows} ${t('chars')}` : '—'}</span>
    <span class="push">{fps} FPS</span>
    <span>{i18n.lang.toUpperCase()}</span>
  </footer>

  <input
    bind:this={fileInput}
    type="file"
    hidden
    onchange={(e) => {
      const f = e.currentTarget.files?.[0];
      if (f) openFile(f);
      e.currentTarget.value = '';
    }}
  />
</div>

<!-- Startup animation, style chosen 08-12 (see docs/BESLUITEN.md). -->
<Splash anim="decrypt" />

<style>
  .app {
    height: 100vh;
    display: grid;
    grid-template-rows: auto 1fr auto;
  }
  .main {
    display: flex;
    min-height: 0;
  }
  .stage {
    flex: 1;
    position: relative;
    min-width: 0;
    transition: box-shadow var(--dur) var(--ease);
  }
  .stage.dragging {
    box-shadow: inset 0 0 0 1px var(--accent), inset 0 0 40px var(--accent-soft);
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
  .corner {
    position: absolute;
    width: 16px;
    height: 16px;
    border-color: var(--accent);
    opacity: 0.8;
    pointer-events: none;
  }
  .tl { top: 14px; left: 14px; border-top: 1px solid; border-left: 1px solid; }
  .tr { top: 14px; right: 14px; border-top: 1px solid; border-right: 1px solid; }
  .bl { bottom: 14px; left: 14px; border-bottom: 1px solid; border-left: 1px solid; }
  .br { bottom: 14px; right: 14px; border-bottom: 1px solid; border-right: 1px solid; }
  .hud {
    position: absolute;
    top: 16px;
    left: 40px;
    font-size: 11px;
    color: color-mix(in srgb, var(--accent) 65%, transparent);
    letter-spacing: 1px;
    pointer-events: none;
  }
  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    color: var(--text-faint);
    text-align: center;
    padding: 2rem;
  }
  .open {
    padding: 9px 20px;
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .reopen {
    position: absolute;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--panel) 85%, transparent);
    opacity: 0;
    transition: opacity var(--dur) var(--ease);
  }
  .stage:hover .reopen {
    opacity: 1;
  }
  footer {
    height: 28px;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 14px;
    background: var(--panel);
    border-top: 1px solid var(--line);
    font-size: 11px;
    color: var(--text-faint);
  }
  .cam {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    border: 1px solid var(--text-faint);
    transition: background var(--dur) var(--ease), border-color var(--dur) var(--ease);
  }
  .cam.ready .dot {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .cam.live {
    color: var(--text-dim);
  }
  .cam.live .dot {
    border-color: var(--live);
    background: var(--live);
    box-shadow: var(--glow-live);
    animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse {
    50% { opacity: 0.45; }
  }
  .push {
    margin-left: auto;
  }
</style>
