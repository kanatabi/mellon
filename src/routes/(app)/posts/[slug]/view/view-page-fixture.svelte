<!-- Fixture: the REAL read-only post view with stubbed load data. The default
     is the frame's published post (tags, dek, body); each test may override the
     post or the public-site origin. The API client stays mocked at the test
     module seam — this fixture supplies only the server load's shape. -->
<script lang="ts">
	import ViewPage from './+page.svelte';
	import type { PostDetailAdmin } from '#lib/api/types.ts';

	const base: PostDetailAdmin = {
		slug: 'on-keeping-a-private-ledger',
		title: 'On keeping a private ledger',
		subtitle: 'A note on running the estate from one console, and why the ledger stays private.',
		preview: '',
		date: '2026-11-29',
		tags: ['estate', 'infra'],
		content:
			'# On keeping a private ledger\n\nThe ledger lives outside the blog. It has one reader, and that reader is me.',
		thumbnail: null,
		status: 'published',
		readTime: 4,
		rev: 7,
		createdAt: '2026-11-22T09:00:00Z',
		publishedAt: '2026-11-29T14:02:00Z',
		updatedAt: '2026-11-29T14:02:00Z'
	};

	interface Props {
		post?: Partial<PostDetailAdmin>;
		publicSiteUrl?: string | null;
	}

	let { post = {}, publicSiteUrl = 'https://gofar.id' }: Props = $props();

	const data = $derived({ post: { ...base, ...post }, publicSiteUrl } as never);
</script>

<ViewPage {data} />
