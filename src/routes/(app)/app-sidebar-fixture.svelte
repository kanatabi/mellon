<!-- Test fixture: the REAL AppSidebar with the REAL rail slice of the
	destination table, inside its required Provider. `open` drives the block's
	desktop state directly, so the rail can be inspected in both widths
	without touching the navRail localStorage preference. -->
<script lang="ts">
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { visibleRailGroups } from '#lib/destinations.ts';
	import AppSidebar from './app-sidebar.svelte';

	interface Props {
		open?: boolean;
		canCompose?: boolean;
		scopes?: string[];
	}

	let {
		open = false,
		canCompose = true,
		scopes = [
			'content:manage',
			'tasks:create',
			'finance:plan.read',
			'secrets:admin',
			'users:manage'
		]
	}: Props = $props();

	const groups = $derived(visibleRailGroups((scope) => scopes.includes(scope)));
</script>

<Sidebar.Provider {open}>
	<AppSidebar {groups} {canCompose} />
</Sidebar.Provider>
