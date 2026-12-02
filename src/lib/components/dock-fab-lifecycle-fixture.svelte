<!-- Test fixture: a shell that swaps a FAB-registering page for a page with
	no FAB, to pin the registry cleanup on real component destruction. -->
<script lang="ts">
	import MobileDock from './MobileDock.svelte';
	import Probe from './dock-fab-probe.svelte';
	import * as Sidebar from './ui/sidebar/index.js';
	import { setDockFab } from '#lib/dock-fab.svelte.ts';
	import { MOBILE_DOCK_SLOTS } from '#lib/mobile-dock.ts';

	interface Props {
		page?: 'probe' | 'plain';
	}

	let { page = 'probe' }: Props = $props();

	setDockFab();
</script>

<Sidebar.Provider>
	{#if page === 'probe'}
		<Probe />
	{:else}
		<span>plain page</span>
	{/if}
	<MobileDock slots={MOBILE_DOCK_SLOTS} />
</Sidebar.Provider>
