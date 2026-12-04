<!-- Fixture: the REAL vault page with stubbed load data — the restore
	replacement contract (the restore-v2 round). -->
<script lang="ts">
	import VaultPage from './+page.svelte';

	let {
		versions = [
			{ version: 5, createdTime: '2026-11-21T09:00:00Z', destroyed: false },
			{ version: 2, createdTime: '2026-11-14T10:00:00Z', destroyed: false }
		],
		currentVersion = 5
	}: {
		versions?: { version: number; createdTime: string; destroyed: boolean }[];
		currentVersion?: number;
	} = $props();

	const data = {
		paths: [
			{ app: 'mellon', env: 'staging' },
			{ app: 'mellon', env: 'production' }
		],
		app: 'mellon',
		env: 'production',
		keySets: {
			production: ['ADMIN_URL', 'Hello World'],
			staging: ['ADMIN_URL']
		},
		secret: {
			data: { ADMIN_URL: 'http://lumen-admin.lumen.svc.cluster.local', 'Hello World': 'Test' },
			createdTime: '2026-11-21T09:00:00Z',
			version: 5,
			destroyed: false,
			deletionTime: null
		},
		meta: {
			// svelte-ignore state_referenced_locally
			currentVersion,
			// svelte-ignore state_referenced_locally
			versions,
			pinnedVersion: null
		}
	} as never;
</script>

<VaultPage {data} />
