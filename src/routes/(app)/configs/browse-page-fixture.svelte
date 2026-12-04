<!-- Fixture: the REAL Browse page with the estate matrix's arithmetic. -->
<script lang="ts">
	import BrowsePage from './+page.svelte';

	const data = {
		rows: [
			{ app: 'lumen', env: 'shared', version: 8, pinnedVersion: null, keys: 6, emptyKeys: 0 },
			{ app: 'lumen', env: 'dev', version: 12, pinnedVersion: null, keys: 6, emptyKeys: 0 },
			{ app: 'lumen', env: 'staging', version: 13, pinnedVersion: null, keys: 6, emptyKeys: 0 },
			{ app: 'lumen', env: 'production', version: 14, pinnedVersion: 13, keys: 6, emptyKeys: 1 },
			{ app: 'mellon', env: 'dev', version: 21, pinnedVersion: null, keys: 6, emptyKeys: 0 },
			{ app: 'mellon', env: 'staging', version: 20, pinnedVersion: null, keys: 5, emptyKeys: 2 },
			{ app: 'mellon', env: 'production', version: 20, pinnedVersion: null, keys: 6, emptyKeys: 0 }
		]
	} as never;
</script>

<BrowsePage {data} />
