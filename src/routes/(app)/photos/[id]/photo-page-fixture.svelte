<!-- Fixture: the REAL photo-detail page with stubbed load data — the mount
	smoke (the v4.0.0 hydration 500: `bind:ref={undefined}` against the
	cast's `ref = $bindable(null)`). The exif prop serves the EXIF block's
	two states: absent (default) = the honest empty state; a capture object
	= the rows. The rest shape the page header and the metadata pane. -->
<script lang="ts">
	import PhotoPage from './+page.svelte';

	interface FixtureReference {
		slug: string;
		title: string;
	}

	interface Props {
		exif?: Record<string, unknown> | null;
		alt?: string;
		src?: string;
		gallery?: boolean;
		collection?: string | null;
		collections?: Array<{ name: string; photos: number }>;
		references?: FixtureReference[];
	}

	let {
		exif = null,
		alt = 'a fixture photo',
		src = 'http://localhost/api/media/hero.webp',
		gallery = false,
		collection = null,
		collections = [],
		references = []
	}: Props = $props();

	const data = $derived({
		photo: {
			id: 'p1',
			src,
			alt,
			width: 4,
			height: 3,
			exif,
			gallery,
			collection,
			createdAt: '2026-11-21T12:00:00Z'
		},
		collections,
		references
	} as never);
</script>

<PhotoPage {data} />
