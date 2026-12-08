<script lang="ts">
  import { t, i18n } from './i18n.svelte';
  import { settings, persist } from './settings.svelte';
  import { PRESETS, applyPreset, activePreset, type Preset } from './presets';

  let open = $state(false);
  let root: HTMLDivElement;
  const active = $derived(activePreset(settings));

  function pick(p: Preset) {
    applyPreset(settings, p);
    persist();
    open = false;
  }

  /** Swatch colors: what the look roughly shows. Theme mode uses the app's accent. */
  function swatch(p: Preset) {
    const l = p.look;
    if (l.colorMode === 'original') return 'linear-gradient(90deg,#ff5d5d,#ffd23d,#3dff8f,#3dc8ff,#c43dff)';
    if (l.colorMode === 'theme') return 'linear-gradient(90deg,var(--accent),var(--accent-2))';
    if (l.colorMode === 'single') return l.fg;
    return `linear-gradient(90deg,${l.fg},${l.fg2})`;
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
  <button class="act" class:on={open} aria-expanded={open} onclick={() => (open = !open)}>
    {t('presets')} <span class="mono caret">▾</span>
  </button>

  {#if open}
    <div class="menu" role="menu">
      <span class="corner tl"></span><span class="corner br"></span>
      <span class="lbl">{t('presetsHint')}</span>
      <div class="grid">
        {#each PRESETS as p (p.id)}
          <button class="item" class:on={active === p.id} role="menuitemradio" aria-checked={active === p.id} onclick={() => pick(p)}>
            <span class="sw" style="background:{p.look.bg}">
              <span class="glyph mono" style="background:{swatch(p)};-webkit-background-clip:text;background-clip:text"
                >{p.look.charset === 'blocks' ? '▓▒░' : '@#*'}</span
              >
            </span>
            <span class="txt">
              <span class="name">{p.name[i18n.lang]}</span>
              <span class="desc">{p.desc[i18n.lang]}</span>
            </span>
          </button>
        {/each}
      </div>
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
  .menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 30;
    width: 420px;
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
  .lbl {
    display: block;
    font-size: 12px;
    color: var(--text-dim);
    padding: 6px 8px 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    border: 1px solid transparent;
    background: none;
    padding: 7px;
  }
  .item:hover {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: var(--accent-soft);
    box-shadow: none;
  }
  .item.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .sw {
    flex: none;
    width: 46px;
    height: 32px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: calc(var(--radius) - 1px);
  }
  .glyph {
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 1px;
    color: transparent;
  }
  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .desc {
    font-size: 11px;
    color: var(--text-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
