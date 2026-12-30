<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, about = '', href = '', more = 'See all', action, children }: { title: string; about?: string; href?: string; more?: string; action?: Snippet; children: Snippet } = $props();
</script>
<section class="stack" style="gap:8px" aria-label={title}>
  <div class="row between heading"><h2>{title}</h2>{#if href}<a class="link small b"  {href} aria-label={`${more}: ${title}`}>{more}</a>{/if}{@render action?.()}</div>
  {#if about}<p class="small" style="padding-inline:2px;margin-top:-4px">{about}</p>{/if}
  {@render children()}
</section>
<style>
  .heading { padding-inline:1px; min-height:26px; }
  .heading h2 { font:600 1.38rem/1.12 var(--display); letter-spacing:-.012em; color:var(--fg); }
  .heading a { min-height:40px; margin-block:-7px; color:var(--h5); }
</style>
