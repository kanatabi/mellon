<script lang="ts">
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ArrowDownWideNarrow,
		ArrowUpNarrowWide,
		Check,
		ChevronDown,
		Eye,
		EyeOff,
		Images,
		LayoutGrid,
		Link,
		Plus,
		SlidersHorizontal,
		Table,
		X,
		ArrowUpDown,
		CalendarDays,
		Folder,
		Search
	} from 'lucide-svelte';
	import { onMount } from 'svelte';
	import { SvelteURLSearchParams, SvelteSet } from 'svelte/reactivity';
	import Combobox from '#lib/components/Combobox.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import DateRange from '#lib/components/DateRange.svelte';
	import ImagePicker from '#lib/components/ImagePicker.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import DataTable, { type ContentColumn } from '#lib/components/content/data-table.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import { client } from '#lib/api/client.ts';
	import SectionCard from '#lib/components/SectionCard.svelte';
	import { photosSections } from '#lib/sections.svelte.ts';
	import { editField, stateToggle, vocabSubmenu } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import { parseDateExpr } from '#lib/date-expr.ts';
	import type { Command } from '#lib/commands.ts';
	import type { AdminPhoto } from '#lib/api/types.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	/* ── Curation overlays ───────────────────────────────────────────────────
	   Mutations are optimistic (edit a per-id overlay, fire updatePhoto, revert
	   on failure) so tiles never reload out from under the keyboard. Server
	   data stays the base truth; the mock singleton keeps them consistent. */
	let edits = $state<Record<string, { gallery?: boolean; collection?: string | null }>>({});
	const rows = $derived(
		data.photos.map((p) => (edits[p.id] ? { ...p, ...edits[p.id] } : p)) as AdminPhoto[]
	);
	let message = $state('');

	async function patch(id: string, next: { gallery?: boolean; collection?: string | null }) {
		const prev = edits[id];
		edits[id] = { ...(prev ?? {}), ...next };
		try {
			await client.updatePhoto(id, next);
			message = 'saved';
		} catch (e) {
			if (prev) edits[id] = prev;
			else
				edits = Object.fromEntries(Object.entries(edits).filter(([k]) => k !== id)) as typeof edits;
			message = e instanceof Error ? e.message : 'update failed';
		}
		setTimeout(() => (message = ''), 2500);
	}

	/* ── Bulk selection ─────────────────────────────────────────────────────── */
	const selection = new SvelteSet<string>();
	const selectedIds = $derived([...selection]);
	// selection is a per-page context: any query change (filter, sort, page)
	// clears it so a bulk apply can never hit invisible rows
	$effect(() => {
		void page.url.search;
		selection.clear();
	});
	function toggleSelect(id: string) {
		if (selection.has(id)) selection.delete(id);
		else selection.add(id);
	}
	function selectAll() {
		if (selection.size === rows.length) selection.clear();
		else for (const p of rows) selection.add(p.id);
	}
	async function bulk(next: { gallery?: boolean; collection?: string | null }) {
		const ids = selectedIds;
		if (!ids.length) return;
		for (const id of ids) await patch(id, next);
	}

	/** Copy the serving URL — the same door the picker's row action offers,
	 *  now on both photos views (owner call). Relative mock-era src becomes
	 *  absolute so what lands on the clipboard is always paste-ready. */
	async function copyLink(p: AdminPhoto) {
		try {
			await navigator.clipboard.writeText(new URL(p.src, location.origin).href);
			message = 'link copied';
		} catch {
			message = 'clipboard blocked by the browser';
		}
		setTimeout(() => (message = ''), 2500);
	}

	/* ── Filters ride the URL (the API filters, never this page) ───────────── */
	type PhotoSort = 'created' | 'title' | 'collection';
	function buildUrl(opts: {
		toggleCollection?: string;
		q?: string | null;
		gallery?: boolean | null;
		from?: string | null;
		to?: string | null;
		sort?: PhotoSort;
		dir?: 'asc' | 'desc';
		page?: number;
	}): string {
		const sp = new SvelteURLSearchParams(page.url.searchParams.toString());
		// any filter/sort change resets pagination (owner rule — a stale page
		// behind new filters is an empty void that feels broken)
		let touchesQuery = false;
		if (opts.toggleCollection) {
			const cur = sp.getAll('collection');
			sp.delete('collection');
			const next = cur.includes(opts.toggleCollection)
				? cur.filter((c) => c !== opts.toggleCollection)
				: [...cur, opts.toggleCollection];
			for (const c of next) sp.append('collection', c);
			touchesQuery = true;
		}
		if ('q' in opts) {
			// empty/whitespace clears the param — absent q IS the SQL browse door
			if (opts.q?.trim()) sp.set('q', opts.q.trim());
			else sp.delete('q');
			touchesQuery = true;
		}
		if ('gallery' in opts) {
			if (opts.gallery === true) sp.set('gallery', '1');
			else if (opts.gallery === false) sp.set('gallery', '0');
			else sp.delete('gallery');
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
			if (opts.sort === 'created' && dir === 'desc') {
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
		return `/photos${qs ? `?${qs}` : ''}`;
	}

	const sortChips = [
		{ label: 'Newest', sort: 'created', dir: 'desc', Icon: ArrowDownWideNarrow },
		{ label: 'Oldest', sort: 'created', dir: 'asc', Icon: ArrowUpNarrowWide },
		{ label: 'Alt', sort: 'title', dir: 'asc', Icon: undefined },
		{ label: 'Collection', sort: 'collection', dir: 'asc', Icon: undefined }
	] as const;
	const sortItems = sortChips.map((chip) => ({ value: chip.label, label: chip.label }));
	// The closed select names the ACTUAL order, including a direction the
	// table header flipped to (title/collection desc have no chip).
	const sortValue = $derived(
		data.sort === 'created'
			? data.dir === 'asc'
				? 'Oldest'
				: 'Newest'
			: data.sort === 'title'
				? 'Alt'
				: 'Collection'
	);
	const sortLabel = $derived(
		data.sort === 'created'
			? data.dir === 'asc'
				? 'Oldest'
				: 'Newest'
			: data.sort === 'title'
				? data.dir === 'asc'
					? 'Alt A–Z'
					: 'Alt Z–A'
				: data.dir === 'asc'
					? 'Collection A–Z'
					: 'Collection Z–A'
	);

	/* ── Engine search (lumen M3 desk round): the input is LOCAL, the URL is
	   the truth. ~250ms debounce → goto; empty commits drop the param (the
	   SQL browse door reopens). Back button / palette "clear" move the URL
	   under us — the resync effect adopts a q it didn't send. While q lives
	   the engine ignores sort AND the date window (PhotoDoc carries no date
	   attribute) — those controls rest until the field clears. ────────────── */
	const searching = $derived(!!data.q);
	// Seed once from the URL — the resync effect below owns any drift.
	// svelte-ignore state_referenced_locally
	let qInput = $state(data.q ?? '');
	// svelte-ignore state_referenced_locally
	let qApplied = data.q ?? ''; // what we last pushed to (or read from) the URL
	let qTimer: ReturnType<typeof setTimeout> | undefined;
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
		data.activeCollections.length > 0 ||
			!!data.q ||
			data.gallery !== undefined ||
			!!data.from ||
			!!data.to ||
			data.sort !== 'created' ||
			data.dir !== 'desc'
	);

	/* ── Palette = this page's control surface (§7 parity, control-center
	   round 3 — the photos twin of the posts registrations): filters, sort,
	   dates AND the view segment, all closing over buildUrl/setView. Bulk
	   SELECTION stays out — spatial state has no palette shape (exemption). ── */
	$effect(() => {
		const galNow = data.gallery === undefined ? 'any' : data.gallery ? 'in gallery' : 'hidden';
		const colsNow = data.activeCollections;
		const qNow = data.q ?? '';
		const sortNow = `${data.sort}·${data.dir}`;
		const cmds: Command[] = [
			vocabSubmenu({
				id: 'photos.gallery',
				title: 'Filter gallery',
				vocab: [{ name: 'any' }, { name: 'in gallery' }, { name: 'hidden' }],
				isOn: (n) => galNow === n,
				pick: (n) =>
					void goto(buildUrl({ gallery: n === 'any' ? null : n === 'in gallery' ? true : false }))
			}),
			vocabSubmenu({
				id: 'photos.collection',
				title: 'Filter collections',
				vocab: data.collections.map((c) => ({
					name: c.name,
					hint: `${c.photos} ${c.photos === 1 ? 'photo' : 'photos'}`
				})),
				isOn: (n) => colsNow.includes(n),
				pick: (n) => void goto(buildUrl({ toggleCollection: n }))
			}),
			// engine search is a filter like any other: the buffer commits through
			// buildUrl, so ⌘K and the desk input can never disagree (§7 parity)
			editField({
				id: 'photos.search',
				title: 'Search the library',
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
				id: 'photos.dates',
				title: 'Set date range',
				pill: 'dates',
				date: true,
				range: true,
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
				id: 'photos.sort',
				title: 'Sort by',
				vocab: sortChips.map((c) => ({ name: c.label })),
				isOn: (n) => sortChips.some((c) => c.label === n && `${c.sort}·${c.dir}` === sortNow),
				pick: (n) => {
					const c = sortChips.find((x) => x.label === n);
					if (c) void goto(buildUrl({ sort: c.sort, dir: c.dir }));
				}
			}),
			stateToggle({
				id: 'photos.view',
				title: 'Toggle view',
				on: view === 'table',
				onHint: 'table',
				offHint: 'tiles',
				keepOpen: true,
				run: () => setView(view === 'table' ? 'tiles' : 'table')
			}),
			...(hasFilters
				? [
						{
							id: 'photos.clear',
							title: 'Clear filters',
							group: 'actions' as const,
							run: () => void goto('/photos')
						}
					]
				: [])
		];
		setPageCommands(cmds);
		return () => setPageCommands([]);
	});
	// The sheet badge counts what the strip's chips can't show: collections +
	// the date window (gallery chips and sort are visible controls).
	const sheetCount = $derived(
		data.activeCollections.length + (data.from ? 1 : 0) + (data.to ? 1 : 0)
	);
	// Desktop Collection popover: a filter pick navigates, so the URL moving
	// under the panel closes it (same rule as the phone sheet).
	let collectionOpen = $state(false);
	$effect(() => {
		void data.activeCollections;
		void data.q;
		collectionOpen = false;
	});
	const collectionLabel = $derived(
		data.activeCollections.length === 0
			? 'All'
			: data.activeCollections.length === 1
				? data.activeCollections[0]
				: `${data.activeCollections.length} selected`
	);
	let filtersSheet = $state(false);
	let filtersTrigger = $state<HTMLElement | null>(null);
	let pickerOpen = $state(false);
	// Palette "Import image" arrives as ?upload=1 — open the picker once per
	// arrival flag, never in a loop that re-opens it after the user closes.
	let uploadSeen = $state(false);
	$effect(() => {
		if (data.upload && !uploadSeen) {
			uploadSeen = true;
			pickerOpen = true;
		} else if (!data.upload) uploadSeen = false;
	});

	/* ── View: tiles ⇄ table (owner call — same dual-view idea as the editor) ─
	   localStorage preference; the table only renders from md up (phones keep
	   the tile view even if a desktop session saved 'table'). */
	let view = $state<'tiles' | 'table'>('tiles');
	onMount(() => {
		if (localStorage.getItem('mellon.view.photos') === 'table') view = 'table';
	});
	function setView(v: 'tiles' | 'table') {
		view = v;
		localStorage.setItem('mellon.view.photos', v);
	}

	/* Sort via table headers: same field flips direction; new field defaults
	   (created desc, alt asc, collection asc). */
	function sortUrl(field: PhotoSort): string {
		const dir =
			data.sort === field
				? data.dir === 'desc'
					? 'asc'
					: 'desc'
				: field === 'created'
					? 'desc'
					: 'asc';
		return buildUrl({ sort: field, dir });
	}

	const fmtDate = (iso: string) =>
		new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', year: 'numeric' }).format(
			new Date(iso)
		);

	// table columns (DESIGN-PORTAL §14.3): the page owns the header snippet
	// (10px uppercase, sortable CREATED), the kit owns band, tracks and footer.
	const photoColumns: ContentColumn[] = [
		{ key: 'select', label: 'Select', width: '2rem' },
		{ key: 'photo', label: 'Photo', width: '5rem' },
		{ key: 'alt', label: 'Alt', grow: true },
		{ key: 'collection', label: 'Collection', width: '11rem' },
		{ key: 'gallery', label: 'Gallery', width: '5.5rem' },
		{ key: 'dimensions', label: 'Dimensions', width: '6.5rem', hideOnMobile: true },
		{ key: 'created', label: 'Created', width: '7.5rem', hideOnMobile: true }
	];

	// The stored file's name is derived from the served path: no extra field,
	// no fabricated copy (the row's second line in the table and the detail's
	// title line both read this).
	const fileOf = (p: AdminPhoto) => p.src.split('/').filter(Boolean).pop() ?? p.id;

	// Footer counts are the PAGE's truth: on a single page that is the whole
	// filtered library; across pages it says how many are in view.
	const galleryOn = $derived(rows.filter((p) => p.gallery).length);
	const galleryOff = $derived(rows.length - galleryOn);
	const countLabel = $derived(
		data.totalPages > 1
			? `${rows.length} of ${data.total} on this page`
			: `${data.total} ${data.total === 1 ? 'image' : 'images'} · ${galleryOn} in gallery · ${galleryOff} out`
	);
	const orderLabel = $derived(
		searching
			? 'relevance'
			: data.sort === 'created'
				? `created · ${data.dir === 'asc' ? 'oldest first' : 'newest first'}`
				: data.sort === 'title'
					? `alt · ${data.dir === 'asc' ? 'a-z' : 'z-a'}`
					: `collection · ${data.dir === 'asc' ? 'a-z' : 'z-a'}`
	);

	$effect(() => photosSections.init());
</script>

<svelte:head>
	<title>Photos · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 gap-4">
	<div class="flex min-w-0 grow flex-col gap-4">
		<!-- The controls block owns its rhythm (flex-col gap-3): the b61dead split
	     made title/search/chips grandchildren of the page's gap-4 — a plain
	     block stacks with zero margin. The frame's rhythm is 12 inside,
	     16 to the rows. -->
		<div class="flex shrink-0 flex-col gap-3">
			<PageHeader
				title="Photos"
				subtitle="Curate the image library: collections, gallery, alt text."
			>
				{#snippet actions()}
					<!-- View segment (lg+): tiles ⇄ table. Below lg the table's
					     columnar grammar has no header, so the tiles stay the view. -->
					<div
						class="hidden rounded-lg border border-border bg-muted p-0.5 lg:flex"
						role="group"
						aria-label="Photos view"
					>
						<button
							type="button"
							onclick={() => setView('tiles')}
							aria-pressed={view === 'tiles'}
							class="touch-target flex h-9 items-center gap-1.5 rounded-md px-3 text-xs transition-colors {view ===
							'tiles'
								? 'bg-card text-foreground ring-1 ring-border'
								: 'text-muted-foreground hover:text-foreground'}"
						>
							<LayoutGrid class="size-3.5" /> Tiles
						</button>
						<button
							type="button"
							onclick={() => setView('table')}
							aria-pressed={view === 'table'}
							class="touch-target flex h-9 items-center gap-1.5 rounded-md px-3 text-xs transition-colors {view ===
							'table'
								? 'bg-card text-foreground ring-1 ring-border'
								: 'text-muted-foreground hover:text-foreground'}"
						>
							<Table class="size-3.5" /> Table
						</button>
					</div>
					<Button
						type="button"
						variant="primary"
						size="mobile"
						class="gap-1.5"
						onclick={() => (pickerOpen = true)}
					>
						<Plus class="size-4" /> Upload
					</Button>
				{/snippet}
			</PageHeader>

			<!-- Engine search: debounced into the URL (?q=), lumen routes it to
		     Meilisearch — typo-tolerant over the whole library (alt text and
		     collection), gallery/collection facets honored, order becomes
		     relevance. Full width at every viewport. -->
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
					aria-label="Search photos"
					placeholder="search photos: alt text, collections"
					class="h-11 w-full py-2 pr-9 pl-9 text-xs placeholder:text-muted-foreground/60 focus-visible:border-border focus-visible:ring-2 focus-visible:ring-brand/40 lg:h-9"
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

			<!-- Filter toolbar (§14.4 / content-photos frame): the gallery axis,
			     the compact Collection / Created / Sort controls, select-all
			     and the count all ride one row under the search at desktop.
			     Below lg the three selects collapse into the Filters sheet;
			     the strip keeps the gallery chips. -->
			<div class="flex min-w-0 items-center gap-2">
				<div
					class="flex min-w-0 [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 [&::-webkit-scrollbar]:hidden"
				>
					<div class="flex shrink-0 items-center gap-2" role="group" aria-label="Filter by gallery">
						<a
							href={buildUrl({ gallery: null })}
							aria-current={data.gallery === undefined ? 'true' : undefined}
							class="touch-target flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs whitespace-nowrap transition-colors lg:h-7 lg:px-2 lg:text-[11px] {data.gallery ===
							undefined
								? 'border-brand bg-accent text-foreground'
								: 'border-border text-muted-foreground hover:text-foreground'}"
						>
							All
						</a>
						<a
							href={buildUrl({ gallery: true })}
							aria-current={data.gallery === true ? 'true' : undefined}
							class="touch-target flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs whitespace-nowrap transition-colors lg:h-7 lg:px-2 lg:text-[11px] {data.gallery ===
							true
								? 'border-accent-teal bg-accent-teal/10 text-foreground'
								: 'border-border text-muted-foreground hover:text-foreground'}"
						>
							<Eye class="size-3" /> in gallery
						</a>
						<a
							href={buildUrl({ gallery: false })}
							aria-current={data.gallery === false ? 'true' : undefined}
							class="touch-target flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs whitespace-nowrap transition-colors lg:h-7 lg:px-2 lg:text-[11px] {data.gallery ===
							false
								? 'border-accent-teal bg-accent-teal/10 text-foreground'
								: 'border-border text-muted-foreground hover:text-foreground'}"
						>
							<EyeOff class="size-3" /> out
						</a>
					</div>
					{#if hasFilters}
						<a
							href="/photos"
							class="flex shrink-0 items-center gap-1 self-center rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
						>
							<X class="size-3" /> clear
						</a>
					{/if}

					<!-- Desktop: the frame's compact Collection / Created / Sort trio. -->
					<div class="hidden shrink-0 items-center gap-2 lg:flex">
						<Popover.Root bind:open={collectionOpen}>
							<Popover.Trigger
								aria-label="Collection: {collectionLabel}"
								class="group flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2 whitespace-nowrap transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
							>
								<span class="text-[10px] text-muted-foreground">Collection</span>
								<span class="max-w-28 truncate text-[11px] font-medium text-foreground"
									>{collectionLabel}</span
								>
								<ChevronDown
									class="size-3 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
								/>
							</Popover.Trigger>
							<Popover.Content
								align="start"
								side="bottom"
								class="w-64 rounded-lg border border-border bg-card p-3 shadow-xl"
							>
								{@render collectionChips()}
							</Popover.Content>
						</Popover.Root>

						<!-- PhotoDoc carries no date attribute: the engine cannot honor
						     a window while q lives, so the desktop control PAUSES with
						     the same inert/opacity contract as the sheet. -->
						<div
							class={searching ? 'opacity-40' : ''}
							inert={searching || undefined}
							title={searching ? 'date windows pause during engine search' : undefined}
						>
							<DateRange
								from={data.from}
								to={data.to}
								label="Created"
								emptyLabel="Any time"
								onchange={(f, t) => void goto(buildUrl({ from: f ?? null, to: t ?? null }))}
							/>
						</div>

						<Select.Root
							type="single"
							items={sortItems}
							value={sortValue}
							disabled={searching}
							onValueChange={(value) => {
								const chip = sortChips.find((c) => c.label === value);
								if (chip) void goto(buildUrl({ sort: chip.sort, dir: chip.dir }));
							}}
						>
							<Select.Trigger
								size="sm"
								aria-label="Sort photos"
								title={searching ? 'relevance order while searching' : undefined}
								class="h-7 gap-1.5 rounded-md bg-card px-2"
							>
								<span class="flex items-baseline gap-1.5 whitespace-nowrap">
									<span class="text-[10px] text-muted-foreground">Sort</span>
									<span class="text-[11px] font-medium text-foreground">{sortLabel}</span>
								</span>
							</Select.Trigger>
							<Select.Content>
								{#each sortChips as chip (chip.label)}
									<Select.Item value={chip.label} label={chip.label} />
								{/each}
							</Select.Content>
						</Select.Root>
					</div>

					<Button
						type="button"
						variant="quiet"
						class="shrink-0 gap-1.5 self-center lg:h-7 lg:border-0 lg:bg-transparent lg:px-2 lg:text-[11px] lg:text-foreground"
						onclick={selectAll}
					>
						<Check class="size-3" />
						{selection.size === rows.length && rows.length > 0 ? 'Deselect all' : 'Select all'}
					</Button>
				</div>
				<span
					class="ml-auto hidden shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums sm:inline"
				>
					{data.total}
					{data.total === 1 ? 'image' : 'images'}
				</span>
				<!-- Sheet trigger (phones/tablets): collections + dates + sort live behind it. -->
				<Button
					type="button"
					variant="soft"
					class="relative ml-auto h-9 w-11 shrink-0 rounded-md border bg-card transition-colors active:scale-[0.98] sm:ml-0 lg:hidden {sheetCount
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

			<!-- Bulk bar: appears only with a live selection (owner call — curation is
	     a mode, not a permanent limb). -->
			{#if selection.size > 0}
				<div
					class="flex animate-in flex-wrap items-center gap-3 rounded-lg border border-brand/40 bg-brand/5 px-3 py-2 duration-150 fade-in-0"
					role="toolbar"
					aria-label="Bulk curation"
				>
					<span class="text-xs font-medium text-brand">{selection.size} selected</span>
					<div class="w-44">
						<Combobox
							items={data.collections.map((c) => ({ name: c.name, count: c.photos }))}
							multiple={false}
							selected={[]}
							emptyLabel="set collection…"
							noneLabel="Uncategorized"
							create={(n) => client.createCollection(n)}
							onchange={(next) => void bulk({ collection: next[0] ?? null })}
						/>
					</div>
					<Button
						type="button"
						variant="quiet"
						class="gap-1.5 py-1"
						onclick={() => void bulk({ gallery: true })}
					>
						<Eye class="size-3" /> in gallery
					</Button>
					<Button
						type="button"
						variant="quiet"
						class="gap-1.5 py-1"
						onclick={() => void bulk({ gallery: false })}
					>
						<EyeOff class="size-3" /> out
					</Button>
					<Button
						type="button"
						variant="soft"
						class="ml-auto rounded-full p-1.5"
						onclick={() => selection.clear()}
						aria-label="Clear selection"
					>
						<X class="size-3.5" />
					</Button>
				</div>
			{/if}

			{#if message}
				<p class="w-fit rounded-sm bg-brand/10 px-3 py-1 text-xs text-brand" role="status">
					{message}
				</p>
			{/if}

			<!-- The engine answers in its own voice: count of the FULL match set,
		     and the order it picked. Sort and the date window rest while q lives. -->
			{#if data.q}
				<p class="text-xs leading-relaxed text-muted-foreground" role="status">
					engine results · {data.total} matching “{data.q}” — order is relevance
				</p>
			{/if}
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
			{#if rows.length === 0}
				<div class="rounded-lg border border-border bg-card">
					<EmptyState
						icon={Images}
						title={data.q
							? `Nothing matches “${data.q}”`
							: hasFilters
								? 'Nothing matches these filters'
								: 'The darkroom is empty'}
						description={data.q
							? 'Search covers alt text and collections. Clear the search to browse the whole library.'
							: hasFilters
								? 'Clear the active filters to see the whole library again.'
								: 'Upload the first image to start the library.'}
						action={emptyActions}
					/>
				</div>
			{:else}
				<!-- Tiles: 2 up on phones, 3 on tablet, 4 at 1440. The table view
				     hides them only at lg+, where its columnar grammar exists. -->
				<div
					class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 {view === 'table'
						? 'lg:hidden'
						: ''}"
				>
					{#each rows as p (p.id)}
						{@const sel = selection.has(p.id)}
						<figure
							class="flex flex-col overflow-hidden rounded-lg border bg-card transition-colors {sel
								? 'border-brand ring-1 ring-brand'
								: 'border-border'}"
						>
							<div class="relative">
								<!-- the image is the door to the detail page; the overlay
							     keys (absolute, later in DOM) keep click priority -->
								<a href="/photos/{p.id}" aria-label="Open {p.alt || p.id} in detail view">
									<img
										src={p.src}
										alt={p.alt}
										width={p.width}
										height={p.height}
										class="aspect-[4/3] w-full object-cover transition-opacity hover:opacity-90"
									/>
								</a>
								<!-- checkbox key -->
								<button
									type="button"
									onclick={() => toggleSelect(p.id)}
									aria-pressed={selection.has(p.id)}
									aria-label={selection.has(p.id)
										? `Deselect ${p.alt || p.id}`
										: `Select ${p.alt || p.id}`}
									class="absolute top-2 left-2 flex size-7 items-center justify-center rounded-full border backdrop-blur transition-colors after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] {sel
										? 'border-brand bg-brand text-primary-foreground'
										: 'border-border bg-card/80 text-muted-foreground hover:text-foreground'}"
								>
									<Check class="size-3.5" />
								</button>
								<!-- copy-link key, beside the gallery eye -->
								<button
									type="button"
									onclick={() => void copyLink(p)}
									aria-label={`Copy link for ${p.alt || p.id}`}
									title="Copy link"
									class="absolute top-2 right-14 flex size-7 items-center justify-center rounded-full border border-border bg-card/80 text-muted-foreground backdrop-blur transition-colors after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] hover:text-foreground"
								>
									<Link class="size-3.5" />
								</button>
								<!-- gallery eye key: pressed = published to the blog Gallery -->
								<button
									type="button"
									onclick={() => void patch(p.id, { gallery: !p.gallery })}
									aria-pressed={p.gallery}
									aria-label={p.gallery
										? `Remove ${p.alt || p.id} from gallery`
										: `Add ${p.alt || p.id} to gallery`}
									title="In gallery"
									class="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full border backdrop-blur transition-colors after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] {p.gallery
										? 'border-brand bg-brand/90 text-primary-foreground'
										: 'border-border bg-card/80 text-muted-foreground hover:text-foreground'}"
								>
									{#if p.gallery}<Eye class="size-3.5" />{:else}<EyeOff class="size-3.5" />{/if}
								</button>
							</div>
							<!-- the picker sits in the flow; figcaption stays the figure's
					     last child (a11y). -->
							<figcaption class="flex flex-col gap-2 p-3">
								<span class="truncate text-[13px] leading-[18px] font-medium text-foreground">
									{p.alt || 'Untitled image'}
								</span>
								<Combobox
									items={data.collections.map((c) => ({ name: c.name, count: c.photos }))}
									multiple={false}
									selected={p.collection ? [p.collection] : []}
									emptyLabel="Uncategorized"
									noneLabel="Uncategorized"
									create={(n) => client.createCollection(n)}
									onchange={(next) => void patch(p.id, { collection: next[0] ?? null })}
								/>
								<span class="font-mono text-[10px] text-muted-foreground tabular-nums">
									{p.width}×{p.height} · {fmtDate(p.createdAt)}
								</span>
							</figcaption>
						</figure>
					{/each}
				</div>

				<!-- Table view (lg+): the kit's DataTable carries the card, the
				     44px rows and the subtle 44px band; this page owns the 10px
				     uppercase head and the sortable CREATED cell (aria-sort). -->
				{#if view === 'table'}
					<div class="hidden lg:block">
						<DataTable
							columns={photoColumns}
							{rows}
							rowKey={(p) => p.id}
							label="Photos"
							headTone="subtle"
							footerTone="subtle"
							footerCompact
							sticky
							head={photosHead}
							cell={photosCell}
							rowClass={(p) =>
								selection.has(p.id) ? 'bg-accent hover:bg-accent focus-within:bg-accent' : ''}
						>
							{#snippet footer()}
								<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
									{countLabel}
								</span>
								<span class="font-mono text-[11px] text-muted-foreground">{orderLabel}</span>
							{/snippet}
						</DataTable>
					</div>
				{/if}

				<!-- Tile-view footer: the same counts the table's slim band shows. -->
				<p
					class="font-mono text-[11px] text-muted-foreground tabular-nums {view === 'table'
						? 'lg:hidden'
						: ''}"
				>
					{countLabel}
				</p>
			{/if}
			<!-- Pager: links, not fetch logic. Hidden when everything fits one page. -->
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

	{#snippet filtersBody()}
		<SectionCard
			id="sort"
			reorderable={false}
			label="sort"
			icon={ArrowUpDown}
			open={photosSections.isOpen('sort')}
			ontoggle={() => photosSections.toggle('sort')}
		>
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Sort photos">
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
			reorderable={false}
			label="dates"
			icon={CalendarDays}
			open={photosSections.isOpen('dates')}
			ontoggle={() => photosSections.toggle('dates')}
		>
			<!-- PhotoDoc carries no date attribute: the engine cannot honor a
			     window while q lives, so the control PAUSES (inert = keyboard-
			     honest, not just pointer-blocked) instead of lying. -->
			<div
				class={searching ? 'opacity-40' : ''}
				inert={searching || undefined}
				title={searching ? 'date windows pause during engine search' : undefined}
			>
				<DateRange
					from={data.from}
					to={data.to}
					onchange={(f, t) => void goto(buildUrl({ from: f ?? null, to: t ?? null }))}
				/>
			</div>
		</SectionCard>

		<SectionCard
			id="collections"
			reorderable={false}
			label="collections"
			icon={Folder}
			open={photosSections.isOpen('collections')}
			ontoggle={() => photosSections.toggle('collections')}
		>
			{@render collectionChips()}
		</SectionCard>

		<p class="text-xs leading-relaxed text-muted-foreground/60" style="order:999">
			filters ride the URL — the API does the work, the page never sorts
		</p>
	{/snippet}

	<!-- OR semantics across toggled names, like posts' tags — ONE body for the
	     desktop Collection popover and the phone sheet. -->
	{#snippet collectionChips()}
		<div class="flex flex-wrap gap-1.5">
			{#each data.collections as c (c.name)}
				{@const on = data.activeCollections.includes(c.name)}
				<a
					href={buildUrl({ toggleCollection: c.name })}
					aria-current={on ? 'true' : undefined}
					class="flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-[11px] transition-colors {on
						? 'border-brand bg-accent text-foreground'
						: 'border-border text-muted-foreground hover:text-foreground'}"
				>
					{c.name}
					<span class="text-muted-foreground/60">{c.photos}</span>
				</a>
			{/each}
			<a
				href={buildUrl({ toggleCollection: 'uncategorized' })}
				aria-current={data.activeCollections.includes('uncategorized') ? 'true' : undefined}
				class="rounded-md border border-dashed px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors {data.activeCollections.includes(
					'uncategorized'
				)
					? 'border-brand text-foreground'
					: 'border-border hover:text-foreground'}"
			>
				Uncategorized
			</a>
		</div>
	{/snippet}

	<!-- Phones: the sidebar arrives as a bottom sheet. -->
	<RailDrawer label="Photo filters" bind:open={filtersSheet} bind:trigger={filtersTrigger}>
		{@render filtersBody()}
	</RailDrawer>
</section>

{#snippet emptyActions()}
	{#if hasFilters}
		<a href="/photos" class="text-[13px] font-medium text-foreground hover:text-brand"
			>Clear filters</a
		>
	{:else}
		<Button type="button" variant="quiet" class="gap-1.5" onclick={() => (pickerOpen = true)}>
			<Plus class="size-3.5" /> Upload an image
		</Button>
	{/if}
{/snippet}

{#snippet photosHead(cols: ContentColumn[])}
	{#each cols as column (column.key)}
		<div
			role="columnheader"
			aria-sort={column.key === 'created'
				? data.sort === 'created'
					? data.dir === 'asc'
						? 'ascending'
						: 'descending'
					: 'none'
				: undefined}
			class="min-w-0 font-mono text-[10px] font-medium tracking-widest text-muted-foreground uppercase {column.align ===
			'right'
				? 'text-right'
				: ''}"
		>
			{#if column.key === 'select'}
				<span class="sr-only">{column.label}</span>
			{:else if column.key === 'created'}
				<button
					type="button"
					disabled={searching}
					aria-disabled={searching || undefined}
					title={searching ? 'relevance order while searching' : undefined}
					class="touch-target inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
					onclick={() => void goto(sortUrl('created'))}
				>
					{column.label}
					{#if data.sort === 'created' && data.dir === 'asc'}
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

{#snippet photosCell(p: AdminPhoto, column: ContentColumn)}
	{#if column.key === 'select'}
		<button
			type="button"
			onclick={() => toggleSelect(p.id)}
			aria-pressed={selection.has(p.id)}
			aria-label={selection.has(p.id) ? `Deselect ${p.alt || p.id}` : `Select ${p.alt || p.id}`}
			class="touch-target flex size-6 items-center justify-center rounded border transition-colors {selection.has(
				p.id
			)
				? 'border-brand bg-brand text-primary-foreground'
				: 'border-border text-muted-foreground hover:text-foreground'}"
		>
			<Check class="size-3" />
		</button>
	{:else if column.key === 'photo'}
		<img
			src={p.src}
			alt=""
			width={p.width}
			height={p.height}
			loading="lazy"
			class="h-10 w-14 rounded border border-border object-cover"
		/>
	{:else if column.key === 'alt'}
		<a href="/photos/{p.id}" class="flex min-w-0 flex-col transition-colors hover:text-brand">
			<span class="truncate text-[13px] leading-[18px] font-medium text-foreground">
				{p.alt || 'Untitled image'}
			</span>
			<span class="truncate font-mono text-[10px] text-muted-foreground">{fileOf(p)}</span>
		</a>
	{:else if column.key === 'collection'}
		<Combobox
			items={data.collections.map((c) => ({ name: c.name, count: c.photos }))}
			multiple={false}
			selected={p.collection ? [p.collection] : []}
			emptyLabel="Uncategorized"
			noneLabel="Uncategorized"
			create={(n) => client.createCollection(n)}
			onchange={(next) => void patch(p.id, { collection: next[0] ?? null })}
		/>
	{:else if column.key === 'gallery'}
		<span class="flex items-center gap-5">
			<button
				type="button"
				onclick={() => void patch(p.id, { gallery: !p.gallery })}
				aria-pressed={p.gallery}
				aria-label={p.gallery
					? `Remove ${p.alt || p.id} from gallery`
					: `Add ${p.alt || p.id} to gallery`}
				class="touch-target flex size-7 items-center justify-center rounded border transition-colors {p.gallery
					? 'border-brand bg-accent text-foreground'
					: 'border-border text-muted-foreground hover:text-foreground'}"
			>
				{#if p.gallery}<Eye class="size-3.5" />{:else}<EyeOff class="size-3.5" />{/if}
			</button>
			<button
				type="button"
				onclick={() => void copyLink(p)}
				aria-label={`Copy link for ${p.alt || p.id}`}
				title="Copy link"
				class="touch-target flex size-7 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:text-foreground"
			>
				<Link class="size-3.5" />
			</button>
		</span>
	{:else if column.key === 'dimensions'}
		<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
			{p.width}×{p.height}
		</span>
	{:else}
		<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
			{fmtDate(p.createdAt)}
		</span>
	{/if}
{/snippet}

{#if pickerOpen}
	<ImagePicker
		mode="upload"
		photos={rows}
		onClose={() => (pickerOpen = false)}
		// refreshAll, NOT the URL-predicate invalidate: a predicate only
		// re-runs loads that declared load.depends() — no load here ever
		// did, so the old calls were silent no-ops (the stale listing the
		// owner saw). refreshAll re-runs every load of the ACTIVE page,
		// per finished upload / delete — Done closes onto a fresh grid.
		onUploaded={() => void refreshAll()}
		onDeleted={() => void refreshAll()}
	/>
{/if}
