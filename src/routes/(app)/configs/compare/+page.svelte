<script lang="ts">
	import { goto } from '$app/navigation';
	import { ArrowLeftRight, Eye, EyeOff, GitCompareArrows } from 'lucide-svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import PathPicker from '#lib/components/vault/path-picker.svelte';
	import { stateToggle } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import {
		alignDiff,
		diffSecrets,
		displayValue,
		DIFF_BLOCK,
		orderEnvs,
		tableDiff,
		type CompareContent
	} from '#lib/secrets-diff.ts';
	import DiffTable from '#lib/components/DiffTable.svelte';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// as const: the segmented loops hand TYPED values to the state setters
	const PRESENTATIONS = ['table', 'split', 'inline'] as const;

	let presentation = $state<'table' | 'split' | 'inline'>('table');
	let content = $state<CompareContent>('parsed');
	let revealAll = $state(false); // display-only, never persisted (masked is the safe default)
	// wrap: long secret lines wrap instead of hiding behind a horizontal
	// scrollbar — the mobile default the owner asked for; persisted furniture.
	let wrap = $state(true);
	let hideSame = $state(false);

	// Preferences survive navigation but NOT the first-paint: read once on
	// mount (guarded by a PRIMITIVE flag — an effect that writes state it
	// reads without a convergence gate loops; the INTERNAL 200 lesson), then
	// persist on every change. localStorage: presentation taste is device
	// furniture, not page state — URLs stay shareable without it.
	let prefsLoaded = $state(false);
	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!prefsLoaded) {
			prefsLoaded = true;
			const p = localStorage.getItem('mellon.compare.presentation');
			const c = localStorage.getItem('mellon.compare.content');
			if (p === 'table' || p === 'split' || p === 'inline') presentation = p;
			if (c === 'parsed' || c === 'raw') content = c;
			wrap = localStorage.getItem('mellon.compare.wrap') !== '0';
			return;
		}
		localStorage.setItem('mellon.compare.presentation', presentation);
		localStorage.setItem('mellon.compare.content', content);
		localStorage.setItem('mellon.compare.wrap', wrap ? '1' : '0');
	});

	const apps = $derived.by(() => {
		const out: { app: string; envs: string[] }[] = [];
		for (const p of data.paths) {
			const hit = out.find((x) => x.app === p.app);
			if (hit) hit.envs.push(p.env);
			else out.push({ app: p.app, envs: [p.env] });
		}
		return out.sort((a, b) => a.app.localeCompare(b.app));
	});
	const envs = $derived(orderEnvs(apps.find((a) => a.app === data.app)?.envs ?? []));
	const versionsDesc = $derived(
		[...(data.meta?.versions ?? [])].sort((a, b) => b.version - a.version)
	);
	const pinned = $derived(data.meta?.pinnedVersion ?? null);
	// one class source for every scrolling text mode (split rows + inline
	// ops) — table is cells, not lines, so wrap doesn't apply there.
	// `kind` adds the BLOCK highlight (a solid row background — the shared
	// DIFF_BLOCK language, not a font-only tint).
	const lineCls = (tone: string, kind?: 'add' | 'del' | 'same' | null) =>
		`${wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'} ${tone} ${
			kind && kind !== 'same' ? DIFF_BLOCK[kind] : ''
		}`;

	const fmt = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric' });
	const stamp = (iso: string) => {
		const d = new Date(iso);
		return Number.isNaN(d.getTime()) ? '' : fmt.format(d);
	};

	// hand-rolled query: the linter rightly bans MUTABLE URLSearchParams in
	// component state paths — and we need exactly four pairs.
	const go = (o: { app?: string; env?: string; from?: number; to?: number }) => {
		const params: [string, string | number][] = [
			['app', o.app ?? data.app],
			['env', o.env ?? data.env]
		];
		const from = o.from ?? data.fromV;
		const to = o.to ?? data.toV;
		if (from) params.push(['from', from]);
		if (to) params.push(['to', to]);
		const qs = params.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
		void goto(`/configs/compare?${qs}`);
	};
	// A path change must not carry the old pair's version numbers: the load
	// clamps them, but asking with no pair lets the server pick head/prev.
	const goPath = (app: string, env: string) => {
		void goto(`/configs/compare?app=${encodeURIComponent(app)}&env=${encodeURIComponent(env)}`);
	};
	const swap = () => go({ from: data.toV, to: data.fromV });

	const fromData = $derived(data.fromPayload?.data ?? {});
	const toData = $derived(data.toPayload?.data ?? {});
	const ready = $derived(!!(data.fromPayload && data.toPayload));
	const ops = $derived(ready ? diffSecrets(fromData, toData, content, revealAll) : []);
	const splitRows = $derived(alignDiff(ops));
	const table = $derived(tableDiff(fromData, toData));
	const counts = $derived.by(() => {
		const out = { added: 0, changed: 0, removed: 0 };
		for (const r of table) if (r.status !== 'same') out[r.status]++;
		return out;
	});
	const shownTable = $derived(hideSame ? table.filter((r) => r.status !== 'same') : table);

	// The Vault diff frame carries the status in the row fill, not a chip:
	// a whole added/removed key row is solid, a changed key row is amber.
	const rowTone = (row: (typeof table)[number]) =>
		row.status === 'added'
			? 'bg-diff-add text-white dark:bg-diff-add/15 dark:text-diff-add'
			: row.status === 'removed'
				? 'bg-diff-del text-white dark:bg-diff-del/15 dark:text-diff-del'
				: row.status === 'changed'
					? 'bg-accent-amber/10'
					: '';
	const keyTone = (row: (typeof table)[number]) => (row.status === 'same' ? '' : 'font-medium');
	const valueTone = (row: (typeof table)[number]) =>
		row.status === 'added'
			? 'text-white/90 dark:text-diff-add'
			: row.status === 'removed'
				? 'text-white/90 dark:text-diff-del'
				: row.status === 'changed'
					? 'text-foreground'
					: 'text-muted-foreground';
	const sideTone = (row: (typeof table)[number]) =>
		row.status === 'added'
			? 'text-white/70 dark:text-diff-add/80'
			: row.status === 'removed'
				? 'text-white/70 dark:text-diff-del/80'
				: 'text-muted-foreground';

	// palette verbs for THIS page — same contract as the editor page
	$effect(() => {
		const cycle = () =>
			(presentation =
				presentation === 'table' ? 'split' : presentation === 'split' ? 'inline' : 'table');
		const cmds: Command[] = [
			{
				id: 'compare.presentation',
				title: `Presentation: ${presentation}`,
				group: 'actions',
				shortcut: 'cycle',
				run: cycle
			},
			stateToggle({
				id: 'compare.content',
				title: content === 'parsed' ? 'Switch to raw JSON' : 'Switch to parsed view',
				on: content === 'raw',
				onHint: 'raw',
				offHint: 'parsed',
				run: () => (content = content === 'parsed' ? 'raw' : 'parsed')
			}),
			stateToggle({
				id: 'compare.wrap',
				title: wrap ? 'Turn off line wrap' : 'Wrap long lines',
				on: wrap,
				onHint: 'wrapped',
				offHint: 'nowrap',
				run: () => (wrap = !wrap)
			}),
			stateToggle({
				id: 'compare.hide-same',
				title: hideSame ? 'Show unchanged keys' : 'Hide unchanged keys',
				on: hideSame,
				onHint: 'hidden',
				offHint: 'shown',
				run: () => (hideSame = !hideSame)
			}),
			stateToggle({
				id: 'compare.reveal',
				title: revealAll ? 'Hide all values' : 'Show all values',
				on: revealAll,
				onHint: 'shown',
				offHint: 'masked',
				run: () => (revealAll = !revealAll)
			}),
			{ id: 'compare.swap', title: 'Swap versions', group: 'actions', run: swap },
			{
				id: 'compare.back',
				title: 'Back to Values',
				group: 'actions',
				run: () => void goto(`/configs/vault?app=${data.app}&env=${data.env}`)
			}
		];
		setPageCommands(cmds);
		return () => setPageCommands([]);
	});
</script>

<svelte:head>
	<title>Compare · Vault · mellon</title>
</svelte:head>

<section class="flex flex-col gap-4">
	<PathPicker
		{apps}
		app={data.app}
		env={data.env}
		{envs}
		pinnedVersion={pinned}
		cas={data.meta?.currentVersion ?? 0}
		onApp={(app) => {
			const first = apps.find((a) => a.app === app)?.envs[0] ?? 'dev';
			goPath(app, first);
		}}
		onEnv={(env) => goPath(data.app, env)}
	/>

	<div class="flex items-end justify-between gap-2">
		<h1
			class="flex items-center gap-2 text-2xl leading-[34px] font-semibold tracking-tight lg:sr-only"
		>
			<GitCompareArrows class="size-5 text-muted-foreground lg:hidden" aria-hidden="true" />
			Compare versions
		</h1>
	</div>

	<!-- The frame's control row: from ⇄ to, then the view segment, then the
	     display toggle. Raw/parsed, wrap and hide-unchanged stay palette verbs
	     (the frame does not print them; the palette keeps them reachable). -->
	<div class="flex flex-wrap items-end gap-2">
		<div class="flex flex-wrap items-end gap-2">
			<label class="flex min-w-0 flex-col gap-1">
				<span class="font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
					>from</span
				>
				<Select.Root
					type="single"
					items={versionsDesc.map((v) => ({
						value: String(v.version),
						label: `v${v.version}${v.version === pinned ? ' · pinned' : ''}${v.version === data.meta?.currentVersion ? ' · head' : ''} · ${stamp(v.createdTime)}${v.destroyed ? ' · destroyed' : ''}`
					}))}
					value={String(data.fromV)}
					onValueChange={(from) => go({ from: Number(from) })}
				>
					<Select.Trigger size="sm" aria-label="From version" class="w-28 justify-between">
						<Select.Value />
					</Select.Trigger>
					<Select.Content class="min-w-[340px]">
						{#each versionsDesc as v (v.version)}
							<Select.Item
								value={String(v.version)}
								label={`v${v.version}${v.version === pinned ? ' · pinned' : ''}${v.version === data.meta?.currentVersion ? ' · head' : ''} · ${stamp(v.createdTime)}${v.destroyed ? ' · destroyed' : ''}`}
							/>
						{/each}
					</Select.Content>
				</Select.Root>
			</label>
			<Button
				type="button"
				onclick={swap}
				aria-label="Swap versions"
				variant="quiet"
				class="mb-0.5 px-2 py-1.5"
			>
				<ArrowLeftRight class="size-3.5" />
			</Button>
			<label class="flex min-w-0 flex-col gap-1">
				<span class="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">to</span
				>
				<Select.Root
					type="single"
					items={versionsDesc.map((v) => ({
						value: String(v.version),
						label: `v${v.version}${v.version === pinned ? ' · pinned' : ''}${v.version === data.meta?.currentVersion ? ' · head' : ''} · ${stamp(v.createdTime)}${v.destroyed ? ' · destroyed' : ''}`
					}))}
					value={String(data.toV)}
					onValueChange={(to) => go({ to: Number(to) })}
				>
					<Select.Trigger size="sm" aria-label="To version" class="w-28 justify-between">
						<Select.Value />
					</Select.Trigger>
					<Select.Content class="min-w-[340px]">
						{#each versionsDesc as v (v.version)}
							<Select.Item
								value={String(v.version)}
								label={`v${v.version}${v.version === pinned ? ' · pinned' : ''}${v.version === data.meta?.currentVersion ? ' · head' : ''} · ${stamp(v.createdTime)}${v.destroyed ? ' · destroyed' : ''}`}
							/>
						{/each}
					</Select.Content>
				</Select.Root>
			</label>
		</div>

		<div class="flex flex-wrap items-end gap-2 sm:ml-auto">
			<div class="flex flex-col gap-1">
				<span class="font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
					>view</span
				>
				<div
					class="flex rounded-lg border border-border bg-muted p-0.5"
					role="group"
					aria-label="Presentation"
				>
					{#each PRESENTATIONS as p (p)}
						<button
							type="button"
							onclick={() => (presentation = p)}
							aria-pressed={presentation === p}
							class="h-8 rounded-md px-3 text-xs capitalize transition-colors {presentation === p
								? 'bg-card text-foreground ring-1 ring-border'
								: 'text-muted-foreground hover:text-foreground'}"
						>
							{p}
						</button>
					{/each}
				</div>
			</div>
			<Button
				type="button"
				onclick={() => (revealAll = !revealAll)}
				aria-pressed={revealAll}
				aria-label={revealAll ? 'Hide values' : 'Show values'}
				variant="quiet"
				class="gap-1.5 {revealAll
					? 'border-accent-amber bg-accent-amber/10 text-accent-amber'
					: 'hover:text-foreground'}"
			>
				{#if revealAll}<EyeOff class="size-3.5" />{:else}<Eye class="size-3.5" />{/if}
				{revealAll ? 'Hide values' : 'Show values'}
			</Button>
		</div>
	</div>

	{#if !ready}
		<div class="rounded-lg border border-border bg-card">
			<EmptyState
				title="Nothing to compare"
				description={data.meta && data.meta.versions.length <= 1
					? 'This path has a single version. Save another version to open a comparison.'
					: 'The selected versions are unreadable (destroyed, or outside policy scope).'}
			/>
		</div>
	{:else if presentation === 'table'}
		<div class="hidden lg:block">
			<DiffTable
				rows={shownTable}
				keyHeading="Key"
				fromHeading={`v${data.fromV}`}
				toHeading={`v${data.toV}`}
				showStatus={false}
				dimSame={false}
				cell={configCell}
				rowClass={rowTone}
				keyClass={keyTone}
				keyLeading={keyMark}
				foot={configFoot}
			/>
			{#snippet configCell(row: (typeof table)[number], side: 'from' | 'to')}
				{@const val = side === 'from' ? row.from : row.to}
				{@const tone = valueTone(row)}
				<td
					class="max-w-40 truncate px-4 py-2 {tone}"
					title={val === null ? '' : displayValue(val, revealAll)}
				>
					{val === null ? 'absent' : displayValue(val, revealAll)}
				</td>
			{/snippet}
			{#snippet keyMark(row: (typeof table)[number])}
				{#if row.status === 'changed'}
					<span class="size-1.5 rounded-full bg-accent-amber" aria-hidden="true"></span>
				{/if}
			{/snippet}
			{#snippet configFoot()}
				{counts.added} added · {counts.changed} changed · {counts.removed} removed · v{data.fromV} → v{data.toV}
			{/snippet}
		</div>

		<!-- Phones: one content column, one card per key, both sides named. -->
		<ul class="flex flex-col gap-2 lg:hidden">
			{#each shownTable as row (row.key)}
				<li class="rounded-lg border border-border p-3 {rowTone(row)}">
					<div class="flex items-center justify-between gap-2">
						<span class="flex items-center gap-1.5 font-mono text-xs {keyTone(row)}">
							{#if row.status === 'changed'}
								<span class="size-1.5 rounded-full bg-accent-amber" aria-hidden="true"></span>
							{/if}
							{row.key}
						</span>
						<span
							class="font-mono text-[10px] tracking-widest uppercase {row.status === 'added'
								? 'text-white/80 dark:text-diff-add/80'
								: row.status === 'removed'
									? 'text-white/80 dark:text-diff-del/80'
									: 'text-muted-foreground'}"
						>
							{row.status}
						</span>
					</div>
					<div class="mt-2 flex flex-col gap-0.5 font-mono text-[11px]">
						<div class="flex gap-2">
							<span class="w-9 shrink-0 {sideTone(row)}">v{data.fromV}</span>
							<span class="min-w-0 break-words {valueTone(row)}">
								{row.from === null ? 'absent' : displayValue(row.from, revealAll)}
							</span>
						</div>
						<div class="flex gap-2">
							<span class="w-9 shrink-0 {sideTone(row)}">v{data.toV}</span>
							<span class="min-w-0 break-words {valueTone(row)}">
								{row.to === null ? 'absent' : displayValue(row.to, revealAll)}
							</span>
						</div>
					</div>
				</li>
			{:else}
				<li class="rounded-lg border border-border bg-card">
					<EmptyState title="No changed keys" description="Every key is unchanged in this pair." />
				</li>
			{/each}
		</ul>

		<p class="px-1 font-mono text-[10px] text-muted-foreground/70 lg:hidden">
			{counts.added} added · {counts.changed} changed · {counts.removed} removed
		</p>
	{:else if presentation === 'split'}
		<div class="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
			<div class="min-w-0 overflow-x-auto rounded-lg border border-border bg-card">
				<p
					class="border-b border-border px-3 py-1.5 font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
				>
					v{data.fromV} · from
				</p>
				<div class="px-3 py-2 font-mono text-[11px] leading-relaxed">
					{#each splitRows as r, i (i)}
						<div
							class={lineCls(
								r.left?.kind === 'del' ? 'text-diff-del' : 'text-muted-foreground/80',
								r.left?.kind
							)}
						>
							{r.left?.text ?? '\u00A0'}
						</div>
					{/each}
				</div>
			</div>
			<div class="min-w-0 overflow-x-auto rounded-lg border border-border bg-card">
				<p
					class="border-b border-border px-3 py-1.5 font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
				>
					v{data.toV} · to
				</p>
				<div class="px-3 py-2 font-mono text-[11px] leading-relaxed">
					{#each splitRows as r, i (i)}
						<div
							class={lineCls(
								r.right?.kind === 'add' ? 'text-diff-add' : 'text-muted-foreground/80',
								r.right?.kind
							)}
						>
							{r.right?.text ?? '\u00A0'}
						</div>
					{/each}
				</div>
			</div>
		</div>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-border bg-card px-3 py-2">
			<div class="font-mono text-[11px] leading-relaxed">
				{#each ops as op, i (i + ':' + op.kind + ':' + op.text)}
					<div
						class={lineCls(
							op.kind === 'add'
								? 'text-diff-add'
								: op.kind === 'del'
									? 'text-diff-del'
									: 'text-muted-foreground',
							op.kind
						)}
					>
						{op.kind === 'add' ? '+' : op.kind === 'del' ? '-' : '\u00A0'}
						{op.text}
					</div>
				{/each}
			</div>
		</div>
	{/if}

	<p class="text-xs leading-relaxed text-muted-foreground/70">
		values mask by default (short ones read as-is); "show values" is display-only and resets on
		reload — Bao's audit holds the true bytes
	</p>
</section>
