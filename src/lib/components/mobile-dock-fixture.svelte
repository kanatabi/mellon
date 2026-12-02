<!-- Test fixture: the REAL MobileDock under the REAL sidebar provider and
	the REAL page-owned FAB registry. The dock is global chrome, so its tests
	mount the same tree shape the shell does. -->
<script lang="ts">
	import MobileDock from './MobileDock.svelte';
	import OpenProbe from './mobile-dock-open-probe.svelte';
	import * as Sidebar from './ui/sidebar/index.js';
	import { setDockFab, type DockFabSpec } from '#lib/dock-fab.svelte.ts';

	interface Props {
		fab?: DockFabSpec | null;
	}

	let { fab = null }: Props = $props();

	const dockFab = setDockFab();
	$effect(() => {
		if (fab) dockFab.set(fab);
	});
</script>

<Sidebar.Provider>
	<MobileDock />
	<OpenProbe />
</Sidebar.Provider>
