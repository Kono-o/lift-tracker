<script lang="ts">
  import { page } from '$app/state';
  import Failure from '$lib/components/Failure.svelte';
</script>

<Failure message={page.status === 404 ? 'There is no page here.' : page.error?.message ?? 'Something went wrong.'} missing={page.status === 404} />
