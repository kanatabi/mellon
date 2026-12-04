<!-- Fixture: the REAL configs layout over the REAL page for the current
	`$app/state` pathname — the three direct routes mount under one Vault
	surface. Data is the minimum each page's own contract reads. -->
<script lang="ts">
	import { page } from '$app/state';
	import ConfigsLayout from './+layout.svelte';
	import BrowsePage from './+page.svelte';
	import VaultPage from './vault/+page.svelte';
	import ComparePage from './compare/+page.svelte';
	import VaultTabs from '#lib/components/vault/vault-tabs.svelte';

	const browse = {
		rows: [
			{
				app: 'lumen',
				env: 'shared',
				version: 8,
				pinnedVersion: null,
				keys: 6,
				emptyKeys: 0
			},
			{
				app: 'lumen',
				env: 'production',
				version: 14,
				pinnedVersion: 13,
				keys: 6,
				emptyKeys: 1
			},
			{
				app: 'earendil',
				env: 'production',
				version: 9,
				pinnedVersion: null,
				keys: 5,
				emptyKeys: 0
			}
		]
	} as never;

	const vault = {
		paths: [
			{ app: 'earendil', env: 'production' },
			{ app: 'lumen', env: 'production' },
			{ app: 'lumen', env: 'staging' }
		],
		app: 'lumen',
		env: 'production',
		secret: {
			data: { DATABASE_URL: 'postgres://masked', JWT_SECRET: 'rotated', SMTP_PORT: '587' },
			createdTime: '2026-12-02T09:00:00Z',
			version: 14,
			destroyed: false,
			deletionTime: null
		},
		meta: {
			currentVersion: 14,
			versions: [
				{ version: 14, createdTime: '2026-12-02T09:00:00Z', destroyed: false },
				{ version: 13, createdTime: '2026-11-27T09:00:00Z', destroyed: false }
			],
			pinnedVersion: 13
		}
	} as never;

	const compare = {
		paths: [
			{ app: 'earendil', env: 'production' },
			{ app: 'lumen', env: 'production' },
			{ app: 'lumen', env: 'staging' }
		],
		app: 'lumen',
		env: 'production',
		meta: {
			currentVersion: 14,
			versions: [
				{ version: 14, createdTime: '2026-12-02T09:00:00Z', destroyed: false },
				{ version: 13, createdTime: '2026-11-27T09:00:00Z', destroyed: false }
			],
			pinnedVersion: 13
		},
		fromPayload: {
			data: { DATABASE_URL: 'postgres://masked', JWT_SECRET: 'rotated' },
			createdTime: '2026-11-27T09:00:00Z',
			version: 13,
			destroyed: false,
			deletionTime: null
		},
		toPayload: {
			data: { DATABASE_URL: 'postgres://masked', JWT_SECRET: 'rerotated', SMTP_PORT: '587' },
			createdTime: '2026-12-02T09:00:00Z',
			version: 14,
			destroyed: false,
			deletionTime: null
		},
		fromV: 13,
		toV: 14
	} as never;

	const pathname = page.url.pathname;
	// The real layout reads the merged page data (the child load's paths and
	// selected path). Mirror that merge for the fixture's current URL.
	page.data = (
		pathname === '/configs'
			? browse
			: pathname === '/configs/vault'
				? vault
				: pathname === '/configs/compare'
					? compare
					: {}
	) as never;
</script>

<ConfigsLayout>
	{#if pathname === '/configs'}
		<BrowsePage data={browse} />
	{:else if pathname.startsWith('/configs/vault')}
		<VaultPage data={vault} />
	{:else if pathname.startsWith('/configs/compare')}
		<ComparePage data={compare} />
	{:else}
		<!-- the surface strip stays on an unknown child (404 state) -->
		<VaultTabs />
	{/if}
</ConfigsLayout>
