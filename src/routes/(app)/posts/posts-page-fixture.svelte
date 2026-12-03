<!-- Fixture: the REAL posts desk with stubbed load data. The default shape is
     the frame's shape (three real rows, a published/draft/unpublished mix, a
     second page); each test may override any field. The mount smoke stays:
     the v4.0.0 hydration 500 was `bind:ref={undefined}` and no gate but a
     mounted page catches that class. -->
<script lang="ts">
	import PostsPage from './+page.svelte';
	import { page } from '$app/state';
	import { setDockFab } from '#lib/dock-fab.svelte.ts';

	// The page registers its mobile FAB through the shell's per-render
	// registry; the fixture supplies the same context the layout does. The
	// principal mirrors the real gate (the desk only loads for content:manage).
	setDockFab();
	page.data = { principal: { scopes: ['content:manage'] } } as never;

	interface Props {
		/** Overrides merged onto the default load payload. */
		data?: Record<string, unknown>;
	}

	const posts = [
		{
			slug: 'on-keeping-a-private-ledger',
			title: 'On keeping a private ledger',
			subtitle: 'A note on running the estate from one console.',
			status: 'published',
			createdAt: '2026-11-22T09:00:00Z',
			publishedAt: '2026-11-29T14:02:00Z',
			updatedAt: '2026-11-29T14:02:00Z',
			rev: 7
		},
		{
			slug: 'the-semicolon-as-a-pen-word',
			title: 'The semicolon as a pen word',
			subtitle: 'Punctuation as pace.',
			status: 'draft',
			createdAt: '2026-11-18T09:00:00Z',
			publishedAt: null,
			updatedAt: '2026-11-28T10:00:00Z',
			rev: 3
		},
		{
			slug: 'reading-the-unseal-drill',
			title: 'Reading the unseal drill',
			subtitle: 'What the drill actually proves.',
			status: 'unpublished',
			createdAt: '2026-10-24T09:00:00Z',
			publishedAt: '2026-10-30T09:00:00Z',
			updatedAt: '2026-11-26T09:00:00Z',
			rev: 5
		}
	];

	const base = {
		posts,
		total: 24,
		pageSize: 20,
		totalPages: 2,
		page: 1,
		tags: [
			{ name: 'estate', posts: 3, featured: true, createdAt: '', updatedAt: '' },
			{ name: 'infra', posts: 2, featured: false, createdAt: '', updatedAt: '' }
		],
		status: undefined,
		tag: [],
		q: undefined,
		from: undefined,
		to: undefined,
		sort: 'updated',
		dir: 'desc',
		statusFilter: null,
		publicSiteUrl: 'https://gofar.id'
	};

	let { data = {} }: Props = $props();
</script>

<PostsPage data={{ ...base, ...data } as never} />
