<script lang="ts">
  import { t } from './i18n.svelte';
  import { settings, persist } from './settings.svelte';
  import { exporting } from './export.svelte';
  import { rec } from './rec.svelte';

  let { hasInput, ontoggle }: { hasInput: boolean; ontoggle: () => void } = $props();

  let open = $state(false);
  let root: HTMLDivElement;
  const formats = ['mp4', 'gif'] as const;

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
  <div class="pair" class:live={rec.on}>
    <button
      class="rec mono"
      disabled={rec.busy || (!rec.on && (!hasInput || exporting()))}
      title={rec.on ? t('recStop') : t('recStart')}
      onclick={() => {
        open = false;
        ontoggle();
      }}
    >
      <span class="dot"></span>{t('rec')}
      {#if !rec.on}<span class="fmt">{settings.recFormat.toUpperCase()}</span>{/if}
    </button>
    <button
      class="caret mono"
      aria-label={t('recFormat')}
      aria-expanded={open}
      disabled={rec.on || rec.busy}
      onclick={() => (open = !open)}>▾</button
    >
  </div>

  {#if open}
    <div class="menu" role="menu">
      <span class="lbl">{t('recFormat')}</span>
      {#each formats as f (f)}
        <button
          class="item"
          class:on={settings.recFormat === f}
          role="menuitemradio"
          aria-checked={settings.recFormat === f}
          onclick={() => {
            settings.recFormat = f;
            persist();
            open = false;
          }}
        >
          <span class="ext mono">{f.toUpperCase()}</span>
          <span class="name">{t(f === 'mp4' ? 'fmtMp4' : 'fmtGif')}</span>
          <span class="check mono">{settings.recFormat === f ? '●' : ''}</span>
        </button>
      {/each}
      <label class="mic">
        <input
          type="checkbox"
          bind:checked={settings.recMic}
          disabled={settings.recFormat !== 'mp4'}
          onchange={persist}
        />
        <span>{t('recMic')}</span>
      </label>
    </div>
  {/if}
</div>

<style>
  .wrap {
    position: relative;
  }
  .pair {
    display: flex;
  }
  .pair button {
    color: var(--live);
    border-color: color-mix(in srgb, var(--live) 60%, transparent);
  }
  .rec {
    display: flex;
    align-items: center;
    gap: 7px;
    letter-spacing: 1px;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }
  .caret {
    border-left: none;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    padding: 0 7px;
    font-size: 10px;
  }
  .pair button:hover:not(:disabled) {
    border-color: var(--live);
    box-shadow: var(--glow-live);
  }
  .pair button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .pair.live .rec {
    background: color-mix(in srgb, var(--live) 16%, transparent);
    border-color: var(--live);
    box-shadow: var(--glow-live);
  }
  .fmt {
    font-size: 10px;
    opacity: 0.6;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--live);
  }
  .pair.live .dot {
    animation: blink 1s steps(2) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.2;
    }
  }
  .menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 30;
    width: 220px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    box-shadow:
      0 14px 40px rgb(0 0 0 / 0.55),
      0 0 24px color-mix(in srgb, var(--live) 12%, transparent);
    animation: drop 140ms var(--ease);
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  .lbl {
    font-size: 12px;
    color: var(--text-dim);
    padding: 6px 8px 8px;
  }
  .item {
    display: grid;
    grid-template-columns: 40px 1fr auto;
    align-items: center;
    gap: 8px;
    text-align: left;
    border: 1px solid transparent;
    background: none;
    padding: 7px 8px;
  }
  .item:hover {
    border-color: color-mix(in srgb, var(--live) 40%, transparent);
    box-shadow: none;
  }
  .ext {
    font-size: 11px;
    letter-spacing: 1px;
    color: var(--live);
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .check {
    font-size: 8px;
    color: var(--live);
  }
  .mic {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
    padding: 10px 8px 6px;
    border-top: 1px solid var(--line);
    font-size: 12px;
    color: var(--text-dim);
    cursor: pointer;
  }
  .mic input {
    accent-color: var(--live);
  }
  .mic:has(input:disabled) {
    opacity: 0.4;
    cursor: default;
  }
</style>
