<!-- Fixture: the REAL photos list page with stubbed load data — the mount
	smoke (the v4.0.0 hydration 500: `bind:ref={undefined}` against the
	cast's `ref = $bindable(null)`) plus the fidelity tests (toolbar, table,
	upload dialog). Props shape the load's URL-derived fields; defaults are
	the bare page. -->
<script lang="ts">
	import PhotosPage from './+page.svelte';

	interface FixturePhoto {
		id: string;
		src: string;
		alt: string;
		width: number;
		height: number;
		gallery: boolean;
		collection: string | null;
		createdAt: string;
	}

	interface Props {
		photos?: FixturePhoto[];
		collections?: Array<{ name: string; photos: number }>;
		total?: number;
		totalPages?: number;
		sort?: 'created' | 'title' | 'collection';
		dir?: 'asc' | 'desc';
		gallery?: boolean;
		q?: string;
		upload?: boolean;
	}

	let {
		photos = [],
		collections = [],
		total = photos.length,
		totalPages = 1,
		sort = 'created',
		dir = 'desc',
		gallery = undefined,
		q = undefined,
		upload = false
	}: Props = $props();

	const data = $derived({
		photos,
		total,
		totalPages,
		page: 1,
		upload,
		collections,
		q,
		activeCollections: [],
		gallery,
		from: undefined,
		to: undefined,
		sort,
		dir
	} as never);
</script>

<PhotosPage {data} />
