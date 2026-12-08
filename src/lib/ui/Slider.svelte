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
</script>

<label class="slider">
  <span class="row">
    <span>{label}</span>
    <b class="mono">{format(value)}</b>
  </span>
  <input
    type="range"
    {min}
    {max}
    {step}
    bind:value
    oninput={onchange}
    style="--p:{pct}%"
  />
</label>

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
  b {
    font-weight: 400;
    color: var(--text);
    font-size: 11px;
  }
  input {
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
