<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import { ArrowDownWideNarrow, ArrowUpNarrowWide, SearchX } from 'lucide-svelte';
	import DataTable, { type ContentColumn } from './data-table.svelte';
	import EmptyState from './empty-state.svelte';
	import ErrorState from './error-state.svelte';
	import LoadingState from './loading-state.svelte';

	interface Post {
		slug: string;
		title: string;
		meta: string;
		updated: string;
		published: string;
		status: 'published' | 'draft';
	}

	interface Photo {
		name: string;
		size: string;
		uploaded: string;
	}

	const posts: Post[] = [
		{
			slug: 'ledger',
			title: 'On keeping a private ledger',
			meta: 'Nov 29 · 4 min',
			updated: 'Nov 29, 2026',
			published: 'Nov 24, 2026',
			status: 'published'
		},
		{
			slug: 'semicolon',
			title: 'The semicolon as a pen word',
			meta: 'Nov 28 · 3 min',
			updated: 'Nov 28, 2026',
			published: '',
			status: 'draft'
		}
	];

	const photos: Photo[] = [
		{ name: 'earendil-hero.webp', size: '2.4 MB', uploaded: 'Nov 29, 2026' },
		{ name: 'unseal-drill.webp', size: '1.8 MB', uploaded: 'Nov 27, 2026' }
	];

	const columns: ContentColumn[] = [
		{ key: 'title', label: 'Title', grow: true },
		{ key: 'updated', label: 'Updated', width: '110px' },
		{ key: 'published', label: 'Published', width: '110px', hideOnMobile: true },
		{ key: 'status', label: 'Status', width: '96px' }
	];

	const sortColumns: ContentColumn[] = [
		{ key: 'title', label: 'Title', grow: true, sortable: true },
		{ key: 'updated', label: 'Updated', width: '110px', sortable: true },
		{ key: 'published', label: 'Published', width: '110px', hideOnMobile: true },
		{ key: 'status', label: 'Status', width: '96px' }
	];

	const photoColumns: ContentColumn[] = [
		{ key: 'file', label: 'File', grow: true },
		{ key: 'size', label: 'Size', width: '100px', align: 'right' },
		{ key: 'uploaded', label: 'Created', width: '140px' }
	];

	const postSlug = (post: Post) => post.slug;
	const photoName = (photo: Photo) => photo.name;

	let selected = $state('');
	let retries = $state(0);
	let cancelCount = $state(0);
	let sortCol = $state('updated');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let photosDir = $state<'asc' | 'desc'>('desc');
</script>

{#snippet cell(post: Post, column: ContentColumn)}
	{#if column.key === 'title'}
		<a href="/posts/{post.slug}" class="text-[13px] font-medium text-foreground">{post.title}</a>
		<p class="text-[11px] text-muted-foreground">{post.meta}</p>
	{:else if column.key === 'status'}
		<span class="text-xs text-foreground">{post.status}</span>
	{:else if column.key === 'updated'}
		<span class="font-mono text-xs text-muted-foreground">{post.updated}</span>
	{:else}
		<span class="font-mono text-xs text-muted-foreground">{post.published || 'No date'}</span>
	{/if}
{/snippet}

{#snippet photosCell(photo: Photo, column: ContentColumn)}
	{#if column.key === 'file'}
		<span class="font-mono text-xs font-medium text-foreground">{photo.name}</span>
	{:else if column.key === 'size'}
		<span class="font-mono text-xs text-muted-foreground">{photo.size}</span>
	{:else}
		<span class="font-mono text-xs text-muted-foreground">{photo.uploaded}</span>
	{/if}
{/snippet}

{#snippet photosHead(cols: ContentColumn[])}
	{#each cols as column (column.key)}
		<div
			role="columnheader"
			aria-sort={column.key === 'uploaded'
				? photosDir === 'asc'
					? 'ascending'
					: 'descending'
				: undefined}
			class="min-w-0 font-mono text-[10px] font-medium tracking-widest text-muted-foreground uppercase {column.align ===
			'right'
				? 'text-right'
				: ''}"
		>
			{#if column.key === 'uploaded'}
				<button
					type="button"
					class="touch-target inline-flex items-center gap-1"
					onclick={() => (photosDir = photosDir === 'asc' ? 'desc' : 'asc')}
				>
					{column.label}
					{#if photosDir === 'asc'}
						<ArrowUpNarrowWide class="size-3" aria-hidden="true" />
					{:else}
						<ArrowDownWideNarrow class="size-3" aria-hidden="true" />
					{/if}
				</button>
			{:else}
				{column.label}
			{/if}
		</div>
	{/each}
{/snippet}

{#snippet emptyActions()}
	<a href="/posts" class="text-[13px] font-medium text-foreground">Clear filters</a>
	<a href="/posts/new" class="text-[13px] font-medium text-foreground">New post</a>
{/snippet}

{#snippet cancelLoad()}
	<Button variant="quiet" size="mobile" onclick={() => (cancelCount += 1)}>Cancel</Button>
{/snippet}

{#snippet quietAction()}
	<a href="/" class="text-[13px] font-medium text-foreground">Back to desk</a>
{/snippet}

<div class="flex flex-col gap-6">
	<DataTable
		{columns}
		rows={posts}
		rowKey={postSlug}
		label="Posts"
		sticky
		onRowClick={(post) => (selected = post.slug)}
		rowClass={(post) =>
			post.slug === selected ? 'bg-accent hover:bg-accent focus-within:bg-accent' : ''}
		{cell}
	>
		{#snippet footer()}
			<span class="font-mono text-xs text-muted-foreground">2 of 2</span>
		{/snippet}
	</DataTable>

	<DataTable {columns} rows={posts} rowKey={postSlug} label="Quiet posts" {cell} />

	<DataTable
		columns={sortColumns}
		rows={posts}
		rowKey={postSlug}
		label="Sorted posts"
		sortKey={sortCol}
		{sortDir}
		onSort={(key) => {
			if (sortCol === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
			else {
				sortCol = key;
				sortDir = 'desc';
			}
		}}
		{cell}
	/>

	<DataTable
		columns={photoColumns}
		rows={photos}
		rowKey={photoName}
		label="Photos"
		headTone="subtle"
		footerTone="subtle"
		footerCompact
		head={photosHead}
		cell={photosCell}
	>
		{#snippet footer()}
			<span class="font-mono text-xs text-muted-foreground">2 images · 4.2 MB</span>
		{/snippet}
	</DataTable>

	<DataTable {columns} rows={[]} rowKey={postSlug} label="Empty posts" {cell}>
		{#snippet empty()}
			<EmptyState
				icon={SearchX}
				title="No posts match these filters"
				description="Three filters are active. Clear them to see every post, or start something new."
				action={emptyActions}
			/>
		{/snippet}
	</DataTable>

	<DataTable {columns} rows={[]} rowKey={postSlug} label="Bare posts" {cell} />

	<DataTable {columns} rows={posts} rowKey={postSlug} label="Loading posts" {cell}>
		{#snippet loading()}
			<LoadingState
				label="Reading the corpus…"
				hint="lumen is answering. Rows hold the real height, so nothing shifts when they arrive."
				action={cancelLoad}
			/>
		{/snippet}
	</DataTable>

	<DataTable {columns} rows={[]} rowKey={postSlug} label="Error posts" {cell}>
		{#snippet error()}
			<ErrorState
				title="Couldn't reach lumen"
				description="The relay returned 503 for /admin-api/posts. Nothing was lost: the draft buffer is still in this browser."
				detail="503 · x-request-id 9f3c21 · retried 2× · 14:02:11"
				onRetry={() => (retries += 1)}
				action={quietAction}
			/>
		{/snippet}
	</DataTable>

	<DataTable {columns} rows={[]} rowKey={postSlug} label="Both states" {cell}>
		{#snippet loading()}
			<LoadingState label="Reading the corpus…" />
		{/snippet}
		{#snippet error()}
			<ErrorState
				title="Couldn't reach lumen"
				description="The relay returned 503."
				onRetry={() => (retries += 1)}
			/>
		{/snippet}
	</DataTable>
</div>

<p data-fixture-counters>retries: {retries}, cancelled: {cancelCount}</p>
