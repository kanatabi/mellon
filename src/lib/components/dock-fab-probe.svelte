<script lang="ts">
	import { registerDockFab } from '#lib/dock-fab.svelte.ts';

	registerDockFab({ id: 'probe.action', label: 'Probe action', onclick: () => {} }, () => true);
</script>

<span>registering page</span>
