<script lang="ts">
  import Notice from './Notice.svelte';
  /** Tells someone that a page without a save button did save. */
  let { of }: { of: { error: string; state: string; flush: () => Promise<void> } } = $props();
</script>
<p class="small" role="status" style="min-height:1.4em">{of.error ? '' : of.state === 'saving' ? 'Saving…' : of.state === 'saved' ? 'Saved' : 'Changes save by themselves.'}</p>
<Notice text={of.error} retry={() => void of.flush()} />
