<script lang="ts">
	import { goto } from '$app/navigation';
	import { importMarkdownFile } from '#lib/import-markdown.ts';
	import { slugify } from '#lib/slug.ts';
	import { client } from '#lib/api/client.ts';
	import type { PostDraft } from '#lib/api/types.ts';
	import { FileUp } from 'lucide-svelte';
	import { page } from '$app/state';
	import {
		ArrowDownWideNarrow,
		ArrowUpNarrowWide,
		PanelRightClose,
		PanelRightOpen,
		Plus,
		SlidersHorizontal,
		X,
		ArrowUpDown,
		CalendarDays,
		Tags as TagsIcon,
		Search
	} from 'lucide-svelte';
	import { fade } from 'svelte/transition';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import DateRange from '#lib/components/DateRange.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import { postsRail } from '#lib/rails.svelte.ts';
	import SectionCard from '#lib/components/SectionCard.svelte';
	import { deskSections } from '#lib/sections.svelte.ts';
	import { reorderable } from '#lib/drag-reorder.ts';
	import { editField, vocabSubmenu } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import { parseDateExpr } from '#lib/date-expr.ts';
	import { registerDockFab } from '#lib/dock-fab.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import type { PostStatus } from '#lib/api/types.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// The list keeps its desktop New Post button and hands the same action to
	// the mobile dock's FAB, gated on content:manage exactly as the rail's
	// Compose plus and the palette's New post row (DESIGN-PORTAL §4.1/§5.1).
	const canManage = $derived(page.data?.principal?.scopes?.includes('content:manage') ?? false);
	registerDockFab({ id: 'posts.new-post', label: 'New post', href: '/posts/new' }, () => canManage);

	$effect(() => postsRail.init());

	const fmt = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric' });
	const fmtFull = new Intl.DateTimeFormat('en-GB', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
	const fmtDate = (iso: string | null) => (iso ? fmtFull.format(new Date(iso)) : '—');

	const statusChips: { label: string; value: PostStatus | null }[] = [
		{ label: 'all', value: null },
		{ label: 'published', value: 'published' },
		{ label: 'draft', value: 'draft' },
		{ label: 'unpublished', value: 'unpublished' }
	];

	const sortChips = [
		{ label: 'newest', sort: 'updated', dir: 'desc', Icon: ArrowDownWideNarrow },
		{ label: 'oldest', sort: 'updated', dir: 'asc', Icon: ArrowUpNarrowWide },
		{ label: 'title', sort: 'title', dir: 'asc', Icon: undefined }
	] as const;

	// Table headers: sortable columns (owner call — headers that don't sort
	// feel broken). Dates default to newest-first, title to A→Z.
	const headerCols = [
		{ field: 'title', label: 'title' },
		{ field: 'created', label: 'created' },
		{ field: 'updated', label: 'updated' },
		{ field: 'published', label: 'published' }
	] as const;

	// Filters live in the URL (server load relays them to the API) — every chip
	// is a link-equivalent, shareable and back-button clean.
	function buildUrl(opts: {
		status?: PostStatus | null;
		toggleTag?: string;
		q?: string | null;
		sort?: 'updated' | 'created' | 'published' | 'title';
		dir?: 'asc' | 'desc';
		from?: string | null;
		to?: string | null;
		page?: number;
	}): string {
		const sp = new SvelteURLSearchParams(page.url.searchParams.toString());
		// ANY filter/sort change resets pagination — a stale ?page behind a new
		// filter shows an empty void and feels broken (owner pagination rule).
		let touchesQuery = false;
		if ('status' in opts) {
			if (opts.status) sp.set('status', opts.status);
			else sp.delete('status');
			touchesQuery = true;
		}
		if (opts.toggleTag) {
			const cur = sp.getAll('tag');
			sp.delete('tag');
			const next = cur.includes(opts.toggleTag)
				? cur.filter((t) => t !== opts.toggleTag)
				: [...cur, opts.toggleTag];
			for (const t of next) sp.append('tag', t);
			touchesQuery = true;
		}
		if ('q' in opts) {
			// empty/whitespace clears the param — absent q IS the SQL browse door
			if (opts.q?.trim()) sp.set('q', opts.q.trim());
			else sp.delete('q');
			touchesQuery = true;
		}
		if ('from' in opts) {
			if (opts.from) sp.set('from', opts.from);
			else sp.delete('from');
			touchesQuery = true;
		}
		if ('to' in opts) {
			if (opts.to) sp.set('to', opts.to);
			else sp.delete('to');
			touchesQuery = true;
		}
		if (opts.sort) {
			const dir = opts.dir ?? 'desc';
			if (opts.sort === 'updated' && dir === 'desc') {
				sp.delete('sort');
				sp.delete('dir');
			} else {
				sp.set('sort', opts.sort);
				sp.set('dir', dir);
			}
			touchesQuery = true;
		}
		if (opts.page) {
			if (opts.page > 1) sp.set('page', String(opts.page));
			else sp.delete('page');
		} else if (touchesQuery) sp.delete('page');
		const qs = sp.toString();
		return `/posts${qs ? `?${qs}` : ''}`;
	}

	/** Header click: same field flips direction; new field gets its default. */
	function sortUrl(field: 'updated' | 'created' | 'published' | 'title'): string {
		const dir =
			data.sort === field
				? data.dir === 'desc'
					? 'asc'
					: 'desc'
				: field === 'title'
					? 'asc'
					: 'desc';
		return buildUrl({ sort: field, dir });
	}

	/* ── Engine search (lumen M3 desk round): the input is LOCAL, the URL is
	   the truth. ~250ms debounce → goto; empty commits drop the param (the
	   SQL browse door reopens). Back button / palette "clear" move the URL
	   under us — the resync effect adopts a q it didn't send. Same-route
	   query navigation keeps this component mounted, so the caret survives. ── */
	const searching = $derived(!!data.q);
	// Seed once from the URL — the resync effect below owns any drift.
	// svelte-ignore state_referenced_locally
	let qInput = $state(data.q ?? '');
	// svelte-ignore state_referenced_locally
	let qApplied = data.q ?? ''; // what we last pushed to (or read from) the URL
	let qTimer: ReturnType<typeof setTimeout> | undefined;

	// THE MARKDOWN IMPORT (owner round 2026-11-22): write in Obsidian/Notion,
	// pick the file here, review in the editor. Never auto-publishes.
	let fileInput: HTMLInputElement | undefined = $state();
	let importing = $state(false);
	let importError = $state('');
	async function onImportFile(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file || importing) return;
		importing = true;
		importError = '';
		try {
			const imported = await importMarkdownFile(file);
			const draft: PostDraft = {
				slug: slugify(imported.title),
				title: imported.title,
				subtitle: '',
				preview: '', // BE defaults to the first paragraph at publish
				date: imported.date,
				tags: [],
				content: imported.content,
				thumbnail: null
			};
			await client.createPost(draft);
			await goto(`/posts/${draft.slug}`);
		} catch (err) {
			importError = err instanceof Error ? err.message : 'the import failed';
		} finally {
			importing = false;
			if (fileInput) fileInput.value = ''; // the same file re-picks
		}
	}

	$effect(() => {
		const fromUrl = data.q ?? '';
		if (fromUrl !== qApplied) {
			qApplied = fromUrl;
			qInput = fromUrl;
		}
	});
	function searchSoon() {
		clearTimeout(qTimer);
		qTimer = setTimeout(() => {
			qApplied = qInput.trim();
			void goto(buildUrl({ q: qApplied }));
		}, 250);
	}
	function clearSearch() {
		clearTimeout(qTimer);
		qInput = '';
		qApplied = '';
		void goto(buildUrl({ q: null }));
	}
	$effect(() => () => clearTimeout(qTimer));

	const hasFilters = $derived(
		data.statusFilter !== null ||
			data.tag.length > 0 ||
			!!data.q ||
			!!data.from ||
			!!data.to ||
			data.sort !== 'updated' ||
			data.dir !== 'desc'
	);

	/* ── Palette = this page's control surface (§7 parity, control-center
	   round 3): everything the filter sidebar chips do, ⌘K does — and every
	   command closes over buildUrl, the ONE query-string truth the API
	   filters read. State is read EAGERLY at the top of the effect so the
	   registrations re-run when a filter flips: the ✓ marks must be live,
	   not closure-lucky. ─────────────────────────────────────────────── */
	$effect(() => {
		const statusNow = data.statusFilter ?? 'all';
		const tagsNow = data.tag;
		const qNow = data.q ?? '';
		const sortNow = `${data.sort}·${data.dir}`;
		const cmds: Command[] = [
			vocabSubmenu({
				id: 'posts.status',
				title: 'Filter by status',
				vocab: [{ name: 'all' }, { name: 'draft' }, { name: 'published' }, { name: 'unpublished' }],
				isOn: (n) => statusNow === n,
				// single home: picking SETS the segment (rows close the palette —
				// the navigation IS the commit)
				pick: (n) => void goto(buildUrl({ status: n === 'all' ? null : (n as PostStatus) }))
			}),
			vocabSubmenu({
				id: 'posts.tag',
				title: 'Filter by tags',
				vocab: data.tags.map((t) => ({
					name: t.name,
					hint: `${t.posts} ${t.posts === 1 ? 'post' : 'posts'}`
				})),
				isOn: (n) => tagsNow.includes(n),
				// OR semantics, like the sidebar chips: toggle keeps the palette
				// open so tag→tag→date chains in one session
				pick: (n) => void goto(buildUrl({ toggleTag: n }))
			}),
			// engine search is a filter like any other: the buffer commits through
			// buildUrl, so ⌘K and the desk input can never disagree (§7 parity)
			editField({
				id: 'posts.search',
				title: 'Search the corpus',
				pill: 'search',
				seed: qNow,
				commit: (v) => {
					clearTimeout(qTimer);
					qApplied = v.trim();
					qInput = qApplied;
					void goto(buildUrl({ q: qApplied }));
					return true;
				}
			}),
			editField({
				id: 'posts.dates',
				title: 'Set date range',
				pill: 'dates',
				date: true,
				range: true, // the range grammar's first consumer
				seed:
					data.from && data.to && data.from !== data.to
						? `${data.from}..${data.to}`
						: (data.from ?? data.to ?? ''),
				commit: (v) => {
					const w = parseDateExpr(v);
					if (!w) return false;
					void goto(buildUrl({ from: w.from, to: w.to }));
				}
			}),
			vocabSubmenu({
				id: 'posts.sort',
				title: 'Sort by',
				vocab: sortChips.map((c) => ({ name: c.label })),
				isOn: (n) => sortChips.some((c) => c.label === n && `${c.sort}·${c.dir}` === sortNow),
				pick: (n) => {
					const c = sortChips.find((x) => x.label === n);
					if (c) void goto(buildUrl({ sort: c.sort, dir: c.dir }));
				}
			}),
			...(hasFilters
				? [
						{
							id: 'posts.clear',
							title: 'Clear filters',
							group: 'actions' as const,
							run: () => void goto('/posts')
						}
					]
				: [])
		];
		setPageCommands(cmds);
		return () => setPageCommands([]);
	});

	// Sheet trigger rides the status row's far edge (phones only) — no
	// floating FAB (owner call 2026-11-08). The count badges tags + the
	// date window, the things this row's chips don't already show.
	let filtersSheet = $state(false);
	let filtersTrigger = $state<HTMLElement | null>(null);
	const sheetCount = $derived(data.tag.length + (data.from ? 1 : 0) + (data.to ? 1 : 0));

	$effect(() => deskSections.init());
</script>

<svelte:head>
	<title>Posts · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 gap-4">
	<div class="flex min-w-0 grow flex-col gap-6">
		<!-- The controls block owns its rhythm (flex-col gap-4): the b61dead split
	     made title/search/chips grandchildren of the page's gap-6 — a plain
	     block stacks with zero margin. gap-4 inside, gap-6 to the rows. -->
		<div class="flex shrink-0 flex-col gap-4">
			<div class="flex items-end justify-between gap-4">
				<div class="flex flex-col gap-1">
					<h1 class="text-3xl font-semibold tracking-tight">Posts</h1>
					<p class="text-xs leading-relaxed text-muted-foreground">
						Write, publish, and tend the blog.
					</p>
				</div>
				<div class="flex items-center gap-2">
					<button
						type="button"
						class="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground active:scale-[0.98] disabled:opacity-40"
						onclick={() => fileInput?.click()}
						disabled={importing}
					>
						<FileUp class="size-4" />
						{importing ? 'importing…' : 'Import'}
					</button>
					<input
						bind:this={fileInput}
						type="file"
						accept=".md,.markdown,.txt"
						class="hidden"
						aria-label="Import a markdown file"
						onchange={(e) => void onImportFile(e)}
					/>
					<a
						href="/posts/new"
						class="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-brand/90 active:scale-[0.98] max-lg:hidden"
					>
						<Plus class="size-4" /> New Post
					</a>
				</div>
			</div>

			{#if importError}
				<p class="text-xs leading-relaxed text-danger" role="alert">import: {importError}</p>
			{/if}

			<!-- Engine search: debounced into the URL (?q=), lumen routes it to
		     Meilisearch — typo-tolerant over the whole corpus, facets honored,
		     order becomes relevance. Full width at every viewport. -->
			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					type="text"
					bind:value={qInput}
					oninput={searchSoon}
					autocomplete="off"
					aria-label="Search posts"
					placeholder="search posts — title, body, tags"
					class="w-full py-2 pr-9 pl-9 text-xs placeholder:text-muted-foreground/60 focus-visible:border-border focus-visible:ring-2 focus-visible:ring-brand/40"
				/>
				{#if qInput}
					<Button
						type="button"
						variant="soft"
						class="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full"
						onclick={clearSearch}
						aria-label="Clear search"
						title="Clear search"
					>
						<X class="size-3.5" />
					</Button>
				{/if}
			</div>

			<!-- Status row — the §4 machine's three states, filterable. -->
			<!-- Status strip + pinned filters key (owner call): the chips scroll
		     sideways at phone widths (no wrap — the row keeps one line), the
             key holds the same h-9 w-11 language as the editor's thumb band.
             Badge + tint answer "is anything filtered?" at a glance. -->
			<div class="flex items-center gap-2">
				<div
					class="-mx-1 flex min-w-0 grow [scrollbar-width:none] gap-2 overflow-x-auto px-1 [&::-webkit-scrollbar]:hidden"
					role="group"
					aria-label="Filter by status"
				>
					{#each statusChips as chip (chip.label)}
						{@const active = (data.statusFilter ?? null) === chip.value}
						<a
							href={buildUrl({ status: chip.value })}
							aria-current={active ? 'true' : undefined}
							class="shrink-0 rounded-md border px-3 py-1 text-xs whitespace-nowrap transition-colors {active
								? 'border-brand bg-accent text-foreground'
								: 'border-border text-muted-foreground hover:border-muted-foreground hover:text-foreground'}"
						>
							{chip.label}
						</a>
					{/each}
					{#if hasFilters}
						<a
							href="/posts"
							class="flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
						>
							<X class="size-3" /> clear
						</a>
					{/if}
				</div>
				<Button
					type="button"
					variant="soft"
					class="relative h-9 w-11 shrink-0 rounded-md border bg-card transition-colors active:scale-[0.98] lg:hidden {sheetCount
						? 'border-brand bg-accent text-foreground'
						: 'border-border text-muted-foreground hover:text-foreground'}"
					bind:ref={filtersTrigger}
					onclick={() => (filtersSheet = true)}
					aria-haspopup="dialog"
					aria-expanded={filtersSheet}
					aria-label={sheetCount ? `Open filters, ${sheetCount} active` : 'Open filters'}
					title="Filters"
				>
					<SlidersHorizontal class="size-4" />
					{#if sheetCount}
						<span
							class="absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 font-mono text-[9px] text-primary-foreground"
							>{sheetCount}</span
						>
					{/if}
				</Button>
			</div>

			<!-- The engine answers in its own voice: count of the FULL match set,
		     and the order it picked. Sort controls below rest while q lives. -->
			{#if data.q}
				<p class="text-xs leading-relaxed text-muted-foreground" role="status">
					engine results · {data.total} matching “{data.q}” — order is relevance
				</p>
			{/if}
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
			<!-- The list: stacked rows below lg (the view the owner keeps for
		     phones), a columnar TABLE at lg+ — one loop so the two never
		     drift. Rows are link-cards: the title's ::after spans the row, so
		     the whole row clicks while the link remains the only tab stop.
		     Hover AND focus-within tint — no mouse-only affordance. -->
			<div role="table" aria-label="Posts" class="flex flex-col">
				<div
					role="row"
					class="hidden items-center gap-4 border-b border-border bg-background pb-2 lg:sticky lg:top-0 lg:z-10 lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem_7.5rem_7.5rem]"
				>
					{#each headerCols as col (col.field)}
						<a
							role="columnheader"
							href={searching ? undefined : sortUrl(col.field)}
							aria-disabled={searching || undefined}
							title={searching ? 'relevance order while searching' : undefined}
							aria-sort={data.sort === col.field
								? data.dir === 'asc'
									? 'ascending'
									: 'descending'
								: 'none'}
							class="flex items-center gap-1 font-mono text-[10px] tracking-widest uppercase transition-colors {searching
								? 'opacity-40'
								: data.sort === col.field
									? 'text-foreground'
									: 'text-muted-foreground hover:text-foreground'}"
						>
							{col.label}
							{#if data.sort === col.field}
								{#if data.dir === 'asc'}
									<ArrowUpNarrowWide class="size-3" />
								{:else}
									<ArrowDownWideNarrow class="size-3" />
								{/if}
							{/if}
						</a>
					{/each}
					<span
						role="columnheader"
						class="font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
					>
						Status
					</span>
				</div>
				{#each data.posts as post (post.slug)}
					<div
						role="row"
						transition:fade|local={{ duration: 140 }}
						class="group relative flex items-center justify-between gap-4 border-b border-border py-3 transition-colors focus-within:bg-accent/40 hover:bg-accent/40 lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem_7.5rem_7.5rem] lg:justify-start"
					>
						<div role="cell" class="min-w-0">
							<a
								href="/posts/{post.slug}"
								class="text-lg leading-snug font-semibold tracking-tight after:absolute after:inset-0 after:content-[''] focus-visible:underline"
							>
								{post.title}
							</a>
							<p class="min-w-0 truncate text-xs text-muted-foreground">{post.subtitle}</p>
							<p class="font-mono text-[10px] text-muted-foreground lg:hidden">
								{fmt.format(new Date(post.createdAt))} created{#if post.publishedAt}
									· {fmt.format(new Date(post.publishedAt))} published{/if}
								· {fmt.format(new Date(post.updatedAt))} edit · rev {post.rev}
							</p>
						</div>
						<span
							role="cell"
							class="hidden font-mono text-[11px] text-muted-foreground tabular-nums lg:block"
						>
							{fmtDate(post.createdAt)}
						</span>
						<span
							role="cell"
							class="hidden font-mono text-[11px] text-muted-foreground tabular-nums lg:block"
						>
							{fmtDate(post.updatedAt)}
						</span>
						<span
							role="cell"
							class="hidden font-mono text-[11px] text-muted-foreground tabular-nums lg:block"
						>
							{fmtDate(post.publishedAt)}
						</span>
						<div role="cell" class="flex flex-col items-end gap-1 lg:items-start">
							<StatusPill status={post.status} />
							<span class="hidden font-mono text-[10px] text-muted-foreground/60 lg:block">
								rev {post.rev}
							</span>
						</div>
					</div>
				{:else}
					<p class="border-t border-border py-10 text-center text-xs text-muted-foreground">
						{data.q ? `nothing matches “${data.q}”` : 'nothing matches these filters'}
					</p>
				{/each}
			</div>

			<!-- Pager: links, not fetch logic — shareable, back-button honest,
		     keyboard-native. Hidden when the corpus fits one page. -->
			{#if data.totalPages > 1}
				<div class="flex items-center justify-between gap-4 text-xs">
					{#if data.page > 1}
						<a
							href={buildUrl({ page: data.page - 1 })}
							class="rounded-md border border-border px-3 py-1 text-muted-foreground transition-colors hover:text-foreground active:scale-[0.98]"
							>← prev</a
						>
					{:else}
						<span class="px-3 py-1 text-muted-foreground/40">← prev</span>
					{/if}
					<span class="text-muted-foreground">page {data.page} / {data.totalPages}</span>
					{#if data.page < data.totalPages}
						<a
							href={buildUrl({ page: data.page + 1 })}
							class="rounded-md border border-border px-3 py-1 text-muted-foreground transition-colors hover:text-foreground active:scale-[0.98]"
							>next →</a
						>
					{:else}
						<span class="px-3 py-1 text-muted-foreground/40">next →</span>
					{/if}
				</div>
			{/if}
		</div>
	</div>

	<!-- Right rail: tags + sort (earendil's kit roles, admin shape). Folds to
	     the side; content curtains behind the width transition (item #6). -->
	<div
		class="hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block {postsRail.collapsed
			? 'w-9'
			: 'w-60'}"
	>
		{#if postsRail.collapsed}
			<button
				type="button"
				onclick={postsRail.toggle}
				aria-label="Open filters"
				class="flex w-9 flex-col items-center gap-3 rounded-lg border border-border bg-card py-3 text-muted-foreground transition-colors hover:text-foreground"
			>
				<PanelRightOpen class="size-4" />
				<span class="font-mono text-[10px] tracking-widest uppercase [writing-mode:vertical-rl]">
					filters{#if data.tag.length}
						· {data.tag.length}{/if}
				</span>
			</button>
		{:else}
			<aside
				transition:fade={{ duration: 120 }}
				use:reorderable={{ store: deskSections }}
				class="rail-scroll flex h-full w-60 flex-col gap-3 overflow-y-auto overscroll-contain"
				aria-label="Filters"
			>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<!-- dblclick reset is enhancement; keyboard moves live on each pane -->
				<div
					style="order:-1"
					class="flex items-center justify-between"
					title="Double-click resets pane order"
					ondblclick={deskSections.reset}
				>
					<p class="text-xs font-medium tracking-widest text-muted-foreground uppercase">filters</p>
					<Button
						type="button"
						variant="soft"
						class="rounded-full p-1"
						onclick={postsRail.toggle}
						aria-label="Collapse filters"
					>
						<PanelRightClose class="size-4" />
					</Button>
				</div>
				{@render filtersBody(true)}
			</aside>
		{/if}
	</div>

	{#snippet filtersBody(movable: boolean)}
		<SectionCard
			id="sort"
			reorderable={movable}
			label="sort"
			icon={ArrowUpDown}
			open={deskSections.isOpen('sort')}
			ontoggle={() => deskSections.toggle('sort')}
			onmove={(d) => deskSections.move('sort', d)}
			order={movable ? deskSections.pos('sort') : undefined}
		>
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Sort posts">
				{#each sortChips as chip (chip.label)}
					{@const on = data.sort === chip.sort && data.dir === chip.dir}
					<a
						href={searching ? undefined : buildUrl({ sort: chip.sort, dir: chip.dir })}
						aria-current={on ? 'true' : undefined}
						aria-disabled={searching || undefined}
						title={searching ? 'relevance order while searching' : undefined}
						class="flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors {searching
							? 'opacity-40'
							: on
								? 'border-brand bg-accent text-foreground'
								: 'border-border text-muted-foreground hover:text-foreground'}"
					>
						{#if chip.Icon}
							<chip.Icon class="size-3" />
						{/if}
						{chip.label}
					</a>
				{/each}
			</div>
		</SectionCard>

		<SectionCard
			id="dates"
			reorderable={movable}
			label="dates"
			icon={CalendarDays}
			open={deskSections.isOpen('dates')}
			ontoggle={() => deskSections.toggle('dates')}
			onmove={(d) => deskSections.move('dates', d)}
			order={movable ? deskSections.pos('dates') : undefined}
		>
			<DateRange
				from={data.from}
				to={data.to}
				onchange={(f, t) => void goto(buildUrl({ from: f ?? null, to: t ?? null }))}
			/>
		</SectionCard>

		<SectionCard
			id="tags"
			reorderable={movable}
			label="tags"
			icon={TagsIcon}
			open={deskSections.isOpen('tags')}
			ontoggle={() => deskSections.toggle('tags')}
			onmove={(d) => deskSections.move('tags', d)}
			order={movable ? deskSections.pos('tags') : undefined}
		>
			<!-- OR semantics, matching the public list contract. -->
			<div class="flex flex-wrap gap-1.5">
				{#each data.tags as t (t.name)}
					{@const on = data.tag.includes(t.name)}
					<a
						href={buildUrl({ toggleTag: t.name })}
						aria-current={on ? 'true' : undefined}
						class="flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-[11px] transition-colors {on
							? 'border-brand bg-accent text-foreground'
							: 'border-border text-muted-foreground hover:text-foreground'}"
					>
						{t.name}
						<span class="text-muted-foreground/60">{t.posts}</span>
					</a>
				{/each}
			</div>
		</SectionCard>

		<p class="text-xs leading-relaxed text-muted-foreground/60" style="order:999">
			filters ride the URL — the API does the work, the page never sorts
		</p>
	{/snippet}

	<!-- Phones: filters arrive as a bottom sheet, summoned by the row chip. -->
	<RailDrawer label="Filters" bind:open={filtersSheet} bind:trigger={filtersTrigger}>
		{@render filtersBody(false)}
	</RailDrawer>
</section>
