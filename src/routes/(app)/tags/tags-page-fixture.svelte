<!-- Fixture: the REAL tags desk with stubbed load data. The defaults mirror
	the frame's shape (three vocabulary rows, most-used order); each test may
	override any load field. The mount smoke stays: the page's dialogs and the
	kit DataTable must render without a SvelteKit router. -->
<script lang="ts">
	import { page } from '$app/state';
	import TagsPage from './+page.svelte';

	interface FixtureTag {
		name: string;
		posts: number;
		featured: boolean;
		createdAt: string;
		updatedAt: string;
	}

	interface Props {
		tags?: FixtureTag[];
		search?: { items: FixtureTag[]; total: number } | null;
		q?: string;
		page?: number;
		pageSize?: number;
		sort?: 'most' | 'newest' | 'name';
		tag?: string;
	}

	const tags = [
		{
			name: 'estate',
			posts: 14,
			featured: true,
			createdAt: '2026-11-01T09:00:00Z',
			updatedAt: '2026-11-29T09:00:00Z'
		},
		{
			name: 'infra',
			posts: 11,
			featured: false,
			createdAt: '2026-11-02T09:00:00Z',
			updatedAt: '2026-11-27T09:00:00Z'
		},
		{
			name: 'sveltekit',
			posts: 4,
			featured: false,
			createdAt: '2026-11-03T09:00:00Z',
			updatedAt: '2026-11-09T09:00:00Z'
		}
	];

	let {
		tags: tagRows = tags,
		search = null,
		q = '',
		page: currentPage = 1,
		pageSize = 25,
		sort = 'most',
		tag = ''
	}: Props = $props();

	page.url = new URL('http://localhost/tags');

	const data = $derived({
		tags: tagRows,
		search,
		q,
		page: currentPage,
		pageSize,
		sort,
		tag
	} as never);
</script>

<TagsPage {data} />
