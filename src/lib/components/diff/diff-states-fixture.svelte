<!-- Fixture: the diff state primitives — the conflict banner, the empty
     state, and the metadata field cards over a REAL postMetaRows
     composition (two changed fields, one unchanged, the cover flagged). -->
<script lang="ts">
	import DiffConflictBanner from './DiffConflictBanner.svelte';
	import DiffEmptyState from './DiffEmptyState.svelte';
	import DiffMetaCards from './DiffMetaCards.svelte';
	import { postMetaRows } from '#lib/post-diff.ts';
	import type { PostDraft } from '#lib/api/types.ts';

	const draft = (over: Partial<PostDraft> = {}): PostDraft => ({
		slug: 'a-post',
		title: 'A post',
		subtitle: 'sub',
		preview: '',
		date: '2026-11-21',
		tags: ['estate'],
		content: 'one',
		thumbnail: null,
		...over
	});

	const pending = draft({
		title: 'A renamed post',
		tags: ['estate', 'infra'],
		thumbnail: 'https://cdn.example/cover.jpg'
	});
	const meta = postMetaRows(pending, draft());

	let reloads = $state(0);
</script>

<h2>banner</h2>
<div data-state="conflict">
	<DiffConflictBanner baseRev={6} headRev={7} onreload={() => (reloads += 1)} />
	<span data-reloads>{reloads}</span>
</div>

<h2>empty</h2>
<div data-state="empty"><DiffEmptyState href="/posts/a-post" /></div>

<h2>meta cards</h2>
<div data-state="meta"><DiffMetaCards rows={meta} /></div>
