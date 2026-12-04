<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { tick, untrack } from 'svelte';
	import { importMarkdownFile } from '#lib/import-markdown.ts';
	import { slugify } from '#lib/slug.ts';
	import { client, errorText } from '#lib/api/client.ts';
	import type { PostDetailAdmin, PostDraft, PostSummaryAdmin, PostStatus } from '#lib/api/types.ts';
	import {
		Eye,
		Image as ImageIcon,
		Search,
		SearchX,
		Share2,
		SlidersHorizontal,
		Trash2,
		X
	} from 'lucide-svelte';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import DataTable, { type ContentColumn } from '#lib/components/content/data-table.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import DateRange from '#lib/components/DateRange.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import SharePostCard from '#lib/components/SharePostCard.svelte';
	import DeleteDialog from '#lib/components/DeleteDialog.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { editField, vocabSubmenu } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import { parseDateExpr } from '#lib/date-expr.ts';
	import { registerDockFab } from '#lib/dock-fab.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// The list keeps its desktop New post action and hands the same action to
	// the mobile dock's FAB, gated on content:manage exactly as the rail's
	// Compose plus and the palette's New post row (DESIGN-PORTAL §4.1/§5.1).
	const canManage = $derived(page.data?.principal?.scopes?.includes('content:manage') ?? false);
	registerDockFab({ id: 'posts.new-post', label: 'New post', href: '/posts/new' }, () => canManage);

	// One date grammar for the whole view (DESIGN-PORTAL §7: never mix formats
	// in one view). The frames print "Nov 22, 2026".
	const fmtFull = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
	const fmtShort = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
	const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
	const fmtDate = (iso: string | null) => (iso ? fmtFull.format(new Date(iso)) : 'Not published');
	const siteName = $derived(data.publicSiteUrl?.replace(/^https?:\/\//, '') ?? '');

	const statusChips: { label: string; value: PostStatus | null }[] = [
		{ label: 'All', value: null },
		{ label: 'Published', value: 'published' },
		{ label: 'Draft', value: 'draft' },
		{ label: 'Unpublished', value: 'unpublished' }
	];

	const STATUS_ITEMS = statusChips.map((chip) => ({
		value: chip.value ?? 'all',
		label: chip.label
	}));

	const STATUS_LABEL: Record<PostStatus, string> = {
		published: 'Published',
		draft: 'Draft',
		unpublished: 'Unpublished'
	};

	const SORT_OPTIONS = [
		{ id: 'newest', label: 'Newest', sort: 'updated', dir: 'desc' },
		{ id: 'oldest', label: 'Oldest', sort: 'updated', dir: 'asc' },
		{ id: 'title', label: 'Title', sort: 'title', dir: 'asc' }
	] as const;
	const SORT_ITEMS = SORT_OPTIONS.map((option) => ({ value: option.id, label: option.label }));

	// The select's three presets are the frame's menu. A header sort may rest
	// on `created`/`published` (the sortable columns stay the wire's four);
	// the closed trigger then names that order instead of lying about it.
	const capitalise = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
	const sortValue = $derived(
		data.sort === 'updated'
			? data.dir === 'desc'
				? 'newest'
				: 'oldest'
			: data.sort === 'title'
				? 'title'
				: ''
	);
	const sortLabel = $derived(
		sortValue
			? (SORT_OPTIONS.find((option) => option.id === sortValue)?.label ?? 'Newest')
			: `${capitalise(data.sort)} · ${data.dir === 'asc' ? 'oldest' : 'newest'}`
	);

	// Table columns: title first, metadata second, status last (§14.4). Dates
	// drop below lg; phones keep the primary cell and the trailing status.
	const columns: ContentColumn[] = [
		{ key: 'title', label: 'Title', grow: true, sortable: true },
		{ key: 'created', label: 'Created', width: '7.5rem', hideOnMobile: true, sortable: true },
		{ key: 'updated', label: 'Updated', width: '7.5rem', hideOnMobile: true, sortable: true },
		{ key: 'published', label: 'Published', width: '7rem', hideOnMobile: true, sortable: true },
		{ key: 'status', label: 'Status', width: '11rem' }
	];

	// Filters live in the URL (server load relays them to the API) — every
	// control is a link-equivalent, shareable and back-button clean.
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
	let searchInput = $state<HTMLInputElement | null>(null);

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
	// The navigation must not take the caret with it: SvelteKit 3's `reset:
	// false` leaves focus and scroll alone (its `keepFocus`/`noScroll` were
	// removed and now throw in dev), and `replace` keeps one history entry
	// per typed burst instead of one per keystroke commit.
	const SEARCH_NAV = { replace: true, reset: false } as const;
	function searchSoon() {
		clearTimeout(qTimer);
		qTimer = setTimeout(() => {
			qApplied = qInput.trim();
			void goto(buildUrl({ q: qApplied }), SEARCH_NAV);
		}, 250);
	}
	function clearSearch() {
		clearTimeout(qTimer);
		qInput = '';
		qApplied = '';
		void goto(buildUrl({ q: null }), SEARCH_NAV);
		// the clear chip unmounts with the value; the field is the next stop
		void tick().then(() => searchInput?.focus());
	}
	$effect(() => () => clearTimeout(qTimer));

	// Only a published post has a public URL worth sharing; a draft or an
	// unpublished post is not on the site. No public site wired = no share
	// affordance at all (an invented origin is worse than a missing button).
	const shareUrl = (post: PostSummaryAdmin): string | null =>
		data.publicSiteUrl && post.status === 'published'
			? `${data.publicSiteUrl}/posts/${post.slug}`
			: null;

	/* ── The peek (the post-detail frame's right-side read): a row click or
	   the title opens a client-side detail fetch — no route change, the desk
	   stays where it is. The panel carries the real verbs (Open editor,
	   Unpublish, Delete, Share); the eye keeps the full read view. Esc closes
	   and hands focus back to the row's title control. ─────────────────── */
	let peekSlug = $state<string | null>(null);
	let peekPost = $state<PostDetailAdmin | null>(null);
	let peekError = $state('');
	let peekActionError = $state('');
	let peekBusy = $state(false);
	let peekShareOpen = $state(false);
	let confirmDelete = $state(false);
	let peekPanel = $state<HTMLElement | null>(null);
	// The row's title control, never the (non-focusable) row itself: closing
	// returns the caret where the read started.
	let peekRestore = $state<HTMLElement | null>(null);
	let peekToken = 0;

	const peekShareUrl = $derived(
		peekPost && peekPost.status === 'published' ? (shareUrl(peekPost) ?? null) : null
	);
	const peekStatusLabel = $derived(peekPost ? STATUS_LABEL[peekPost.status] : '');

	async function loadPeek(slug: string) {
		const token = ++peekToken;
		peekError = '';
		try {
			const post = await client.getPost(slug);
			if (token === peekToken) peekPost = post;
		} catch (e) {
			if (token === peekToken) peekError = errorText(e);
		}
	}

	/** Opens the peek from a row click or its title. The event's target names
	 *  the restore point when it is a control; a bare row click resolves to
	 *  that row's title link. */
	function openPeek(slug: string, event?: MouseEvent) {
		const target = event?.currentTarget as HTMLElement | null;
		const row = target?.closest('[role="row"]');
		peekRestore =
			(target && target.getAttribute('role') !== 'row'
				? target
				: row?.querySelector<HTMLElement>('[data-post-title]')) ?? null;
		peekSlug = slug;
		peekPost = null;
		peekError = '';
		peekActionError = '';
		peekShareOpen = false;
		void loadPeek(slug);
		// Keyboard readers land inside the panel; Esc brings them back.
		void tick().then(() => peekPanel?.focus());
	}

	function closePeek(restoreFocus = true) {
		if (peekSlug === null) return;
		peekToken++; // a late fetch must not repaint a closed panel
		peekSlug = null;
		peekPost = null;
		peekError = '';
		peekActionError = '';
		peekShareOpen = false;
		peekBusy = false;
		confirmDelete = false;
		const target = peekRestore;
		peekRestore = null;
		if (restoreFocus && target) {
			void tick().then(() => {
				if (target.isConnected) target.focus();
			});
		}
	}

	function onPeekKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || peekSlug === null) return;
		// Anything layered over the peek owns its own dismissal: the delete
		// dialog, the share popover, the toolbar's selects, the palette.
		// Esc must close THAT, never the panel behind it.
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (
			confirmDelete ||
			peekShareOpen ||
			target?.closest(
				'[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"], [data-slot="popover-content"], [data-slot="select-content"], [data-palette-mode]'
			)
		) {
			return;
		}
		event.preventDefault();
		closePeek();
	}

	async function unpublishPeek() {
		if (!peekPost || peekPost.status !== 'published' || peekBusy) return;
		const slug = peekPost.slug;
		peekBusy = true;
		peekActionError = '';
		try {
			const updated = await client.unpublishPost(slug);
			// a close mid-flight must not repaint the desk's stale copy
			if (peekSlug === slug) peekPost = updated;
			flash({ kind: 'ok', title: 'Unpublished', description: 'off the shelf — draft again' });
			await invalidateAll();
			// The Unpublish verb unmounts with the new status; land focus on
			// the still-open panel instead of dropping it to the body.
			if (peekSlug === slug) void tick().then(() => peekPanel?.focus());
		} catch (e) {
			// relay honesty: lumen's copy renders verbatim
			if (peekSlug === slug) peekActionError = errorText(e);
			flash({
				kind: 'danger',
				title: 'Unpublish failed',
				description: errorText(e),
				sticky: true
			});
		} finally {
			peekBusy = false;
		}
	}

	async function deletePeek() {
		if (!peekPost) return;
		const slug = peekPost.slug;
		// The deleted row is about to leave the list: remember its neighbour
		// (next, else previous) so focus has an honest landing place. Without
		// this, focus fell to <body> the moment the confirm closed.
		const titles = [...document.querySelectorAll<HTMLElement>('[data-post-title]')];
		const index = peekRestore ? titles.indexOf(peekRestore) : -1;
		const neighbour = index >= 0 ? (titles[index + 1] ?? titles[index - 1] ?? null) : null;
		await client.deletePost(slug);
		closePeek(false); // the row is about to disappear with it
		await invalidateAll();
		const landing = neighbour?.isConnected
			? neighbour
			: (document.querySelector<HTMLElement>('[data-post-title]') ?? searchInput);
		landing?.focus();
		flash({ kind: 'ok', title: 'Deleted', description: 'gone from every list and read' });
	}

	const hasFilters = $derived(
		data.statusFilter !== null ||
			data.tag.length > 0 ||
			!!data.q ||
			!!data.from ||
			!!data.to ||
			data.sort !== 'updated' ||
			data.dir !== 'desc'
	);
	const filterCount = $derived(data.tag.length + (data.from ? 1 : 0) + (data.to ? 1 : 0));

	/* ── The overlays: desktop Filters popover, phone sheet, row share card.
	   All three close when the URL moves under them (a filter pick is a
	   navigation; a stale card must not float over the next result set). ── */
	let filtersOpen = $state(false);
	let filtersSheet = $state(false);
	let filtersTrigger = $state<HTMLElement | null>(null);
	let shareSlug = $state<string | null>(null);
	$effect(() => {
		void page.url.search;
		filtersOpen = false;
		filtersSheet = false;
		shareSlug = null;
		// A new result set invalidates the peek's copy. Focus is not pulled
		// back: the URL moved because the reader acted somewhere else. The
		// close runs untracked — reading the peek's own state here would make
		// OPENING it rerun this effect and close it again.
		untrack(() => closePeek(false));
	});

	/* ── Palette = this page's control surface (§7 parity, control-center
	   round 3): everything the toolbar does, ⌘K does — and every command
	   closes over buildUrl, the ONE query-string truth the API filters read.
	   State is read EAGERLY at the top of the effect so the registrations
	   re-run when a filter flips: the ✓ marks must be live, not
	   closure-lucky. ───────────────────────────────────────────────────── */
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
				// OR semantics, like the toolbar chips: toggle keeps the palette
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
				vocab: SORT_OPTIONS.map((option) => ({ name: option.label })),
				isOn: (n) =>
					SORT_OPTIONS.some(
						(option) => option.label === n && `${option.sort}·${option.dir}` === sortNow
					),
				pick: (n) => {
					const option = SORT_OPTIONS.find((x) => x.label === n);
					if (option) void goto(buildUrl({ sort: option.sort, dir: option.dir }));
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
</script>

<svelte:head>
	<title>Posts · mellon</title>
</svelte:head>

<svelte:window onkeydown={onPeekKeydown} />

<div class="flex flex-col gap-4">
	<PageHeader title="Posts" subtitle="Write, publish, and tend the blog.">
		{#snippet actions()}
			<Button
				type="button"
				variant="quiet"
				class="h-10 rounded-lg px-4 text-[13px] text-foreground"
				onclick={() => fileInput?.click()}
				disabled={importing}
			>
				{importing ? 'importing…' : 'Import'}
			</Button>
			<input
				bind:this={fileInput}
				type="file"
				accept=".md,.markdown,.txt"
				class="hidden"
				aria-label="Import a markdown file"
				onchange={(e) => void onImportFile(e)}
			/>
			{#if canManage}
				<Button
					href="/posts/new"
					variant="primary"
					class="h-10 rounded-md bg-foreground px-4 text-[13px] text-background hover:bg-foreground/90 max-lg:hidden"
				>
					New post
				</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if importError}
		<p class="text-xs leading-relaxed text-danger" role="alert">import: {importError}</p>
	{/if}

	<!-- Toolbar (§14.4): search leads on desktop, the compact controls ride the
	     same line; phones stack the search and keep the status chips scrollable
	     with the sheet trigger on the row's far edge. -->
	<div class="flex shrink-0 flex-col gap-3">
		<div class="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
			<!-- Engine search: debounced into the URL (?q=), lumen routes it to
			     Meilisearch — typo-tolerant over the whole corpus, facets honored,
			     order becomes relevance. -->
			<div class="relative min-w-0 grow">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					type="text"
					bind:ref={searchInput}
					bind:value={qInput}
					oninput={searchSoon}
					autocomplete="off"
					aria-label="Search posts"
					placeholder="Search posts: title, body, tags"
					class="h-11 w-full py-2 pr-9 pl-10 text-[13px] placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-brand/40 lg:h-9"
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

			<!-- Desktop: the frame's compact Status / Sort / Filters trio. -->
			<div class="hidden shrink-0 items-center gap-2 lg:flex">
				<Select.Root
					type="single"
					items={STATUS_ITEMS}
					value={data.statusFilter ?? 'all'}
					onValueChange={(value) =>
						void goto(buildUrl({ status: value === 'all' ? null : (value as PostStatus) }))}
				>
					<Select.Trigger
						size="sm"
						aria-label="Filter by status"
						class="h-9 gap-2 rounded-lg bg-card px-3"
					>
						<span class="flex items-baseline gap-1.5">
							<span class="text-[13px] text-muted-foreground">Status</span>
							<span class="text-[13px] font-medium text-foreground">
								{data.statusFilter ? STATUS_LABEL[data.statusFilter] : 'All'}
							</span>
						</span>
					</Select.Trigger>
					<Select.Content>
						{#each STATUS_ITEMS as item (item.value)}
							<Select.Item value={item.value} label={item.label} />
						{/each}
					</Select.Content>
				</Select.Root>

				<!-- While ?q= lives, lumen's engine owns the order (relevance); a
				     sort pick would be silently dropped, so the control rests —
				     the same guard as the header sort buttons below. -->
				<Select.Root
					type="single"
					items={SORT_ITEMS}
					value={sortValue}
					disabled={searching}
					onValueChange={(value) => {
						const option = SORT_OPTIONS.find((x) => x.id === value);
						if (option) void goto(buildUrl({ sort: option.sort, dir: option.dir }));
					}}
				>
					<Select.Trigger
						size="sm"
						aria-label="Sort posts"
						title={searching ? 'relevance order while searching' : undefined}
						class="h-9 gap-2 rounded-lg bg-card px-3"
					>
						<span class="flex items-baseline gap-1.5">
							<span class="text-[13px] text-muted-foreground">Sort</span>
							<span class="text-[13px] font-medium text-foreground">{sortLabel}</span>
						</span>
					</Select.Trigger>
					<Select.Content>
						{#each SORT_ITEMS as item (item.value)}
							<Select.Item value={item.value} label={item.label} />
						{/each}
					</Select.Content>
				</Select.Root>

				<Popover.Root bind:open={filtersOpen}>
					<Popover.Trigger
						class="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-4 text-[13px] text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
					>
						Filters
						{#if filterCount}
							<span
								class="grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 font-mono text-[9px] text-primary-foreground"
								>{filterCount}</span
							>
						{/if}
					</Popover.Trigger>
					<Popover.Content
						align="end"
						side="bottom"
						class="w-80 rounded-lg border border-border bg-card p-4 shadow-xl"
					>
						{@render filtersBody(true)}
					</Popover.Content>
				</Popover.Root>
			</div>
		</div>

		<!-- Phones: status chips + the Filters sheet trigger (the existing
		     tag/date surface). One line, scrollable, no wrap (§9). -->
		<div class="flex min-w-0 items-center gap-2 lg:hidden">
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
						class="flex h-9 shrink-0 items-center rounded-lg border px-4 text-[13px] font-medium whitespace-nowrap transition-colors {active
							? 'border-transparent bg-accent-subtle text-brand'
							: 'border-border bg-card text-muted-foreground hover:text-foreground'}"
					>
						{chip.label}
					</a>
				{/each}
			</div>
			<Button
				type="button"
				variant="quiet"
				class="relative h-9 shrink-0 gap-1.5 rounded-lg px-3.5 text-[13px] text-foreground {filterCount
					? 'border-brand bg-accent-subtle'
					: ''}"
				bind:ref={filtersTrigger}
				onclick={() => (filtersSheet = true)}
				aria-haspopup="dialog"
				aria-expanded={filtersSheet}
				aria-label={filterCount ? `Open filters, ${filterCount} active` : 'Open filters'}
				title="Filters"
			>
				<SlidersHorizontal class="size-4" aria-hidden="true" />
				Filters
				{#if filterCount}
					<span
						class="grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 font-mono text-[9px] text-primary-foreground"
						>{filterCount}</span
					>
				{/if}
			</Button>
		</div>

		<!-- The engine answers in its own voice: count of the FULL match set,
		     and the order it picked. Sort controls below rest while q lives. -->
		{#if data.q}
			<p class="text-xs leading-relaxed text-muted-foreground" role="status">
				engine results · {data.total} matching “{data.q}” · order is relevance
			</p>
		{/if}
	</div>

	<!-- The list: a columnar table at lg+, stacked 44px+ rows below it — one
	     loop, so the two never drift (§14.4). The title link's ::after spans
	     the row; the share control sits above that overlay with z-10, and the
	     keyboard path is each link/button itself. -->
	<DataTable
		{columns}
		rows={data.posts}
		rowKey={(post) => post.slug}
		label="Posts"
		sortKey={data.sort}
		sortDir={data.dir}
		onSort={searching ? undefined : (key) => void goto(sortUrl(key as typeof data.sort))}
		onRowClick={(post, event) => {
			// The eye and the share chip own their clicks; everything else on
			// the row opens the peek (DESIGN-PORTAL §14.4).
			const hit = event.target as HTMLElement | null;
			if (hit?.closest('a,button')) return;
			openPeek(post.slug, event);
		}}
		rowClass={(post) =>
			peekSlug === post.slug
				? 'relative bg-accent py-3 transition-colors focus-within:bg-accent hover:bg-accent'
				: 'relative py-3 transition-colors focus-within:bg-accent/30 hover:bg-accent/30'}
	>
		{#snippet cell(post: PostSummaryAdmin, column: ContentColumn)}
			{#if column.key === 'title'}
				<!-- The title is a REAL link to the read view, so copy-link and
				     open-in-new-tab keep working; a plain activation previews
				     instead of navigating. Its hit area spans the row, so a
				     pointer click anywhere but the trailing controls lands here. -->
				<a
					href="/posts/{post.slug}/view"
					data-post-title
					aria-controls={peekSlug === post.slug ? 'post-peek' : undefined}
					aria-expanded={peekSlug === post.slug}
					onclick={(event) => {
						if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
						event.preventDefault();
						openPeek(post.slug, event);
					}}
					class="text-[15px] leading-5 font-semibold tracking-tight text-foreground after:absolute after:inset-0 after:content-[''] focus-visible:underline"
				>
					{post.title}
				</a>
				<p class="mt-0.5 truncate text-[11px] leading-4 text-muted-foreground">
					{fmtShort.format(new Date(post.updatedAt))} · rev {post.rev}
				</p>
			{:else if column.key === 'created'}
				<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
					{fmtDate(post.createdAt)}
				</span>
			{:else if column.key === 'updated'}
				<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
					{fmtDate(post.updatedAt)}
				</span>
			{:else if column.key === 'published'}
				<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
					{fmtDate(post.publishedAt)}
				</span>
			{:else if column.key === 'status'}
				{@const url = shareUrl(post)}
				<div class="flex items-center justify-end gap-1.5 lg:justify-start">
					<StatusBadge label={STATUS_LABEL[post.status]} tone={post.status} />
					<!-- The read-only door: every status opens the view surface; the
					     title keeps the editor, this eye opens the article. -->
					<a
						href="/posts/{post.slug}/view"
						aria-label="View {post.title}"
						title="View post"
						class="touch-target relative z-10 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
					>
						<Eye class="size-4" aria-hidden="true" />
					</a>
					{#if url}
						<Popover.Root
							open={shareSlug === post.slug}
							onOpenChange={(open) => (shareSlug = open ? post.slug : null)}
						>
							<Popover.Trigger
								aria-label="Share {post.title}"
								title="Share"
								class="touch-target relative z-10 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
							>
								<Share2 class="size-4" aria-hidden="true" />
							</Popover.Trigger>
							<Popover.Content
								align="end"
								side="bottom"
								class="w-auto border-0 bg-transparent p-0 shadow-none ring-0"
							>
								<SharePostCard title={post.title} {url} onclose={() => (shareSlug = null)} />
							</Popover.Content>
						</Popover.Root>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#snippet empty()}
			{#if data.total === 0 && !hasFilters}
				<EmptyState
					icon={SearchX}
					title="No posts yet"
					description="The corpus is empty. Write the first post and it will land here."
				>
					{#snippet action()}
						{#if canManage}
							<Button href="/posts/new" variant="primary" size="mobile">New post</Button>
						{/if}
					{/snippet}
				</EmptyState>
			{:else}
				<EmptyState
					icon={SearchX}
					title={data.q ? `Nothing matches “${data.q}”` : 'Nothing matches these filters'}
					description="Clear the filters to see the whole corpus again."
				>
					{#snippet action()}
						<Button href="/posts" variant="quiet" size="mobile">Clear filters</Button>
					{/snippet}
				</EmptyState>
			{/if}
		{/snippet}

		{#snippet footer()}
			{@const start = (data.page - 1) * data.pageSize + 1}
			{@const end = Math.min(data.page * data.pageSize, data.total)}
			<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
				{start}–{end} of {data.total}
			</span>
			{#if data.totalPages > 1}
				<div class="flex items-center gap-2">
					{#if data.page > 1}
						<a
							href={buildUrl({ page: data.page - 1 })}
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-foreground transition-colors hover:bg-muted"
							>← prev</a
						>
					{:else}
						<span
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-muted-foreground/40"
							aria-disabled="true">← prev</span
						>
					{/if}
					{#if data.page < data.totalPages}
						<a
							href={buildUrl({ page: data.page + 1 })}
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-foreground transition-colors hover:bg-muted"
							>next →</a
						>
					{:else}
						<span
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-muted-foreground/40"
							aria-disabled="true">next →</span
						>
					{/if}
				</div>
			{/if}
		{/snippet}
	</DataTable>

	<!-- The peek: the row's read-before-edit door (the post-detail frame's
	     right-side panel). Client-fetched detail, real verbs, no route move. -->
	{#if peekSlug !== null}
		<aside
			bind:this={peekPanel}
			id="post-peek"
			tabindex="-1"
			aria-label="Post preview"
			class="fixed inset-x-0 top-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 flex flex-col overflow-hidden border-border bg-card shadow-2xl outline-none lg:inset-x-auto lg:top-14 lg:right-0 lg:bottom-0 lg:z-30 lg:w-[360px] lg:max-w-[94vw] lg:border-l"
		>
			<header
				class="flex items-center justify-between gap-2 border-b border-border px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3"
			>
				<span
					class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
				>
					post
				</span>
				<div class="flex items-center gap-1.5">
					{#if peekPost && peekPost.status === 'published'}
						<Popover.Root bind:open={peekShareOpen}>
							<Popover.Trigger
								aria-label="Share post"
								title="Share post"
								class="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
							>
								<Share2 class="size-4" aria-hidden="true" />
							</Popover.Trigger>
							<Popover.Content
								align="end"
								side="bottom"
								class="w-auto border-0 bg-transparent p-0 shadow-none ring-0"
							>
								{#if peekShareUrl}
									<SharePostCard
										title={peekPost.title}
										url={peekShareUrl}
										onclose={() => (peekShareOpen = false)}
									/>
								{:else}
									<div class="w-72 rounded-lg border border-border bg-card p-3">
										<p class="text-xs font-medium text-foreground">Share</p>
										<p class="mt-1 text-[11px] leading-4 text-muted-foreground">
											The public site URL is not configured yet, so there is no share link. Set
											<code class="font-mono">PUBLIC_SITE_URL</code> on the server.
										</p>
									</div>
								{/if}
							</Popover.Content>
						</Popover.Root>
					{/if}
					<button
						type="button"
						aria-label="Close preview"
						title="Close preview"
						onclick={() => closePeek()}
						class="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
					>
						<X class="size-4" aria-hidden="true" />
					</button>
				</div>
			</header>

			{#if peekError}
				<div class="flex flex-col items-start gap-2 p-4" role="alert">
					<p class="text-xs leading-5 text-danger">{peekError}</p>
					<Button type="button" variant="quiet" onclick={() => peekSlug && void loadPeek(peekSlug)}>
						Retry
					</Button>
				</div>
			{:else if !peekPost}
				<!-- Announced, not silent: the panel speaks while the wire reads. -->
				<div class="flex flex-col gap-2 px-4 py-6" role="status" aria-live="polite">
					<p class="text-xs text-muted-foreground">reading post…</p>
				</div>
			{:else}
				<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
					<div class="flex flex-col gap-2">
						<h2 class="text-lg leading-6 font-semibold tracking-tight">{peekPost.title}</h2>
						<div class="flex flex-wrap items-center gap-1.5">
							<StatusBadge label={peekStatusLabel} tone={peekPost.status} />
							{#each peekPost.tags as tag (tag)}
								<span
									class="rounded-sm border border-border bg-accent-subtle px-2 py-0.5 font-mono text-[10px] text-foreground"
								>
									{tag}
								</span>
							{/each}
						</div>
					</div>

					<dl class="flex flex-col gap-2 text-[11px] leading-4">
						{@render metaRow('Published', fmtDate(peekPost.publishedAt))}
						{@render metaRow('Slug', peekPost.slug)}
						{@render metaRow('Reading time', `${peekPost.readTime} min`)}
						{@render metaRow('Revision', `rev ${peekPost.rev}`)}
					</dl>

					{#if peekPost.preview || peekPost.subtitle}
						<p class="text-xs leading-5 text-muted-foreground">
							{peekPost.preview || peekPost.subtitle}
						</p>
					{/if}

					<div class="flex flex-col gap-2 border-t border-border/70 pt-4">
						<p
							class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
						>
							thumbnail
						</p>
						{#if peekPost.thumbnail}
							<img
								src={peekPost.thumbnail}
								alt="Cover for {peekPost.title}"
								class="h-24 w-full rounded-md border border-border object-cover"
							/>
						{:else}
							<div
								class="flex h-24 w-full items-center justify-center rounded-md border border-border bg-muted"
								aria-label="No cover image"
								role="img"
							>
								<ImageIcon class="size-5 text-muted-foreground/50" aria-hidden="true" />
							</div>
						{/if}
					</div>

					<div class="flex flex-col gap-2 border-t border-border/70 pt-4">
						<p
							class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
						>
							timeline
						</p>
						<dl class="flex flex-col gap-2 text-[11px] leading-4">
							{@render metaRow('Created', fmtDate(peekPost.createdAt))}
							{@render metaRow('Published', fmtDate(peekPost.publishedAt))}
							{@render metaRow('Updated', fmtDate(peekPost.updatedAt))}
							{@render metaRow('Revision', `rev ${peekPost.rev}`)}
						</dl>
					</div>
				</div>

				<div class="flex flex-col gap-2 border-t border-border p-4">
					{#if peekActionError}
						<p class="rounded-sm bg-danger/10 px-2 py-1 text-[11px] text-danger" role="alert">
							{peekActionError}
						</p>
					{/if}
					<Button
						href={`/posts/${peekPost.slug}`}
						variant="primary"
						class="w-full justify-center bg-foreground text-background hover:bg-foreground/90"
					>
						Open editor
					</Button>
					{#if peekPost.status === 'published'}
						<Button
							type="button"
							variant="quiet"
							class="w-full justify-center"
							disabled={peekBusy}
							onclick={() => void unpublishPeek()}
						>
							{peekBusy ? 'Unpublishing…' : 'Unpublish'}
						</Button>
					{/if}
					<Button
						type="button"
						variant="danger"
						class="w-full justify-center border-danger/40 text-danger"
						onclick={() => (confirmDelete = true)}
					>
						<Trash2 class="size-3.5" aria-hidden="true" />
						Delete
					</Button>
					<p class="font-mono text-[9px] leading-4 text-muted-foreground">
						edited
						{fmtDate(peekPost.updatedAt)}
						{fmtTime.format(new Date(peekPost.updatedAt))}
						{#if peekPost.status === 'published'}
							{#if siteName}
								· live on {siteName}
							{:else}
								· public URL not configured
							{/if}
						{:else}
							· not on the public site
						{/if}
					</p>
				</div>
			{/if}
		</aside>
	{/if}

	{#if confirmDelete && peekPost}
		<DeleteDialog
			heading={`Delete “${peekPost.title}”?`}
			description="The post leaves the desk and the public site. lumen soft-deletes the row; media is retained until the GC window."
			confirmText={peekPost.slug}
			submitText="Delete this post"
			onConfirm={deletePeek}
			onClose={() => (confirmDelete = false)}
		/>
	{/if}
</div>

{#snippet metaRow(label: string, value: string)}
	<div class="flex items-baseline justify-between gap-3">
		<dt class="shrink-0 text-muted-foreground">{label}</dt>
		<dd class="min-w-0 truncate text-right font-mono text-foreground/90" title={value}>{value}</dd>
	</div>
{/snippet}

{#snippet filtersBody(scrollTags: boolean)}
	<div class="flex flex-col gap-4">
		<div class="flex flex-col gap-2">
			<p class="text-[10px] leading-3 font-medium tracking-widest text-muted-foreground uppercase">
				Tags
			</p>
			<!-- OR semantics, matching the public list contract. The corpus can
			     carry many tags; inside the desktop popover the list scrolls in a
			     fixed band (the sheet below has its own scroll), so neither
			     surface can outgrow the viewport. -->
			<div class="flex flex-wrap gap-1.5 {scrollTags ? 'max-h-48 overflow-y-auto pr-1' : ''}">
				{#each data.tags as tag (tag.name)}
					{@const on = data.tag.includes(tag.name)}
					<a
						href={buildUrl({ toggleTag: tag.name })}
						aria-current={on ? 'true' : undefined}
						class="flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[11px] transition-colors {on
							? 'border-brand bg-accent text-foreground'
							: 'border-border text-muted-foreground hover:text-foreground'}"
					>
						{tag.name}
						<span class="text-muted-foreground/60">{tag.posts}</span>
					</a>
				{/each}
			</div>
		</div>

		<div class="flex flex-col gap-2">
			<p class="text-[10px] leading-3 font-medium tracking-widest text-muted-foreground uppercase">
				Dates
			</p>
			<DateRange
				from={data.from}
				to={data.to}
				onchange={(from, to) => void goto(buildUrl({ from: from ?? null, to: to ?? null }))}
			/>
		</div>

		{#if hasFilters}
			<a
				href="/posts"
				class="w-fit text-xs text-muted-foreground transition-colors hover:text-foreground"
			>
				Clear filters
			</a>
		{/if}
	</div>
{/snippet}

<!-- Phones: the tag/date filters arrive as a bottom sheet, summoned by the
     toolbar's Filters chip (the existing sheet grammar). -->
<RailDrawer label="Filters" bind:open={filtersSheet} bind:trigger={filtersTrigger}>
	{@render filtersBody(false)}
</RailDrawer>
