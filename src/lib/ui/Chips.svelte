<script lang="ts" generics="T extends string">
  let {
    options,
    value = $bindable(),
    onchange,
    label
  }: {
    options: { id: T; label: string }[];
    value: T;
    onchange?: (v: T) => void;
    label?: string;
  } = $props();
</script>

<div class="wrap">
  {#if label}<span class="lbl">{label}</span>{/if}
  <div class="chips" role="radiogroup" aria-label={label}>
    {#each options as o (o.id)}
      <button
        role="radio"
        aria-checked={value === o.id}
        class:on={value === o.id}
        onclick={() => {
          value = o.id;
          onchange?.(o.id);
        }}>{o.label}</button
      >
    {/each}
  </div>
</div>

<style>
  .wrap {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .lbl {
    color: var(--text-dim);
    font-size: 12px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  button {
    padding: 3px 9px;
    font-size: 11.5px;
    color: var(--text-dim);
  }
  button.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }
</style>
