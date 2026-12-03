<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { browser } from '$app/env';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { ArrowLeft, Check, ChevronDown, Ellipsis, FileDiff } from 'lucide-svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import DiffFileHeader from '#lib/components/DiffFileHeader.svelte';
	import DiffTable from '#lib/components/DiffTable.svelte';
	import DiffConflictBanner from '#lib/components/diff/DiffConflictBanner.svelte';
	import DiffEmptyState from '#lib/components/diff/DiffEmptyState.svelte';
	import DiffMetaCards from '#lib/components/diff/DiffMetaCards.svelte';
	import DiffRowsSplit from '#lib/components/diff/DiffRowsSplit.svelte';
	import DiffRowsUnified from '#lib/components/diff/DiffRowsUnified.svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { PostDetailAdmin } from '#lib/api/types.ts';
	import { localStoragePostEditStore, type PendingEdit } from '#lib/pending-edit.ts';
	import {
		DIFF_CHANGED_ONLY_KEY,
		DIFF_VIEW_KEY,
		METADATA_FIELD_COUNT,
		fieldRows,
		postMetaRows,
		postRows,
		toDraft
	} from '#lib/post-diff.ts';
	import { collapseRegions, diffStats, pairRows } from '#lib/diff-rows.ts';
	import { DIFF_BLOCK } from '#lib/secrets-diff.ts';
	import type { DiffTableRow } from '#lib/diff.ts';

	interface Props {
		data: { post: PostDetailAdmin };
	}

	let { data }: Props = $props();

	// Left side = the server's head (fresh from the load, and from
	// invalidateAll after a mid-review 409); right side = the pending
	// buffer (client-only, localStorage never reaches the server).
	const editStore = localStoragePostEditStore();
	const head = $derived(toDraft(data.post));
	let pending = $state<PendingEdit | null>(null);
	let loaded = $state(false);
	let tab = $state<'markdown' | 'metadata'>('markdown');
	let saving = $state(false);
	let errMsg = $state('');
	let expanded = $state(false);
	// the metadata tab's preview clamp
	let mdOpen = $state(true);
	// 'Changed only' DEFAULTS ON (owner call): the compact review view is
	// the first paint everywhere; the uncheck remembers itself. Browser
	// guard: the SSR renders the full view and the client adopts.
	let changedOnly = $state(browser ? readChangedOnlyMemory() : true);
	let hideUnchanged = $state(false);
	// the view mode (owner call 2026-11-22): the REMEMBERED choice wins;
	// no memory = the viewport default, INLINE below 48rem, SPLIT above.
	let view = $state<'split' | 'inline'>(
		browser
			? ((localStorage.getItem(DIFF_VIEW_KEY) as 'split' | 'inline' | null) ??
					(matchMedia('(max-width: 47.99rem)').matches ? 'inline' : 'split'))
			: 'split'
	);
	function setView(v: 'split' | 'inline') {
		view = v;
		localStorage.setItem(DIFF_VIEW_KEY, v);
	}
	function readChangedOnlyMemory(): boolean {
		const raw = localStorage.getItem(DIFF_CHANGED_ONLY_KEY);
		return raw === null ? true : raw === 'true';
	}
	function setChangedOnly(v: boolean) {
		changedOnly = v;
		localStorage.setItem(DIFF_CHANGED_ONLY_KEY, String(v));
	}

	onMount(() => {
		void (async () => {
			pending = await editStore.read(data.post.slug);
			loaded = true;
		})();
	});

	// The conflict story: the buffer forked from a rev that is no longer
	// head, so a plain save would CAS-fail; overwrite rebases onto the
	// fresh head instead.
	const conflict = $derived(pending !== null && pending.baseRev !== data.post.rev);

	// The normalized row grain (diff-rows.ts) and its composers: the ONE
	// body model both views consume — collapsed to regions when Changed
	// only is on, paired for the split table, flat for the unified.
	const rows = $derived(pending ? postRows(head, pending.draft) : []);
	const collapsed = $derived(changedOnly ? collapseRegions(rows, 2) : rows);
	const splitRows = $derived(pairRows(collapsed));
	const stats = $derived(diffStats(rows, 2));
	const hiddenLines = $derived(
		collapsed.reduce((n, r) => (r.kind === 'gap' ? n + (r.hidden ?? 0) : n), 0)
	);

	// The metadata tab's two dialects: the desktop per-key table and the
	// mobile field cards, over the same fields.
	const tableRows = $derived(pending ? fieldRows(pending.draft, head) : []);
	const shownTable = $derived(
		hideUnchanged ? tableRows.filter((r) => r.status !== 'same') : tableRows
	);
	const metaRows = $derived(pending ? postMetaRows(pending.draft, head) : []);
	const shownMeta = $derived(
		hideUnchanged ? metaRows.filter((r) => r.status === 'changed') : metaRows
	);
	const changedCount = $derived(tableRows.filter((r) => r.status === 'changed').length);
	const unchangedCount = $derived(METADATA_FIELD_COUNT - changedCount);
	const sameFields = $derived(tableRows.filter((r) => r.status === 'same'));

	async function saveFrom(overwrite: boolean) {
		if (!pending) return;
		saving = true;
		errMsg = '';
		try {
			await client.updatePost(
				data.post.slug,
				pending.draft,
				overwrite ? data.post.rev : pending.baseRev
			);
			await editStore.clear(data.post.slug); // saved = clean — the buffer retires
			await goto(`/posts/${data.post.slug}`);
		} catch (e) {
			errMsg = errorText(e); // relay honesty: lumen's copy, verbatim
			saving = false;
		}
	}

	async function discard() {
		await editStore.clear(data.post.slug);
		await goto(`/posts/${data.post.slug}`);
	}

	function setTab(t: 'markdown' | 'metadata', refocus = true) {
		tab = t;
		if (refocus) document.getElementById(`diff-tab-${t}`)?.focus();
	}
	function onTabKey(e: KeyboardEvent) {
		if (e.key === 'ArrowRight' || e.key === 'End') {
			e.preventDefault();
			setTab('metadata');
		} else if (e.key === 'ArrowLeft' || e.key === 'Home') {
			e.preventDefault();
			setTab('markdown');
		}
	}
</script>

<svelte:head>
	<title>diff · {data.post.title} · mellon</title>
</svelte:head>

{#snippet paneHead(
	title: string,
	stat: string,
	statCls: string,
	withChevron: boolean,
	description = ''
)}
	<div class="flex h-full items-center gap-2 px-3 py-2">
		{#if withChevron}
			<button
				type="button"
				class="touch-target shrink-0 rounded text-muted-foreground transition-colors hover:text-foreground"
				aria-expanded={mdOpen}
				aria-label={mdOpen ? 'Collapse diff' : 'Expand diff'}
				onclick={() => (mdOpen = !mdOpen)}
			>
				<ChevronDown
					class="size-3.5 transition-transform duration-200 {mdOpen ? '' : '-rotate-90'}"
				/>
			</button>
		{/if}
		<span
			class="flex size-5 shrink-0 items-center justify-center rounded border border-border bg-card"
			aria-hidden="true"
		>
			<FileDiff class="size-3 text-muted-foreground" />
		</span>
		<span class="min-w-0 truncate font-mono text-[11px] text-foreground" aria-hidden="true"
			>{title}</span
		>
		{#if description}
			<span
				class="hidden shrink-0 truncate font-mono text-[10px] text-muted-foreground/70 lg:block"
				aria-hidden="true"
			>
				{description}
			</span>
		{/if}
		<span class="ml-auto shrink-0 font-mono text-[11px] tabular-nums {statCls}" aria-hidden="true">
			{stat}
		</span>
	</div>
{/snippet}

<section class="flex h-full min-h-0 flex-1 flex-col gap-2.5 overflow-hidden lg:gap-3.5">
	<!-- The page header (the .fig's focus-screen anatomy): the back door,
	     the title, the state label — Fraunces 15 stacked over the label on
	     the phone, 24 inline on the desktop; the head rev rides the row on
	     the phone only (the desktop's pane heads already name it). -->
	<div class="flex items-center gap-2 lg:gap-3">
		<a
			href="/posts/{data.post.slug}"
			aria-label="Back to editor"
			title="Back to editor"
			class="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:size-8 lg:rounded-full lg:border lg:border-border lg:bg-card"
		>
			<ArrowLeft class="size-[19px] lg:size-4" aria-hidden="true" />
		</a>
		<div class="flex min-w-0 flex-1 flex-col gap-0.5 lg:flex-row lg:items-center lg:gap-3">
			<h1
				class="min-w-0 truncate font-brand text-[15px] leading-5 font-semibold tracking-tight lg:text-2xl lg:leading-8"
			>
				{data.post.title}
			</h1>
			<span
				class="shrink-0 font-mono text-[9px] font-medium tracking-[0.12em] text-muted-foreground uppercase lg:text-[10px] lg:tracking-[0.15em]"
			>
				{pending ? 'pending diff' : 'diff'}
			</span>
		</div>
		<span class="shrink-0 font-mono text-[9px] text-muted-foreground lg:hidden">
			rev {data.post.rev}
		</span>
	</div>

	{#if !loaded}
		<p class="px-1 font-mono text-[10px] text-muted-foreground" role="status">
			reading pending buffer…
		</p>
	{:else if !pending}
		<!-- No buffer: the editor is clean (or the buffer was consumed by a
		     save). The state label above reads plain 'diff'. -->
		<div class="grid min-h-0 flex-1 place-items-center">
			<DiffEmptyState href="/posts/{data.post.slug}" />
		</div>
	{:else}
		{#if conflict}
			<div transition:fade={{ duration: 150 }}>
				<DiffConflictBanner
					baseRev={pending.baseRev}
					headRev={data.post.rev}
					onreload={() => void invalidateAll()}
				/>
			</div>
		{/if}
		{#if errMsg}
			<p class="w-fit rounded-sm bg-danger/10 px-3 py-1 text-xs text-danger" role="alert">
				{errMsg}
			</p>
		{/if}

		<!-- The tabs row: the segmented Markdown/Metadata switch left, the
		     tab's own control right — the preferences menu over the body,
		     the hide-unchanged chip over the fields. -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div
				class="flex w-fit gap-0.5 rounded-lg border border-border bg-card p-1 max-lg:h-12 lg:rounded-[17px]"
				role="tablist"
				aria-label="Diff view"
				onkeydown={onTabKey}
			>
				<button
					type="button"
					id="diff-tab-markdown"
					role="tab"
					aria-selected={tab === 'markdown'}
					aria-controls="diff-panel-markdown"
					tabindex={tab === 'markdown' ? 0 : -1}
					onclick={() => setTab('markdown', false)}
					class="touch-target flex h-10 items-center justify-center rounded-lg px-3 text-xs transition-colors lg:h-[26px] lg:rounded-[13px] {tab ===
					'markdown'
						? 'bg-accent-subtle font-semibold text-foreground'
						: 'font-medium text-muted-foreground hover:text-foreground'}"
				>
					Markdown
				</button>
				<button
					type="button"
					id="diff-tab-metadata"
					role="tab"
					aria-selected={tab === 'metadata'}
					aria-controls="diff-panel-metadata"
					tabindex={tab === 'metadata' ? 0 : -1}
					onclick={() => setTab('metadata', false)}
					class="touch-target flex h-10 items-center justify-center rounded-lg px-3 text-xs transition-colors lg:h-[26px] lg:rounded-[13px] {tab ===
					'metadata'
						? 'bg-accent-subtle font-semibold text-foreground'
						: 'font-medium text-muted-foreground hover:text-foreground'}"
				>
					Metadata
				</button>
			</div>
			<div class="flex items-center gap-2">
				{#if tab === 'markdown'}
					<!-- The view mode and Changed only live in the settings menu (the
					     GitHub's ⋯ pattern): the checkable items mark the active
					     layout; the same memories drive both bodies. -->
					<DropdownMenu.Root>
						<DropdownMenu.Trigger
							aria-label="Diff preferences"
							class="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:text-foreground lg:size-8 lg:rounded-full"
						>
							<Ellipsis class="size-4" />
						</DropdownMenu.Trigger>
						<DropdownMenu.Content
							side="bottom"
							align="end"
							class="w-48 rounded-lg border border-border p-1"
						>
							<DropdownMenu.Label
								class="px-2 py-1 font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
							>
								Preferences
							</DropdownMenu.Label>
							<DropdownMenu.CheckboxItem
								checked={changedOnly}
								onCheckedChange={(v) => {
									if (v !== undefined) setChangedOnly(v);
								}}
								closeOnSelect={false}
								class="rounded-md py-1.5 text-xs"
							>
								Changed only
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.Separator class="my-1" />
							<DropdownMenu.CheckboxItem
								checked={view === 'split'}
								onCheckedChange={(v) => {
									if (v) setView('split');
								}}
								closeOnSelect={false}
								class="rounded-md py-1.5 text-xs"
							>
								Split view
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.CheckboxItem
								checked={view === 'inline'}
								onCheckedChange={(v) => {
									if (v) setView('inline');
								}}
								closeOnSelect={false}
								class="rounded-md py-1.5 text-xs"
							>
								Inline view
							</DropdownMenu.CheckboxItem>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				{:else}
					<!-- The pressed chip names its own state (the frame's grammar):
					     the check and the accent/subtle wash mark Hide unchanged
					     as ON; the label never flips, aria-pressed carries it. -->
					<button
						type="button"
						aria-pressed={hideUnchanged}
						onclick={() => (hideUnchanged = !hideUnchanged)}
						class="touch-target flex h-11 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium transition-colors lg:h-[30px] {hideUnchanged
							? 'border-transparent bg-accent-subtle text-foreground'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						{#if hideUnchanged}
							<Check class="size-3 text-brand" aria-hidden="true" />
						{/if}
						Hide unchanged
					</button>
				{/if}
			</div>
		</div>

		<p class="font-mono text-[9px] text-muted-foreground lg:text-[10px]">
			{#if tab === 'markdown'}
				{stats.regions} change region{stats.regions === 1 ? '' : 's'} · saved (head) → pending
			{:else}
				{changedCount} changed · {unchangedCount} unchanged
			{/if}
		</p>

		{#if tab === 'markdown'}
			<div
				id="diff-panel-markdown"
				role="tabpanel"
				aria-labelledby="diff-tab-markdown"
				class="flex min-h-0 flex-1 flex-col overflow-hidden"
			>
				<!-- The body card hugs its content, capped at the pane: the header
				     stays pinned, only the rows scroll. The header follows the
				     view mode — the split's two cells over their panes, the
				     inline's one file header over one body. -->
				<div
					class="flex max-h-full min-h-0 flex-col overflow-hidden rounded-[10px] border border-border bg-card"
				>
					{#if view === 'inline'}
						<div class="shrink-0">
							<DiffFileHeader
								title="pending"
								{stats}
								note={`forked from rev ${pending.baseRev}`}
								bind:open={mdOpen}
							/>
						</div>
					{:else}
						<!-- The visible pane heads are the sighted echo of the split
						     table's screen-reader columnheaders: their text is
						     aria-hidden so the columns are named exactly once; the
						     collapse chevron stays the reachable control. -->
						<div
							class="grid min-h-11 shrink-0 grid-cols-[3rem_1.25rem_1fr_3rem_1.25rem_1fr] border-b border-border/60 bg-muted"
						>
							<div class="col-span-3">
								{@render paneHead(
									`saved (head) · rev ${data.post.rev}`,
									`−${stats.dels}`,
									'text-diff-del',
									true
								)}
							</div>
							<div class="col-span-3">
								{@render paneHead(
									'pending',
									`+${stats.adds}`,
									'text-diff-add',
									false,
									`forked from rev ${pending.baseRev}`
								)}
							</div>
						</div>
					{/if}
					{#if mdOpen}
						<div class="min-h-0 flex-1 overflow-auto overscroll-contain">
							{#if view === 'split'}
								<DiffRowsSplit rows={splitRows} />
							{:else}
								<DiffRowsUnified rows={collapsed} />
							{/if}
						</div>
					{/if}
				</div>
				{#if changedOnly && hiddenLines > 0}
					<!-- The phone's compact-mode receipt: what the gap bands hid,
					     and the door to the full document. -->
					<p class="pt-1 font-mono text-[9px] leading-3.5 text-muted-foreground lg:hidden">
						{hiddenLines} unchanged line{hiddenLines === 1 ? '' : 's'} hidden. Turn off Changed only for
						the full document.
					</p>
				{/if}
			</div>
		{:else}
			<div
				id="diff-panel-metadata"
				role="tabpanel"
				aria-labelledby="diff-tab-metadata"
				class="flex min-h-0 flex-1 flex-col overflow-hidden"
			>
				<!-- The same fields in two dialects: the per-key table on the
				     desktop, the stacked field cards on the phone. The scroll
				     lives in each body (the viewport-fit doctrine). -->
				<div class="hidden min-h-0 flex-1 overflow-auto overscroll-contain lg:block">
					<div class="min-w-[48rem]">
						<DiffTable
							rows={shownTable}
							keyHeading="field"
							fromHeading="saved (head)"
							toHeading="pending"
							cell={metadataCell}
							foot={metadataFoot}
						/>
						{#snippet metadataCell(row: DiffTableRow, side: 'from' | 'to')}
							{@const val = side === 'from' ? row.from : row.to}
							{@const tint =
								side === 'from'
									? row.status === 'changed'
										? `${DIFF_BLOCK.del} text-diff-del`
										: 'text-muted-foreground/70'
									: row.status === 'changed'
										? `${DIFF_BLOCK.add} text-diff-add`
										: 'text-muted-foreground/70'}
							<td
								class="min-w-0 px-4 py-2 align-top font-mono text-xs break-words {tint} {row.key ===
									'preview' && !expanded
									? 'line-clamp-3'
									: ''} whitespace-pre-wrap"
							>
								{#if row.key === 'thumbnail' && val}
									<img
										src={val}
										alt={side === 'from' ? 'saved cover' : 'pending cover'}
										class="mb-1 h-10 w-16 rounded border border-border object-cover"
									/>
								{/if}
								{val || '—'}
							</td>
						{/snippet}
						{#snippet metadataFoot()}
							<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
								<span class="flex flex-wrap items-center gap-x-3 gap-y-1">
									{#if tableRows.some((r) => r.key === 'preview' && r.status === 'changed')}
										<button
											type="button"
											onclick={() => (expanded = !expanded)}
											class="transition-colors hover:text-foreground"
										>
											{expanded ? 'Collapse preview values' : 'Expand preview values'}
										</button>
									{/if}
									{#if hideUnchanged}
										{sameFields.length} field{sameFields.length === 1 ? '' : 's'} hidden: {sameFields
											.map((r) => r.label)
											.join(', ')}
									{:else if unchangedCount > 0}
										{unchangedCount} field{unchangedCount === 1 ? '' : 's'} unchanged
									{/if}
								</span>
								<span>{changedCount} of {METADATA_FIELD_COUNT} changed</span>
							</div>
						{/snippet}
					</div>
				</div>
				<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:hidden">
					<DiffMetaCards rows={shownMeta} />
				</div>
			</div>
		{/if}
	{/if}

	<!-- The action band: the verbs always visible, pinned to the pane's
	     bottom — stacked full-width on the phone (card surface, safe-area
	     padded), inline with the buffer note on the desktop. -->
	{#if pending}
		<div
			class="-mx-4 -mb-6 flex flex-col gap-2 border-t border-border bg-card px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:bg-background lg:pb-6"
		>
			<p class="hidden font-mono text-[9px] text-muted-foreground lg:block">
				Local buffer · not on the server
			</p>
			<div class="flex flex-col gap-2 lg:flex-row lg:justify-end">
				<Button
					type="button"
					variant="danger"
					size="mobile"
					class="w-full border-danger px-3.5 py-2 text-[13px] font-medium lg:w-auto"
					disabled={saving}
					onclick={() => void discard()}
				>
					Discard my changes
				</Button>
				<Button
					type="button"
					variant="primary"
					size="mobile"
					class="w-full bg-foreground px-4 py-2 text-[13px] font-semibold text-card hover:bg-foreground/90 lg:w-auto"
					disabled={saving}
					onclick={() => void saveFrom(conflict)}
				>
					{conflict ? 'Save anyway' : 'Save'}
				</Button>
			</div>
		</div>
	{/if}
</section>
