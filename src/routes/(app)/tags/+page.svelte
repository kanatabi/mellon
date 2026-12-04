<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { Check, Ellipsis, Hash, Minus, Plus, Search, SearchX, Trash2, X } from 'lucide-svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { focusOnMount } from '#lib/actions.ts';
	import Confirm from '#lib/components/Confirm.svelte';
	import { editField } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import { ApiError, client } from '#lib/api/client.ts';
	import type { TagCount } from '#lib/api/types.ts';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import DataTable, { type ContentColumn } from '#lib/components/content/data-table.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// seeded once from the URL, then user-owned (back/forward re-runs the
	// load; the input value is intentionally NOT a live mirror)
	// svelte-ignore state_referenced_locally
	let query = $state(data.q);

	/* ── the frame's order control (Sort · most used) ───────────── */
	const SORT_OPTIONS = [
		{ id: 'most', label: 'most used' },
		{ id: 'newest', label: 'newest' },
		{ id: 'name', label: 'a-z' }
	] as const;
	const sortItems = SORT_OPTIONS.map((option) => ({ value: option.id, label: option.label }));
	const sortLabel = $derived(
		SORT_OPTIONS.find((option) => option.id === data.sort)?.label ?? 'most used'
	);

	/* ── URL (ruling: filters ride the URL; q/sort/page/tag) ────── */
	const url = (over: { q?: string; page?: number; sort?: string; dropTag?: boolean }) => {
		const qs = new SvelteURLSearchParams();
		const nq = over.q !== undefined ? over.q : data.q;
		const np = over.page ?? data.page;
		const ns = over.sort ?? data.sort;
		if (nq) qs.set('q', nq);
		if (np > 1) qs.set('page', String(np));
		if (ns && ns !== 'most') qs.set('sort', ns);
		if (!over.dropTag && data.tag) qs.set('tag', data.tag);
		const str = qs.toString();
		return `/tags${str ? `?${str}` : ''}`;
	};
	const go = (over: Parameters<typeof url>[0], opts?: { replace?: boolean }) =>
		void goto(url(over), { replaceState: opts?.replace ?? false });

	// debounced engine bar: the URL is the state — SSR re-answers per settle
	let debounce: ReturnType<typeof setTimeout>;
	function onSearchInput() {
		clearTimeout(debounce);
		debounce = setTimeout(() => go({ q: query.trim(), page: 1 }), 250);
	}

	/* ── rows / pager ───────────────────────────────────────────── */
	const rows = $derived<TagCount[]>(
		data.search
			? data.search.items
			: data.tags.slice((data.page - 1) * data.pageSize, data.page * data.pageSize)
	);
	const total = $derived(data.search ? data.search.total : data.tags.length);
	const totalPages = $derived(Math.max(1, Math.ceil(total / data.pageSize)));

	// The frame's four columns (DESIGN-PORTAL §14.3: the default DataTable
	// header). Below lg the date/posts cells fold into the tag cell's second
	// line, so the phone keeps the grow-left/trailing-right row (§9).
	const columns: ContentColumn[] = [
		{ key: 'tag', label: 'Tag', grow: true },
		{ key: 'posts', label: 'Posts', width: '120px', hideOnMobile: true },
		{ key: 'last', label: 'Last used', width: '160px', hideOnMobile: true },
		{ key: 'manage', label: 'Manage', width: '90px', align: 'right' }
	];

	// The frame prints "Nov 29, 2026"; `updatedAt` is the only recency stamp
	// the tag wire carries (lumen bumps it on every desk touch).
	const dateFmt = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: '2-digit',
		year: 'numeric'
	});
	const stamp = (iso: string) => {
		const d = new Date(iso);
		return Number.isNaN(d.getTime()) ? 'No date' : dateFmt.format(d);
	};
	const postsLabel = (tag: TagCount) => `${tag.posts} ${tag.posts === 1 ? 'post' : 'posts'}`;

	/* ── create (the frame's ink New tag door) ──────────────────── */
	let createOpen = $state(false);
	let createName = $state('');
	let createError = $state('');
	async function create() {
		const name = createName.trim();
		if (!name || busy) return;
		// No client maxlength: lumen is the authority. It slugifies the name
		// (lowercased, non-alphanumerics collapsed) and silently caps the slug
		// at 80 chars; an empty slug is refused verbatim. A client-only cap
		// would pre-empt a rule the wire does not carry.
		busy = true;
		createError = '';
		try {
			const t = await client.createTag(name);
			createOpen = false;
			createName = '';
			message = { kind: 'ok', text: `created ${t.name} · feature it when it earns the widget` };
			await invalidateAll();
		} catch (e) {
			// lumen's refusal (duplicate, empty, invalid) renders verbatim in
			// the dialog that issued it; the create door stays open to retry.
			createError = e instanceof ApiError ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	/* ── the manage dialog (row click / the frame's ellipsis) ───── */
	let dialogTag = $state<string | null>(null);
	let draftName = $state('');
	let message = $state<{ kind: 'ok' | 'err'; text: string } | null>(null);
	let busy = $state(false);
	let usedPosts = $state<{ slug: string; title: string; status: string }[]>([]);
	let usedTotal = $state(0);
	let usedBusy = $state(false);

	const current = $derived(data.tags.find((t) => t.name === dialogTag) ?? null);

	// clicking opens client-side; the URL only carries DEEP links (a click
	// is not a shareable state — reload returning to the list is fine)
	function openDialog(tag: TagCount | string) {
		const name = typeof tag === 'string' ? tag : tag.name;
		dialogTag = name;
		draftName = name;
	}
	function closeDialog() {
		dialogTag = null;
		if (data.tag) go({ dropTag: true }, { replace: true });
	}
	// deep link (?tag=) opens the dialog; close removes the param
	$effect(() => {
		if (data.tag && data.tag !== dialogTag) {
			dialogTag = data.tag;
			draftName = data.tag;
		}
	});
	// "used in" fetches lazily on open; a stale-response guard keeps quick
	// row-switching from painting the wrong tag's posts
	let usedSeq = 0;
	$effect(() => {
		const t = dialogTag;
		if (!t) {
			usedPosts = [];
			usedTotal = 0;
			return;
		}
		const my = ++usedSeq;
		usedBusy = true;
		client
			.listPosts({ tag: [t], page: 1 })
			.then((p) => {
				if (my !== usedSeq) return;
				usedPosts = p.items.map((x) => ({ slug: x.slug, title: x.title, status: x.status }));
				usedTotal = p.total;
			})
			.catch(() => {})
			.finally(() => {
				if (my === usedSeq) usedBusy = false;
			});
	});

	async function saveDialog() {
		if (!current) return;
		const patch: { name?: string; featured?: boolean } = {};
		if (draftName.trim() && draftName.trim() !== current.name) patch.name = draftName.trim();
		await run(async () => {
			const t = await client.updateTag(current.name, patch);
			dialogTag = t.name;
			draftName = t.name;
			return patch.name ? `renamed → ${t.name} · every referencing post followed` : 'Saved';
		});
	}

	async function toggleFromDialog() {
		if (!current) return;
		await run(async () => {
			await client.updateTag(current.name, { featured: !current.featured });
			return current.featured
				? `unfeatured ${current.name}`
				: `featured ${current.name} · earendil lists it once a post uses it`;
		});
	}

	// D15: the native confirm() → the house confirm (the unthemeable OS
	// dialog is the same leak class as the native <select> ban)
	let deleteOpen = $state(false);

	async function deleteFromDialog() {
		if (!current) return;
		busy = true;
		try {
			await client.deleteTag(current.name);
			message = { kind: 'ok', text: `deleted ${current.name}` };
			closeDialog();
			await invalidateAll();
		} catch (e) {
			// guard messages stay VISIBLE IN the dialog — the count is the
			// answer to "why can't I delete this"
			message = { kind: 'err', text: e instanceof ApiError ? e.message : String(e) };
			await invalidateAll();
		} finally {
			busy = false;
		}
	}

	/* ── ops ────────────────────────────────────────────────────── */
	async function run(fn: () => Promise<string>): Promise<boolean> {
		message = null;
		try {
			message = { kind: 'ok', text: await fn() };
			await invalidateAll();
			return true;
		} catch (e) {
			message = { kind: 'err', text: e instanceof ApiError ? e.message : String(e) };
			await invalidateAll();
			return false;
		}
	}

	/* ── palette verbs ──────────────────────────────────────────── */
	$effect(() => {
		const cmds: Command[] = [];
		cmds.push(
			editField({
				id: 'tags.new',
				title: 'Create tag',
				pill: 'tag',
				seed: '',
				commit: (v) => {
					createName = v;
					createOpen = true;
					return true;
				}
			})
		);
		cmds.push(
			editField({
				id: 'tags.filter',
				title: 'Search the vocabulary',
				pill: 'find',
				seed: data.q,
				commit: (v) => {
					go({ q: v.trim(), page: 1 });
					return true;
				}
			})
		);
		setPageCommands(cmds);
		return () => setPageCommands([]);
	});
</script>

<svelte:head>
	<title>Tags · mellon</title>
</svelte:head>

<section class="flex flex-col gap-4">
	<Dialog.Root
		bind:open={createOpen}
		onOpenChange={(open) => {
			if (!open) {
				createName = '';
				createError = '';
			}
		}}
	>
		<PageHeader
			title="Tags"
			subtitle={`${data.tags.length} ${data.tags.length === 1 ? 'tag' : 'tags'} · the vocabulary lumen curates.`}
		>
			{#snippet actions()}
				<Dialog.Trigger
					class="touch-target flex h-8 shrink-0 items-center gap-2 rounded-md bg-foreground px-3.5 text-[13px] font-medium whitespace-nowrap text-background transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
				>
					New tag
				</Dialog.Trigger>
			{/snippet}
		</PageHeader>

		<!-- The frame's create door: a name, then the desk takes it. Closes on
		     success only; a lumen refusal renders verbatim inside the dialog. -->
		<Dialog.Content class="gap-0 overflow-hidden p-0 sm:max-w-[440px]">
			<Dialog.Header class="gap-1 px-5 pt-5 pb-4">
				<Dialog.Title class="text-xl font-semibold tracking-tight">New tag</Dialog.Title>
				<Dialog.Description class="text-xs leading-relaxed text-muted-foreground">
					The name is the vocabulary entry; assigning it stays with the posts.
				</Dialog.Description>
			</Dialog.Header>
			<form
				class="flex flex-col"
				onsubmit={(e) => {
					e.preventDefault();
					void create();
				}}
			>
				<div class="flex flex-col gap-3 px-5 pb-4">
					<label class="flex flex-col gap-1.5">
						<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
							>Name</span
						>
						<Input
							bind:value={createName}
							required
							autofocus
							placeholder="new-tag-name"
							class="h-11 font-mono text-[13px]"
						/>
					</label>
					{#if createError}
						<p class="text-xs leading-relaxed text-danger" role="alert">{createError}</p>
					{/if}
				</div>
				<div class="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
					<Dialog.Close
						class="h-9 rounded-lg border border-border bg-card px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
					>
						Cancel
					</Dialog.Close>
					<Button
						type="submit"
						variant="primary"
						class="h-9 rounded-md bg-foreground text-background hover:bg-foreground/90"
						disabled={!createName.trim() || busy}
					>
						<Plus class="size-3.5" aria-hidden="true" /> Create tag
					</Button>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Root>

	{#if message}
		<p
			class="w-fit rounded-sm px-3 py-1 text-xs {message.kind === 'ok'
				? 'bg-brand/10 text-brand'
				: 'text-danger'}"
			role="status"
		>
			{message.text}
		</p>
	{/if}

	<!-- Toolbar: the frame's one search field and its Sort · most used control
	     (phones stack them; the select keeps its full-height hit on touch). -->
	<div class="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:gap-2.5">
		<div class="relative min-w-0 grow">
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
				aria-hidden="true"
			/>
			<Input
				type="text"
				bind:value={query}
				oninput={onSearchInput}
				autocomplete="off"
				aria-label="Search tags"
				placeholder="Search tags"
				class="h-11 w-full pr-9 pl-10 text-[13px] placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-brand/40 lg:h-9"
			/>
			{#if query}
				<Button
					type="button"
					variant="soft"
					class="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full"
					onclick={() => {
						query = '';
						go({ q: '', page: 1 });
					}}
					aria-label="Clear tag search"
					title="Clear search"
				>
					<X class="size-3.5" />
				</Button>
			{/if}
		</div>

		<!-- While ?q= lives the engine owns relevance; a sort pick would be
		     silently dropped, so the control rests (the posts/photos guard). -->
		<Select.Root
			type="single"
			items={sortItems}
			value={data.sort}
			disabled={!!data.q}
			onValueChange={(value) => go({ sort: value, page: 1 })}
		>
			<Select.Trigger
				aria-label="Sort tags"
				title={data.q ? 'relevance order while searching' : undefined}
				class="h-11 shrink-0 gap-2 rounded-lg bg-card px-3 text-[13px] lg:h-9"
			>
				<span class="whitespace-nowrap">
					<span class="text-muted-foreground">Sort</span>
					<span class="px-1 text-muted-foreground">·</span>
					<span class="font-medium text-foreground">{sortLabel}</span>
				</span>
			</Select.Trigger>
			<Select.Content>
				{#each sortItems as item (item.value)}
					<Select.Item value={item.value} label={item.label} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>

	{#if data.q}
		<p class="text-xs leading-relaxed text-muted-foreground" role="status">
			engine results · {total} matching “{data.q}” · order is relevance
		</p>
	{/if}

	<DataTable
		{columns}
		{rows}
		rowKey={(tag) => tag.name}
		label="Tags"
		onRowClick={(tag, event) => {
			// the in-cell Manage control is the keyboard path; the row click is
			// pointer sugar that must not double-fire from that button
			if (!(event.target as HTMLElement).closest('button,a')) openDialog(tag);
		}}
	>
		{#snippet cell(tag: TagCount, column: ContentColumn)}
			{#if column.key === 'tag'}
				<span class="block min-w-0">
					<span class="block truncate text-[13px] leading-[18px] font-medium text-foreground">
						{tag.name}
					</span>
					<span class="block text-[11px] leading-4 text-muted-foreground lg:hidden">
						{postsLabel(tag)} · {stamp(tag.updatedAt)}
					</span>
					{#if tag.featured}
						<span class="sr-only"> · in the earendil TOPICS widget</span>
					{/if}
				</span>
			{:else if column.key === 'posts'}
				<span
					class="font-mono text-[12px] tabular-nums {tag.posts
						? 'text-muted-foreground'
						: 'text-muted-foreground/50'}"
				>
					{tag.posts}
				</span>
			{:else if column.key === 'last'}
				<time
					datetime={tag.updatedAt}
					title="Last touch in lumen (updatedAt), not a post's use"
					class="font-mono text-[12px] text-muted-foreground tabular-nums"
				>
					{stamp(tag.updatedAt)}
				</time>
			{:else if column.key === 'manage'}
				<Button
					type="button"
					variant="quiet"
					size="icon-sm"
					class="touch-target ml-auto border-transparent bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
					onclick={() => openDialog(tag)}
					aria-label={`Manage ${tag.name}`}
					title="Manage tag"
				>
					<Ellipsis class="size-4" aria-hidden="true" />
				</Button>
			{/if}
		{/snippet}

		{#snippet empty()}
			{#if data.q}
				<EmptyState
					icon={SearchX}
					title={`Nothing matches “${data.q}”`}
					description="The engine searches the whole vocabulary. Clear the query to browse it again."
				>
					{#snippet action()}
						<Button
							variant="quiet"
							onclick={() => {
								query = '';
								go({ q: '', page: 1 });
							}}>Clear search</Button
						>
					{/snippet}
				</EmptyState>
			{:else}
				<EmptyState
					icon={Hash}
					title="The vocabulary is empty"
					description="Tags exist independently of posts. Create the first name here; assign it in the editor."
				>
					{#snippet action()}
						<Button variant="primary" onclick={() => (createOpen = true)}>New tag</Button>
					{/snippet}
				</EmptyState>
			{/if}
		{/snippet}

		{#snippet footer()}
			{@const start = (data.page - 1) * data.pageSize + 1}
			{@const end = Math.min(data.page * data.pageSize, total)}
			<span class="font-mono text-[11px] text-muted-foreground tabular-nums">
				{total === 0 ? '0' : `${start}–${end}`} of {total}
			</span>
			{#if totalPages > 1}
				<div class="flex items-center gap-2">
					{#if data.page > 1}
						<a
							href={url({ page: data.page - 1 })}
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-foreground transition-colors hover:bg-muted"
							>← prev</a
						>
					{:else}
						<span
							class="flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[13px] text-muted-foreground/40"
							aria-disabled="true">← prev</span
						>
					{/if}
					{#if data.page < totalPages}
						<a
							href={url({ page: data.page + 1 })}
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

	<p class="text-xs leading-relaxed text-muted-foreground/70">
		Manage opens the tag's settings: rename propagates to every post (id-keyed), feature decides the
		widget (a featured tag shows up once a published post uses it), delete refuses while any live
		post references the name. Last used is the tag's last touch in lumen (updatedAt), the only
		recency stamp the wire carries; posts do not stamp their own use.
	</p>
</section>

<Dialog.Root
	open={dialogTag !== null && current !== null}
	onOpenChange={(open) => {
		if (!open) closeDialog();
	}}
>
	<Dialog.Content
		class="flex max-h-[85svh] w-full flex-col gap-0 overflow-hidden p-0 max-lg:top-auto max-lg:right-0 max-lg:bottom-0 max-lg:left-0 max-lg:mx-0 max-lg:my-0 max-lg:max-w-none max-lg:rounded-t-2xl max-lg:rounded-b-none lg:top-0 lg:right-0 lg:bottom-0 lg:left-auto lg:my-0 lg:h-full lg:max-h-none lg:w-[440px] lg:max-w-none lg:rounded-none lg:border-l lg:border-border"
	>
		{#if current}
			<Dialog.Header class="shrink-0 gap-1 border-b border-border px-5 py-4 pr-14">
				<Dialog.Title class="flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight">
					<Hash class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span class="truncate">{current.name}</span>
				</Dialog.Title>
				<Dialog.Description class="font-mono text-[10px] text-muted-foreground">
					{current.posts}
					{current.posts === 1 ? 'post' : 'posts'} · created {stamp(current.createdAt)} · touched {stamp(
						current.updatedAt
					)}
				</Dialog.Description>
			</Dialog.Header>

			<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
				<label class="flex flex-col gap-1.5">
					<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
						>Name</span
					>
					<input
						bind:value={draftName}
						use:focusOnMount
						class="h-11 rounded-md border border-border bg-transparent px-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
					/>
				</label>

				<button
					type="button"
					onclick={() => void toggleFromDialog()}
					aria-pressed={current.featured}
					aria-label="Toggle featured"
					class="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-xs transition-colors hover:border-brand/60"
				>
					<span class="text-muted-foreground">In the earendil TOPICS widget</span>
					<span
						class="flex items-center gap-1.5 {current.featured
							? 'text-brand'
							: 'text-muted-foreground'}"
					>
						{#if current.featured}<Check class="size-3.5" /> featured{:else}<Minus
								class="size-3.5"
							/> hidden{/if}
					</span>
				</button>

				<div class="flex flex-col gap-1">
					<p class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
						Used by {usedTotal}
						{usedTotal === 1 ? 'post' : 'posts'}
					</p>
					{#if usedBusy}
						<p class="text-xs text-muted-foreground/60">loading…</p>
					{:else}
						<div class="flex max-h-48 flex-col gap-1 overflow-y-auto">
							{#each usedPosts as p (p.slug)}
								<a
									href="/posts/{p.slug}"
									class="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
								>
									<span class="truncate">{p.title}</span>
									<span class="shrink-0 text-[10px] uppercase">{p.status}</span>
								</a>
							{:else}
								<p class="px-2 text-xs text-muted-foreground/60">
									Lives in the vocabulary only, free to delete.
								</p>
							{/each}
						</div>
					{/if}
				</div>

				{#if message}
					<p class="text-xs {message.kind === 'ok' ? 'text-brand' : 'text-danger'}" role="status">
						{message.text}
					</p>
				{/if}
			</div>

			<div
				class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4"
			>
				<Button
					type="button"
					variant="danger"
					class="gap-1.5 disabled:opacity-40"
					onclick={() => (deleteOpen = true)}
					disabled={busy}
				>
					<Trash2 class="size-3.5" /> Delete
				</Button>
				<div class="flex gap-2">
					<Button type="button" variant="quiet" class="px-3 py-1.5" onclick={closeDialog}>
						Close
					</Button>
					<Button
						type="button"
						variant="primary"
						class="px-4 py-1.5 disabled:opacity-40"
						disabled={busy || !draftName.trim()}
						onclick={() => void saveDialog()}
					>
						Save
					</Button>
				</div>
			</div>

			{#if deleteOpen}
				<Confirm
					heading={`Delete "${current.name}" from the vocabulary?`}
					confirmLabel="Delete tag"
					onConfirm={() => {
						deleteOpen = false;
						void deleteFromDialog();
					}}
					onClose={() => (deleteOpen = false)}
				/>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
