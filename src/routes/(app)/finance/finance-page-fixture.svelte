<!-- Test fixture: the REAL Finance page under the REAL dock registry, with a
	stubbed workspace permission set. The DOM project has no router, so
	page.data carries the principal the finance page reads. -->
<script lang="ts">
	import FinancePage from './+page.svelte';
	import MobileDock from '#lib/components/MobileDock.svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { setDockFab } from '#lib/dock-fab.svelte.ts';
	import { visibleDestinationGroups } from '#lib/destinations.ts';
	import { visibleMobileDockSlots } from '#lib/mobile-dock.ts';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import type { FinancePermissions, FinanceWorkspace } from '#lib/api/types.ts';

	interface Props {
		expenseWrite?: boolean;
		expenseRead?: boolean;
	}

	let { expenseWrite = true, expenseRead = true }: Props = $props();
	const initial = untrack(() => ({ expenseWrite, expenseRead }));

	// The fixture principal holds finance:read only: Home, Finance, More.
	const dockSlots = visibleMobileDockSlots(
		visibleDestinationGroups((scope) => scope === 'finance:read')
	);

	setDockFab();

	const permissions: FinancePermissions = {
		read: true,
		workspaceRead: false,
		planRead: false,
		expenseRead: initial.expenseRead,
		analysisRead: false,
		contributionRead: false,
		planWrite: false,
		budgetWrite: false,
		expenseWrite: initial.expenseWrite,
		contributionWrite: false,
		workspaceManage: false
	};
	const workspace: FinanceWorkspace = {
		id: 'w-family',
		name: 'Family',
		defaultCurrency: 'IDR',
		timezone: 'Asia/Jakarta',
		role: 'member',
		version: 1,
		createdAt: '2026-01-01T00:00:00Z',
		archivedAt: null,
		permissions
	};
	const data = {
		meta: { app: 'finance', apiVersion: '1', defaultCurrency: 'IDR' },
		workspaces: [workspace],
		invites: []
	} as never;
	(page as unknown as { data: unknown }).data = {
		principal: {
			username: 'probe',
			id: 'u-probe',
			scopes: ['finance:read'],
			mustChange: false,
			disabled: false,
			name: 'probe',
			email: ''
		}
	};
</script>

<Sidebar.Provider>
	<FinancePage {data} />
	<MobileDock slots={dockSlots} />
</Sidebar.Provider>
