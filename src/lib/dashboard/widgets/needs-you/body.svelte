<script lang="ts">
	import { onMount } from 'svelte';
	import { ChevronRight } from 'lucide-svelte';
	import { page } from '$app/state';
	import { client, ApiError } from '#lib/api/client.ts';
	import type { TaskWorkspace } from '#lib/api/types.ts';
	import {
		configNeed,
		dueMeta,
		overdueNeed,
		NEED_BADGE_HEIGHT_PX,
		NEED_ROW_HEIGHT_PX,
		type ConfigNeed,
		type OverdueNeed
	} from './rows.ts';

	/**
	 * The Needs-you widget body (the Home frame's full-width summary, the
	 * data probe 2026-12-03): one row per honest signal — drafts, the
	 * overdue task, the config row — each with its own door. Three calls,
	 * and each fires ONLY when its scope is held: the widget mounts on
	 * ANY of the three scope families, a row without its scope never
	 * fetches and never renders. The badge is the number of available
	 * rows, never a hardcoded count.
	 *
	 * The mock's deployed-vs-head meta (`v12 → v14`) does not exist on
	 * the wire; the config row renders only pin-vs-head or key-shape
	 * drift, and stays silent when neither is true.
	 *
	 * PREVIEW MODE (the picker): the real structure with placeholder
	 * content, never a fetch.
	 */
	let { preview = false }: { preview?: boolean } = $props();

	const TASKS_SCOPES = ['tasks:create', 'tasks:update', 'tasks:manage'];
	const scopes = $derived((page.data?.principal?.scopes ?? []) as string[]);
	const held = (scope: string) => scopes.includes(scope);
	const canDrafts = $derived(held('content:manage'));
	const canOverdue = $derived(TASKS_SCOPES.some(held));
	const canConfig = $derived(held('secrets:admin'));

	let loading = $state(true);
	let drafts = $state<number | null>(null);
	let overdue = $state<OverdueNeed | null>(null);
	let config = $state<ConfigNeed | null>(null);
	let failed = $state<{ source: string; message: string }[]>([]);

	async function load() {
		loading = true;
		failed = [];
		const quiet = (source: string, fallback: string) => (e: unknown) => {
			// lumen's copy verbatim (the ghost-field rule), a quiet fallback otherwise
			failed.push({ source, message: e instanceof ApiError ? e.message : fallback });
		};
		const jobs: Promise<void>[] = [];
		if (canDrafts) {
			jobs.push(
				client
					.listPosts({ status: 'draft' })
					.then((p) => {
						drafts = p.total;
					})
					.catch(quiet('drafts', 'could not load drafts'))
			);
		}
		if (canOverdue) {
			// ONE call answers both the count and the row (the workspace's
			// stats + the overdue task itself — the same read the Tasks
			// widget makes, so the two cards can never disagree).
			jobs.push(
				client
					.tasksWorkspace({ view: 'today' })
					.then((w: TaskWorkspace) => {
						overdue = overdueNeed(w.tasks, w.stats);
					})
					.catch(quiet('tasks', 'could not load tasks'))
			);
		}
		if (canConfig) {
			jobs.push(
				client
					.estateSummary()
					.then((rows) => {
						config = configNeed(rows);
					})
					.catch(quiet('configs', 'could not load configs'))
			);
		}
		await Promise.allSettled(jobs);
		loading = false;
	}

	onMount(() => {
		if (preview) {
			loading = false;
			return;
		}
		void load();
	});

	interface NeedRow {
		kind: 'drafts' | 'overdue' | 'config';
		copy: string;
		meta: string;
		href: string;
	}

	const needRows = $derived.by(() => {
		const out: NeedRow[] = [];
		if (drafts !== null && drafts > 0) {
			out.push({
				kind: 'drafts',
				copy: `${drafts} ${drafts === 1 ? 'draft' : 'drafts'} unpublished`,
				meta: 'Posts',
				href: '/posts'
			});
		}
		if (overdue) {
			const titled = overdue.title ? `: ${overdue.title}` : '';
			out.push({
				kind: 'overdue',
				copy: `${overdue.count} ${overdue.count === 1 ? 'task' : 'tasks'} overdue${titled}`,
				meta: dueMeta(overdue.dueAt),
				href: '/tasks'
			});
		}
		if (config) {
			out.push({
				kind: 'config',
				copy:
					config.kind === 'pin'
						? `Config pinned at v${config.pinnedVersion}, head v${config.version} in ${config.app} ${config.env}`
						: `Config shape drift in ${config.app} ${config.env}, ${config.keys} of ${config.appMax} keys`,
				meta: 'Vault',
				href: '/configs'
			});
		}
		return out;
	});
</script>

{#if preview}
	<!-- the REAL structure (dot + copy + mono meta rows), placeholders, no fetch -->
	<div data-slot="needs-you-preview" class="flex flex-col">
		{#each [0, 1, 2] as i (i)}
			<div
				data-slot="needs-you-preview-row"
				style={`height: ${NEED_ROW_HEIGHT_PX}px`}
				class="flex items-center gap-2 border-b border-border/60 px-1 last:border-0"
			>
				<span class="size-1.5 shrink-0 rounded-full bg-muted/70"></span>
				<span class="h-3 w-2/5 animate-pulse rounded bg-muted/70"></span>
				<span class="ml-auto h-2.5 w-12 shrink-0 animate-pulse rounded bg-muted/50"></span>
			</div>
		{/each}
	</div>
{:else if loading}
	<div class="flex flex-col" role="status" aria-busy="true" aria-label="Loading needs attention">
		{#each [0, 1, 2] as i (i)}
			<span
				data-slot="needs-you-loading-row"
				style={`height: ${NEED_ROW_HEIGHT_PX}px`}
				class="animate-pulse border-b border-border/60 last:border-0"
				aria-hidden="true"
			></span>
		{/each}
	</div>
{:else}
	<div class="flex flex-col">
		{#if needRows.length > 0}
			<!-- the badge: the number of available rows, never a hardcoded count -->
			<p
				data-slot="needs-you-count"
				style={`height: ${NEED_BADGE_HEIGHT_PX}px`}
				class="self-end font-mono text-[10px] leading-3 text-muted-foreground/70"
			>
				{needRows.length}<span class="sr-only">
					{needRows.length === 1 ? ' row needs attention' : ' rows need attention'}</span
				>
			</p>
		{/if}
		{#if needRows.length === 0 && failed.length === 0}
			<p data-slot="needs-you-empty" class="px-2 py-3 text-xs text-muted-foreground">
				Nothing needs you right now.
			</p>
		{/if}
		{#each needRows as row (row.kind)}
			<a
				href={row.href}
				data-slot="needs-you-row"
				data-kind={row.kind}
				style={`height: ${NEED_ROW_HEIGHT_PX}px`}
				class="flex items-center gap-2 border-b border-border/60 px-1 transition-colors last:border-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
			>
				<span class="size-1.5 shrink-0 rounded-full bg-accent-amber" aria-hidden="true"></span>
				<span class="min-w-0 flex-1 truncate text-[13px] text-foreground">{row.copy}</span>
				{#if row.meta}
					<span class="shrink-0 font-mono text-xs text-muted-foreground">{row.meta}</span>
				{/if}
				<ChevronRight class="size-3.5 shrink-0 text-muted-foreground/40" aria-hidden="true" />
			</a>
		{/each}
		{#if failed.length > 0}
			<div class="mt-2 flex flex-col items-start gap-1">
				{#each failed as f, i (i)}
					<p class="text-xs leading-relaxed text-danger" role="alert">{f.message}</p>
				{/each}
				<button
					type="button"
					onclick={() => void load()}
					class="rounded-md border border-border px-3 py-1 font-mono text-[10px] tracking-wide text-muted-foreground uppercase transition-colors hover:border-brand/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
				>
					Retry
				</button>
			</div>
		{/if}
	</div>
{/if}
