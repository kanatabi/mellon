<!-- Test fixture: the REAL (app) layout with stubbed page data, so shell
	wiring is tested end to end — the two-click rail bug lived in the
	Provider ⇄ navRail loop, and the nav/palette tests render the same shell
	with narrower scopes. Not a +file, so this is not a route.
	`child` mounts the topbar-context probe, so the shell's page-owned crumb
	segments (Tasks project / Finance workspace) travel through the same
	context the app provides. -->
<script lang="ts">
	import AppLayout from './+layout.svelte';
	import TopbarContextProbe from '#lib/components/topbar-context-probe.svelte';

	interface Props {
		/** Override the principal's scopes for gate tests. */
		scopes?: string[];
		/** Page-owned topbar child labels (Tasks project, Finance workspace). */
		child?: string[];
	}

	let {
		scopes = [
			'content:manage',
			'secrets:admin',
			'users:manage',
			'settings:manage',
			'tasks:manage',
			'finance:plan.read'
		],
		child
	}: Props = $props();

	const data = $derived({
		theme: { theme: 'portal', mode: 'light' } as const,
		principal: {
			username: 'probe',
			id: 'u-probe',
			scopes,
			mustChange: false,
			disabled: false,
			name: 'probe',
			email: ''
		},
		recent: [],
		vim: false,
		editorMode: 'source',
		editorCenter: true,
		unreadCount: 0,
		autosaveSeconds: 60
	});
	const params = {};
</script>

<AppLayout {data} {params}>
	{#if child}
		<TopbarContextProbe {child} />
	{/if}
	<div data-testid="page">x</div>
</AppLayout>
