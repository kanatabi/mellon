<!-- Test probe: publishes the page-owned topbar child labels through the REAL
	(app) shell context, exactly as the Tasks/Finance pages do. -->
<script lang="ts">
	import { registerTopbarContext } from '#lib/topbar-context.svelte.ts';

	let { child }: { child: string[] } = $props();

	registerTopbarContext(() => child);
</script>

<!-- nothing to paint -->
