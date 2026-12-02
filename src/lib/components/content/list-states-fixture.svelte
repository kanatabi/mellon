<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import { SearchX } from 'lucide-svelte';
	import EmptyState from './empty-state.svelte';
	import ErrorState from './error-state.svelte';
	import LoadingState from './loading-state.svelte';

	let retries = $state(0);
</script>

<div class="flex flex-col gap-6">
	<EmptyState title="Nothing here yet" />

	<EmptyState
		icon={SearchX}
		title="No posts match these filters"
		description="Three filters are active. Clear them to see every post, or start something new."
	>
		{#snippet action()}
			<Button variant="primary" size="mobile" onclick={() => (retries += 1)}>Clear filters</Button>
		{/snippet}
	</EmptyState>

	<LoadingState label="Reading the corpus…" rows={2} />

	<LoadingState label="Reading the corpus…" hint="lumen is answering." />

	<ErrorState
		title="Couldn't reach lumen"
		description="The relay returned 503."
		retryLabel="Reload"
		onRetry={() => (retries += 1)}
	/>

	<ErrorState
		title="Couldn't reach lumen"
		description="The relay returned 503 for /admin-api/posts."
		detail="503 · x-request-id 9f3c21 · retried 2× · 14:02:11"
	/>
</div>

<p data-fixture-retries>{retries}</p>
