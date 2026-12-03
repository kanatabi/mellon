<!-- Fixture: the REAL users page with stubbed load data. Exists because the
	round's 500 was a RENDER-time crash (a Dialog.Trigger outside its Root's
	context) that no load could catch — the data endpoint answered 200 while
	the page died. -->
<script lang="ts">
	import UsersPage from './+page.svelte';
	import type { AdminUserRow, CatalogEntry, Principal } from '#lib/api/types.ts';
	import type { ActionData } from './$types';

	interface Props {
		form?: ActionData;
		users?: AdminUserRow[];
		catalog?: CatalogEntry[];
		self?: Principal;
	}

	const defaultUsers: AdminUserRow[] = [
		{
			id: 'u-gofar',
			username: 'gofar',
			name: 'Gofar',
			email: 'gofar@gofar.id',
			scopes: ['content:manage', 'tasks:update', 'users:manage'],
			mustChange: false,
			disabled: false,
			createdAt: '2024-01-12T09:00:00Z'
		},
		{
			id: 'u-faiz',
			username: 'faiz',
			name: 'Faiz',
			email: 'faiz@family.local',
			scopes: ['content:manage', 'tasks:update', 'finance:read', 'tasks:manage'],
			mustChange: false,
			disabled: false,
			createdAt: '2024-03-04T09:00:00Z'
		},
		{
			id: 'u-nadia',
			username: 'nadia',
			name: 'Nadia',
			email: '',
			scopes: ['content:read', 'finance:read'],
			mustChange: false,
			disabled: false,
			createdAt: '2024-04-18T09:00:00Z'
		},
		{
			id: 'u-rifqi',
			username: 'rifqi',
			name: '',
			email: '',
			scopes: ['content:read'],
			mustChange: true,
			disabled: false,
			createdAt: '2025-06-02T09:00:00Z'
		}
	];

	const defaultCatalog: CatalogEntry[] = [
		{ scope: 'content:manage', description: 'the content desks: posts, photos, tags' },
		{ scope: 'content:read', description: 'read the content desks' },
		{ scope: 'tasks:update', description: 'move and edit tasks' },
		{ scope: 'tasks:manage', description: 'tasks: projects, members and settings' },
		{ scope: 'finance:read', description: 'finance: all read surfaces' },
		{
			scope: 'finance:contribution.read',
			description: 'finance: savings links and contribution history'
		},
		{
			scope: 'finance:contribution.write',
			description: 'finance: create and confirm savings and workspace contributions'
		},
		{ scope: 'secrets:admin', description: 'the Bao cockpit: values, pins, app onboarding' },
		{ scope: 'users:manage', description: 'user creation, scopes, password resets' }
	];

	const defaultSelf: Principal = {
		id: 'u-gofar',
		username: 'gofar',
		name: 'Gofar',
		email: 'gofar@gofar.id',
		scopes: ['content:manage', 'tasks:update', 'users:manage'],
		mustChange: false,
		disabled: false
	};

	let {
		form = null,
		users = defaultUsers,
		catalog = defaultCatalog,
		self = defaultSelf
	}: Props = $props();

	const data = $derived({ users, catalog, self } as never);
</script>

<UsersPage {data} {form} />
