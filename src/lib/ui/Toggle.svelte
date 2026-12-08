<script lang="ts">
  let {
    label,
    checked = $bindable(),
    onchange
  }: { label: string; checked: boolean; onchange?: () => void } = $props();
</script>

<button
  class="toggle"
  role="switch"
  aria-checked={checked}
  onclick={() => {
    checked = !checked;
    onchange?.();
  }}
>
  <span>{label}</span>
  <span class="track" class:on={checked}><span class="dot"></span></span>
</button>

<style>
  .toggle {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border: none;
    padding: 0;
    color: var(--text-dim);
    font-size: 12px;
    width: 100%;
  }
  .toggle:hover {
    box-shadow: none;
    color: var(--text);
  }
  .track {
    width: 26px;
    height: 14px;
    border-radius: 7px;
    border: 1px solid var(--line-strong);
    position: relative;
    transition: all var(--dur) var(--ease);
  }
  .dot {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--text-faint);
    transition: all var(--dur) var(--ease);
  }
  .on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .on .dot {
    left: 14px;
    background: var(--accent-2);
    box-shadow: var(--glow);
  }
</style>
