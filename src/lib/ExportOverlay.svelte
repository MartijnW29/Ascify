<script lang="ts">
  import { t } from './i18n.svelte';
  import { settings } from './settings.svelte';
  import { exp, revealSaved } from './export.svelte';
  import { rec, stopRec } from './rec.svelte';

  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // Toast after an export: stays a few seconds, longer on hover.
  let toast = $state<'' | 'saved' | 'error'>('');
  let hover = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wasBusy = false;

  $effect(() => {
    const busy = exp.phase !== '';
    if (wasBusy && !busy) {
      toast = exp.error ? 'error' : exp.saved ? 'saved' : '';
      clearTimeout(timer);
      if (toast) schedule();
    }
    if (busy) toast = '';
    wasBusy = busy;
  });

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (hover) schedule();
      else toast = '';
    }, 4500);
  }

  const pct = $derived(exp.total ? Math.round((exp.done / exp.total) * 100) : 0);
  const fileName = $derived(exp.saved.split(/[\\/]/).pop() ?? '');
</script>

{#if rec.on}
  <div class="rec mono">
    <span class="dot"></span>REC
    <span class="time">{clock(rec.seconds)}</span>
    <span class="tag">{rec.format.toUpperCase()}{#if rec.mic && !rec.noMic} · MIC{/if}</span>
    <button class="stop" aria-label={t('recStop')} title={t('recStop')} onclick={stopRec}><span></span></button>
  </div>
{:else if exp.phase === 'countdown'}
  <div class="veil">
    <div class="count display">{exp.countdown}</div>
    <div class="sub mono">{t('getReady').toUpperCase()}</div>
    <button class="cancel" onclick={() => (exp.cancel = true)}>{t('cancel')}</button>
  </div>
{:else if exp.phase === 'capture'}
  <div class="rec mono">
    <span class="dot"></span>{t('recording').toUpperCase()}
    <span class="time">{exp.captured.toFixed(1)} / {settings.clipSeconds.toFixed(1)} s</span>
    <span class="bar live"><span style="width:{(exp.captured / settings.clipSeconds) * 100}%"></span></span>
    <button class="x" aria-label={t('cancel')} onclick={() => (exp.cancel = true)}>✕</button>
  </div>
{:else if exp.phase === 'encode' || (exp.phase === 'save' && (exp.total || exp.kind === 'rec'))}
  <div class="veil">
    <div class="card">
      <div class="line">
        <span class="mono fmt">{exp.kind === 'rec' ? rec.format.toUpperCase() : exp.format.toUpperCase()}</span>
        <span>{exp.phase === 'save' ? t('saving') : t('converting')}</span>
        {#if exp.total}<span class="mono num">{pct}%</span>{/if}
      </div>
      <span class="bar" class:indef={!exp.total}><span style="width:{exp.total ? pct : 35}%"></span></span>
      {#if exp.total}<div class="line foot">
        <span class="mono frames">{exp.done} / {exp.total}</span>
        <button class="cancel" disabled={exp.phase === 'save'} onclick={() => (exp.cancel = true)}>{t('cancel')}</button>
      </div>{/if}
    </div>
  </div>
{/if}

{#if toast}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="toast"
    class:error={toast === 'error'}
    onpointerenter={() => (hover = true)}
    onpointerleave={() => (hover = false)}
  >
    {#if toast === 'saved'}
      <span class="mono ok">✓ {t('saved').toUpperCase()}</span>
      <span class="file mono" title={exp.saved}>{fileName}</span>
      {#if exp.saved.includes('\\') || exp.saved.includes('/')}
        <button onclick={revealSaved}>{t('showInFolder')}</button>
      {/if}
    {:else}
      <span class="mono">{t(exp.kind === 'rec' ? 'recFailed' : 'exportFailed').toUpperCase()}</span>
      <span class="file" title={exp.error}>{exp.error}</span>
    {/if}
    <button class="x" aria-label="Close" onclick={() => (toast = '')}>✕</button>
  </div>
{/if}

<style>
  .veil {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    background: color-mix(in srgb, var(--bg) 62%, transparent);
    backdrop-filter: blur(2px);
    animation: fade 160ms var(--ease);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .count {
    font-size: 120px;
    line-height: 1;
    font-weight: 700;
    color: var(--accent);
    text-shadow:
      0 0 18px var(--accent),
      0 0 48px color-mix(in srgb, var(--accent) 50%, transparent);
    animation: beat 1s var(--ease) infinite;
  }
  @keyframes beat {
    0% {
      transform: scale(1.18);
      opacity: 0.3;
    }
    25% {
      transform: scale(1);
      opacity: 1;
    }
  }
  .sub {
    font-size: 11px;
    letter-spacing: 3px;
    color: var(--text-dim);
  }
  .cancel {
    margin-top: 6px;
    color: var(--text-dim);
  }
  .card {
    width: min(360px, 80%);
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-shadow:
      0 14px 40px rgb(0 0 0 / 0.5),
      0 0 24px var(--accent-soft);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }
  .fmt {
    color: var(--accent);
    font-size: 11px;
    letter-spacing: 1px;
    text-shadow: var(--glow);
  }
  .num {
    margin-left: auto;
    color: var(--accent);
  }
  .foot {
    justify-content: space-between;
  }
  .frames {
    font-size: 11px;
    color: var(--text-faint);
  }
  .foot .cancel {
    margin: 0;
  }
  .bar {
    display: block;
    height: 3px;
    background: var(--line);
    border-radius: 2px;
    overflow: hidden;
  }
  .bar > span {
    display: block;
    height: 100%;
    background: var(--accent);
    box-shadow: 0 0 8px var(--accent);
    transition: width 120ms linear;
  }
  .bar.live > span {
    background: var(--live);
    box-shadow: 0 0 8px var(--live);
  }
  .rec {
    position: absolute;
    top: 12px;
    right: 14px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 6px 12px;
    font-size: 11px;
    letter-spacing: 1px;
    color: var(--live);
    background: color-mix(in srgb, var(--panel) 88%, transparent);
    border: 1px solid color-mix(in srgb, var(--live) 55%, transparent);
    border-radius: var(--radius);
    box-shadow: var(--glow-live);
  }
  .rec .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--live);
    animation: blink 1s steps(2) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.2;
    }
  }
  .rec .time {
    color: var(--text-dim);
  }
  .rec .bar {
    width: 80px;
  }
  .rec .tag {
    color: var(--text-faint);
    font-size: 10px;
  }
  .stop {
    width: 22px;
    height: 22px;
    padding: 0;
    display: grid;
    place-items: center;
    border-color: color-mix(in srgb, var(--live) 55%, transparent);
  }
  .stop span {
    width: 8px;
    height: 8px;
    border-radius: 1px;
    background: var(--live);
  }
  .stop:hover {
    border-color: var(--live);
    box-shadow: var(--glow-live);
  }
  .bar.indef > span {
    animation: slide 1.1s var(--ease) infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(290%);
    }
  }
  .x {
    border: none;
    background: none;
    padding: 2px 6px;
    color: var(--text-faint);
    font-size: 11px;
  }
  .x:hover {
    color: var(--text);
    box-shadow: none;
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: calc(100% - 40px);
    padding: 7px 8px 7px 14px;
    font-size: 12px;
    background: var(--panel);
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: var(--radius);
    box-shadow:
      0 10px 30px rgb(0 0 0 / 0.5),
      0 0 18px var(--accent-soft);
    animation: rise 180ms var(--ease);
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate(-50%, 6px);
    }
  }
  .toast.error {
    border-color: color-mix(in srgb, var(--live) 55%, transparent);
    color: var(--live);
  }
  .ok {
    color: var(--accent);
    font-size: 11px;
    letter-spacing: 1px;
    text-shadow: var(--glow);
  }
  .file {
    color: var(--text-dim);
    font-size: 11.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .toast button:not(.x) {
    padding: 3px 10px;
    font-size: 11.5px;
    white-space: nowrap;
  }
</style>
