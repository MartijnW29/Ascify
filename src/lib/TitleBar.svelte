<script lang="ts">
  import { t } from './i18n.svelte';
  import { settings, persist, type Source } from './settings.svelte';
  import ExportMenu from './ExportMenu.svelte';
  import PresetMenu from './PresetMenu.svelte';
  import RecButton from './RecButton.svelte';
  import type { Format } from './export.svelte';

  let {
    view,
    hasInput,
    onexport,
    onrec
  }: {
    view: { w: number; h: number };
    hasInput: boolean;
    onexport: (f: Format) => void;
    onrec: () => void;
  } = $props();

  const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

  async function win(action: 'minimize' | 'toggleMaximize' | 'close') {
    if (!inTauri) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow()[action]();
  }

  const sources: Source[] = ['camera', 'image', 'video'];
</script>

<header data-tauri-drag-region>
  <span class="logo display" data-tauri-drag-region>ASCIFY</span>

  <div class="seg" role="tablist">
    {#each sources as s (s)}
      <button
        role="tab"
        aria-selected={settings.source === s}
        class:on={settings.source === s}
        onclick={() => {
          settings.source = s;
          persist();
        }}>{t(s)}</button
      >
    {/each}
  </div>

  <div class="spacer" data-tauri-drag-region></div>

  <PresetMenu />
  <ExportMenu {view} {hasInput} onpick={onexport} />
  <RecButton {hasInput} ontoggle={onrec} />

  {#if inTauri}
  <div class="win">
    <button aria-label="Minimize" onclick={() => win('minimize')}>
      <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1 5h8" stroke="currentColor" /></svg>
    </button>
    <button aria-label="Maximize" onclick={() => win('toggleMaximize')}>
      <svg width="10" height="10" viewBox="0 0 10 10"
        ><rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" /></svg
      >
    </button>
    <button class="close" aria-label="Close" onclick={() => win('close')}>
      <svg width="10" height="10" viewBox="0 0 10 10"
        ><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" /></svg
      >
    </button>
  </div>
  {/if}
</header>

<style>
  header {
    height: 42px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding-left: 14px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .logo {
    letter-spacing: 4px;
    font-weight: 700;
    font-size: 14px;
    color: var(--accent);
    text-shadow: var(--glow);
    margin-right: 6px;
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
    padding: 5px 13px;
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
  .spacer {
    flex: 1;
    align-self: stretch;
  }
  header:not(:has(.win)) {
    padding-right: 14px;
  }
  .win {
    display: flex;
    align-self: stretch;
    margin-left: 4px;
  }
  .win button {
    border: none;
    border-radius: 0;
    width: 44px;
    color: var(--text-dim);
    display: grid;
    place-items: center;
  }
  .win button:hover {
    box-shadow: none;
    background: var(--accent-soft);
    color: var(--text);
  }
  .win .close:hover {
    background: var(--live);
    color: #fff;
  }
</style>
