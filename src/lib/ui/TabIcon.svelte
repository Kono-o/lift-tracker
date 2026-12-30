<script lang="ts">
  let { name }: { name:'today'|'plan'|'progress'|'you' } = $props();
</script>
<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name==='today'}
    <g transform="rotate(-36 12 12)">
      <path d="M7 12h10M2 12h1m18 0h1"/>
      <rect x="3.5" y="5.5" width="3.5" height="13" rx="1.4"/>
      <rect x="17" y="5.5" width="3.5" height="13" rx="1.4"/>
    </g>
  {:else if name==='plan'}
    <rect x="3" y="4.8" width="18" height="16" rx="4"/>
    <path d="M7.5 3v4m9-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>
  {:else if name==='progress'}
    <path d="M3 4v13a4 4 0 0 0 4 4h14M7 15l4-5 4 3 6-8M16 5h5v5"/>
  {:else}
    <circle cx="12" cy="7.5" r="4.3"/><path d="M4 20c.2-3.5 3.6-5.5 8-5.5s7.8 2 8 5.5"/>
  {/if}
</svg>
