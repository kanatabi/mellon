<!-- Fixture: the REAL Compare page over the v13 → v14 story. -->
<script lang="ts">
	import ComparePage from './+page.svelte';

	const data = {
		paths: [
			{ app: 'lumen', env: 'production' },
			{ app: 'lumen', env: 'staging' }
		],
		app: 'lumen',
		env: 'production',
		meta: {
			currentVersion: 14,
			versions: [
				{ version: 14, createdTime: '2026-11-29T21:02:00Z', destroyed: false },
				{ version: 13, createdTime: '2026-11-27T09:14:00Z', destroyed: false }
			],
			pinnedVersion: 13
		},
		fromPayload: {
			data: {
				DATABASE_URL: 'postgres://lumen@db:5432/lumen',
				JWT_SECRET: 'rotated',
				LEGACY_TOKEN: 'legacy-secret',
				MEILI_MASTER_KEY: 'master-key',
				ORIGIN: 'https://gofar.id'
			},
			createdTime: '2026-11-27T09:14:00Z',
			version: 13,
			destroyed: false,
			deletionTime: null
		},
		toPayload: {
			data: {
				DATABASE_URL: 'postgres://lumen@db:5432/lumen',
				JWT_SECRET: 'rerotated',
				SMTP_PORT: '587',
				MEILI_MASTER_KEY: 'master-key',
				ORIGIN: 'https://gofar.id'
			},
			createdTime: '2026-11-29T21:02:00Z',
			version: 14,
			destroyed: false,
			deletionTime: null
		},
		fromV: 13,
		toV: 14
	} as never;
</script>

<ComparePage {data} />
