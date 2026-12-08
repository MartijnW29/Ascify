<script lang="ts">
  import { t, type Key } from './i18n.svelte';
  import { settings, persist } from './settings.svelte';
  import { FORMATS, ANIMATED, outputSize, exporting, type Format } from './export.svelte';
  import { rec } from './rec.svelte';

  let {
    view,
    hasInput,
    onpick
  }: { view: { w: number; h: number }; hasInput: boolean; onpick: (f: Format) => void } = $props();

  let open = $state(false);
  let root: HTMLDivElement;

  const NAME: Record<Format, Key> = {
    png: 'fmtPng',
    txt: 'fmtTxt',
    html: 'fmtHtml',
    gif: 'fmtGif',
    mp4: 'fmtMp4'
  };
  const scales = [1, 2, 4] as const;
  const clips = [3, 5, 10] as const;

  function detail(f: Format): string {
    if (f === 'txt' || f === 'html') return '';
    if (!view.w) return '';
    const s = outputSize(view, settings.exportScale, f);
    return `${s.w}×${s.h}`;
  }

  const disabled = (f: Format) => !hasInput || (ANIMATED.includes(f) && settings.source === 'image');

  function pick(f: Format) {
    if (disabled(f)) return;
    open = false;
    onpick(f);
  }

  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.contains(e.target as Node)) open = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key);
    };
  });
</script>

<div class="wrap" bind:this={root}>
  <button class="act" class:on={open} disabled={exporting() || rec.on || rec.busy} aria-expanded={open} onclick={() => (open = !open)}>
    {t('export')} <span class="mono caret">▾</span>
  </button>

  {#if open}
    <div class="menu" role="menu">
      <span class="corner tl"></span><span class="corner br"></span>

      <div class="row head">
        <span class="lbl">{t('exportSize')}</span>
        <div class="seg">
          {#each scales as s (s)}
            <button
              class="mono"
              class:on={settings.exportScale === s}
              onclick={() => {
                settings.exportScale = s;
                persist();
              }}>{s}×</button
            >
          {/each}
        </div>
      </div>

      <div class="items">
        {#each FORMATS as f, i (f)}
          {#if i === 3}<div class="sep"></div>{/if}
          <button class="item" role="menuitem" disabled={disabled(f)} onclick={() => pick(f)}>
            <span class="ext mono">{f.toUpperCase()}</span>
            <span class="name">{t(NAME[f])}</span>
            <span class="detail mono">
              {#if ANIMATED.includes(f) && settings.source === 'image'}
                —
              {:else if ANIMATED.includes(f) && settings.source === 'video'}
                {t('wholeVideo')}
              {:else if ANIMATED.includes(f) && settings.source === 'camera'}
                {settings.clipSeconds}s
              {:else}
                {detail(f)}
              {/if}
            </span>
          </button>
        {/each}
      </div>

      {#if settings.source === 'camera'}
        <div class="row foot">
          <span class="lbl">{t('clipLength')}</span>
          <div class="seg">
            {#each clips as c (c)}
              <button
                class="mono"
                class:on={settings.clipSeconds === c}
                onclick={() => {
                  settings.clipSeconds = c;
                  persist();
                }}>{c}s</button
              >
            {/each}
          </div>
        </div>
      {:else if settings.source === 'image'}
        <div class="row foot"><small>GIF · MP4: {t('needsMotion').toLowerCase()}</small></div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .wrap {
    position: relative;
  }
  .act {
    color: var(--text);
  }
  .act.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }
  .caret {
    font-size: 10px;
    opacity: 0.7;
  }
  .act:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 30;
    width: 280px;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    box-shadow:
      0 14px 40px rgb(0 0 0 / 0.55),
      0 0 0 1px rgb(0 0 0 / 0.3),
      0 0 24px var(--accent-soft);
    padding: 6px;
    animation: drop 140ms var(--ease);
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  .corner {
    position: absolute;
    width: 9px;
    height: 9px;
    border-color: var(--accent);
    pointer-events: none;
  }
  .tl {
    top: -1px;
    left: -1px;
    border-top: 1px solid;
    border-left: 1px solid;
  }
  .br {
    bottom: -1px;
    right: -1px;
    border-bottom: 1px solid;
    border-right: 1px solid;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
  }
  .head {
    border-bottom: 1px solid var(--line);
    padding-bottom: 10px;
    margin-bottom: 4px;
  }
  .foot {
    border-top: 1px solid var(--line);
    padding-top: 10px;
    margin-top: 4px;
  }
  .lbl {
    font-size: 12px;
    color: var(--text-dim);
  }
  small {
    font-size: 11px;
    color: var(--text-faint);
  }
  .seg {
    display: flex;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    padding: 3px 10px;
    font-size: 11px;
    color: var(--text-faint);
  }
  .seg button:hover {
    box-shadow: none;
    color: var(--text);
  }
  .seg button.on {
    color: var(--accent);
    background: var(--accent-soft);
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .items {
    display: flex;
    flex-direction: column;
  }
  .sep {
    height: 1px;
    background: var(--line);
    margin: 4px 8px;
  }
  .item {
    display: grid;
    grid-template-columns: 44px 1fr auto;
    align-items: center;
    gap: 8px;
    text-align: left;
    border: 1px solid transparent;
    padding: 7px 8px;
    background: none;
  }
  .item:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: var(--accent-soft);
    box-shadow: none;
  }
  .item:hover:not(:disabled) .ext {
    text-shadow: var(--glow);
  }
  .item:disabled {
    opacity: 0.38;
    cursor: default;
  }
  .ext {
    font-size: 11px;
    letter-spacing: 1px;
    color: var(--accent);
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .detail {
    font-size: 10.5px;
    color: var(--text-faint);
  }
</style>
