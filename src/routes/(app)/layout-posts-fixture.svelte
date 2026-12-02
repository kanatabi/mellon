<!-- Test fixture: the REAL (app) layout around the REAL Posts list, so the
	page-owned FAB travels through the same context the shell provides. The
	DOM project has no SvelteKit router, so page.data mirrors the layout load
	(principal + scopes) exactly as SvelteKit would merge it. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import AppLayout from './+layout.svelte';
	import PostsPage from './posts/+page.svelte';
	import { page } from '$app/state';

	interface Props {
		scopes?: string[];
	}

	let { scopes = [] }: Props = $props();

	const data = $derived({
		theme: { theme: 'portal', mode: 'light' } as const,
		principal:
			scopes.length > 0
				? {
						username: 'probe',
						id: 'u-probe',
						scopes,
						mustChange: false,
						disabled: false,
						name: 'probe',
						email: ''
					}
				: null,
		recent: [],
		vim: false,
		editorMode: 'source' as const,
		editorCenter: true,
		unreadCount: 0,
		autosaveSeconds: 60
	});
	const params = {};
	(page as unknown as { data: typeof data }).data = $state.snapshot(untrack(() => data));

	const postsData = {
		posts: [],
		total: 0,
		totalPages: 1,
		page: 1,
		tags: [],
		status: undefined,
		tag: [],
		q: undefined,
		from: undefined,
		to: undefined,
		sort: 'updated',
		dir: 'desc',
		statusFilter: null
	} as never;
</script>

{#snippet content()}
	<PostsPage data={postsData} />
{/snippet}

<AppLayout {data} {params} children={content} />
