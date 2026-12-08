<script lang="ts">
  import type { Snippet } from 'svelte';
  import { slide } from 'svelte/transition';

  let { title, open = $bindable(), children }: { title: string; open: boolean; children: Snippet } =
    $props();
</script>

<section class:open>
  <button class="head" onclick={() => (open = !open)} aria-expanded={open}>
    <span class="display">{title.toUpperCase()}</span>
    <span class="chev mono" aria-hidden="true">{open ? '−' : '+'}</span>
  </button>
  {#if open}
    <div class="body" transition:slide={{ duration: 180 }}>
      {@render children()}
    </div>
  {/if}
</section>

<style>
  section {
    border-bottom: 1px solid var(--line);
  }
  .head {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border: none;
    border-radius: 0;
    padding: 12px 14px;
    color: var(--text-dim);
    letter-spacing: 2px;
    font-size: 11px;
  }
  .head:hover {
    box-shadow: none;
    color: var(--accent);
  }
  .open .head {
    color: var(--accent);
    text-shadow: 0 0 6px color-mix(in srgb, var(--accent) 50%, transparent);
  }
  .chev {
    font-size: 13px;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 2px 14px 16px;
  }
</style>
