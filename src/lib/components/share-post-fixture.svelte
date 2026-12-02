<!-- Fixture: the share card over a real-shaped post URL. The card is the
     popover BODY — position and trigger are the shell's, so the fixture
     mounts it bare (and once with a close door, exercising onclose). -->
<script lang="ts">
	import SharePostCard from './SharePostCard.svelte';

	let closes = $state(0);
</script>

<h2>card</h2>
<div data-share="bare">
	<SharePostCard
		title="On keeping a private ledger"
		url="https://gofar.id/posts/on-keeping-a-private-ledger"
	/>
</div>

<h2>card closable</h2>
<div data-share="closable">
	<SharePostCard
		title="On keeping a private ledger"
		url="https://gofar.id/posts/on-keeping-a-private-ledger"
		onclose={() => (closes += 1)}
	/>
	<span data-closes>{closes}</span>
</div>
