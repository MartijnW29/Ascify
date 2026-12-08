<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import { drawFrame, DURATION, W, H } from './anims';

  let { anim = 'decrypt', ondone }: { anim?: string; ondone?: () => void } = $props();

  const HOLD = 0.35;
  let canvasEl: HTMLCanvasElement | undefined = $state();
  let visible = $state(true);

  function finish() {
    if (!visible) return;
    visible = false;
    ondone?.();
  }

  onMount(() => {
    const canvas = canvasEl!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    // Read colours lazily: the page sets data-theme in an effect that runs after this mount.
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      return {
      bg: cs.getPropertyValue('--bg').trim(),
      accent: cs.getPropertyValue('--accent').trim(),
      accent2: cs.getPropertyValue('--accent-2').trim(),
      live: cs.getPropertyValue('--live').trim()
      };
    };
    let colors: ReturnType<typeof readColors> | null = null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const cssW = Math.min(560, innerWidth * 0.55);
    canvas.style.width = `${cssW}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(((cssW * H * 1.65) / W) * dpr);

    let start = 0;
    let raf = 0;
    const loop = (now: number) => {
      colors ??= readColors();
      start ||= now;
      const T = (now - start) / 1000;
      drawFrame(canvas, anim, Math.min(T, DURATION + 0.2), colors);
      if (T >= DURATION + HOLD) finish();
      else raf = requestAnimationFrame(loop);
    };
    document.fonts.load("500 20px 'IBM Plex Mono'").finally(() => (raf = requestAnimationFrame(loop)));

    const skip = () => finish();
    addEventListener('keydown', skip);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('keydown', skip);
    };
  });
</script>

{#if visible}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="splash" out:fade={{ duration: 260 }} onclick={finish}>
    <canvas bind:this={canvasEl} aria-label="ASCIFY"></canvas>
  </div>
{/if}

<style>
  .splash {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    background: var(--bg);
    cursor: pointer;
  }
</style>
