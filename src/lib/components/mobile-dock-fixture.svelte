<!-- Test fixture: the REAL MobileDock under the REAL sidebar provider and
	the REAL page-owned FAB registry. The dock is global chrome, so its tests
	mount the same tree shape the shell does and derive the doors through the
	REAL destination table. -->
<script lang="ts">
	import MobileDock from './MobileDock.svelte';
	import OpenProbe from './mobile-dock-open-probe.svelte';
	import * as Sidebar from './ui/sidebar/index.js';
	import { setDockFab, type DockFabSpec } from '#lib/dock-fab.svelte.ts';
	import { visibleDestinationGroups } from '#lib/destinations.ts';
	import { visibleMobileDockSlots } from '#lib/mobile-dock.ts';

	interface Props {
		fab?: DockFabSpec | null;
		/** Override the principal's scopes for the dock-gate tests. */
		scopes?: string[];
	}

	let { fab = null, scopes = ['content:manage', 'tasks:manage', 'finance:read'] }: Props = $props();

	const dockSlots = $derived(
		visibleMobileDockSlots(visibleDestinationGroups((scope) => scopes.includes(scope)))
	);

	const dockFab = setDockFab();
	$effect(() => {
		if (fab) dockFab.set(fab);
	});
</script>

<Sidebar.Provider>
	<MobileDock slots={dockSlots} />
	<OpenProbe />
</Sidebar.Provider>
