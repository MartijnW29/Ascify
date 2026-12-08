<script lang="ts">
  let {
    label,
    value = $bindable(),
    min,
    max,
    step = 1,
    format = (v: number) => String(v),
    onchange
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    format?: (v: number) => string;
    onchange?: () => void;
  } = $props();

  const pct = $derived(((value - min) / (max - min)) * 100);

  let editing = $state(false);
  let draft = $state('');

  function startEdit() {
    draft = String(value);
    editing = true;
  }

  /** Typed value: clamped to the slider range and snapped to its step. */
  function commit() {
    if (!editing) return;
    editing = false;
    const n = Number(draft.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const snapped = Math.round((n - min) / step) * step + min;
    const next = Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
    if (next !== value) {
      value = next;
      onchange?.();
    }
  }

  function focus(el: HTMLInputElement) {
    el.focus();
    el.select();
  }
</script>

<div class="slider">
  <span class="row">
    <span>{label}</span>
    {#if editing}
      <input
        class="num mono"
        type="text"
        inputmode="decimal"
        aria-label={label}
        bind:value={draft}
        use:focus
        onblur={commit}
        onkeydown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') editing = false;
        }}
      />
    {:else}
      <button class="val mono" title="{min}–{max}" onclick={startEdit}>{format(value)}</button>
    {/if}
  </span>
  <input
    type="range"
    aria-label={label}
    {min}
    {max}
    {step}
    bind:value
    oninput={onchange}
    style="--p:{pct}%"
  />
</div>

<style>
  .slider {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    color: var(--text-dim);
    font-size: 12px;
  }
  .val,
  .num {
    font-weight: 400;
    color: var(--text);
    font-size: 11px;
    line-height: 16px;
    height: 18px;
    padding: 0 5px;
    margin: -1px -5px -1px 0;
    border: 1px solid transparent;
    border-radius: calc(var(--radius) - 2px);
    background: none;
  }
  .val {
    cursor: text;
  }
  .val:hover {
    border-color: var(--line);
    box-shadow: none;
  }
  .num {
    width: 7ch;
    text-align: right;
    border-color: var(--accent);
    background: var(--accent-soft);
    outline: none;
  }
  input[type='range'] {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 14px;
    background: transparent;
    margin: 0;
    cursor: pointer;
  }
  input::-webkit-slider-runnable-track {
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(
      90deg,
      var(--accent) 0 var(--p),
      var(--line) var(--p) 100%
    );
    box-shadow: 0 0 6px color-mix(in srgb, var(--accent) 35%, transparent);
  }
  input::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 11px;
    height: 11px;
    margin-top: -4px;
    border-radius: 50%;
    background: var(--accent-2);
    box-shadow: var(--glow);
    transition: transform var(--dur) var(--ease);
  }
  input:hover::-webkit-slider-thumb,
  input:active::-webkit-slider-thumb {
    transform: scale(1.25);
  }
  input:focus-visible {
    outline: none;
  }
  input:focus-visible::-webkit-slider-thumb {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }
</style>
