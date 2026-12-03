<script lang="ts">
	import { goto } from '$app/navigation';
	import { Pin, Plus, X } from 'lucide-svelte';
	import DataTable, { type ContentColumn } from '#lib/components/content/data-table.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import OnboardDialog from '#lib/components/vault/onboard-dialog.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import { orderEnvs } from '#lib/secrets-diff.ts';
	import type { EstateRow } from '#lib/api/types.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	let filter = $state('');
	let onboardOpen = $state(false);

	const apps = $derived.by(() => {
		const out: string[] = [];
		for (const r of data.rows) if (!out.includes(r.app)) out.push(r.app);
		return out.sort((a, b) => a.localeCompare(b));
	});
	// the RANKED env column — one order truth for the estate (shared → dev →
	// staging → production, exotics last); matrix, compare rail, and vault
	// cockpit all read it from orderEnvs so they can never disagree
	const cols = $derived.by(() => {
		const envs: string[] = [];
		for (const r of data.rows) if (!envs.includes(r.env)) envs.push(r.env);
		return orderEnvs(envs);
	});
	const shown = $derived.by(() => {
		const q = filter.trim().toLowerCase();
		return q ? apps.filter((app) => app.toLowerCase().includes(q)) : apps;
	});
	const cell = (app: string, env: string): EstateRow | undefined =>
		data.rows.find((r) => r.app === app && r.env === env);
	const maxKeys = (app: string): number =>
		Math.max(0, ...data.rows.filter((r) => r.app === app).map((r) => r.keys));

	const status = (r: EstateRow, appMax: number) => {
		const drift = r.keys < appMax; // this env trails the widest sibling
		const pinDrift = r.pinnedVersion !== null && r.pinnedVersion !== r.version;
		return { drift, pinDrift, flagged: drift || pinDrift };
	};

	// One row per app, one column per env; the version cell opens Values with
	// that path selected (the matrix is the way in, not a read-only report).
	const columns = $derived<ContentColumn[]>([
		{ key: 'app', label: 'App', grow: true },
		...cols.map((env) => ({ key: `env:${env}`, label: env, width: '12rem' }))
	]);

	async function onboarded(app: string, envs: string[]) {
		onboardOpen = false;
		await goto(`/configs/vault?app=${encodeURIComponent(app)}&env=${encodeURIComponent(envs[0])}`);
	}
</script>

<svelte:head>
	<title>Browse · Vault · mellon</title>
</svelte:head>

<section class="flex flex-col gap-4">
	<h1 class="sr-only">Secrets summary</h1>

	<!-- Toolbar (the frame keeps the tabs as the title): the app filter and the
	     onboard verb sit together at the right edge — the filter is NOT a
	     centered island (a grow + ml-auto pair split the free space in half;
	     the frame anchors the pair). -->
	<div data-slot="browse-toolbar" class="flex flex-wrap items-center gap-2">
		<div
			data-slot="app-filter"
			class="relative flex w-full min-w-0 items-center sm:ml-auto sm:w-72 sm:shrink-0"
		>
			<Input
				type="search"
				bind:value={filter}
				placeholder="Filter apps…"
				aria-label="Filter apps"
				class="h-9 w-full pr-9 text-xs"
			/>
			{#if filter}
				<Button
					type="button"
					variant="soft"
					class="absolute right-1 rounded-full p-1"
					onclick={() => (filter = '')}
					aria-label="Clear app filter"
				>
					<X class="size-3.5" />
				</Button>
			{/if}
		</div>
		<Button
			type="button"
			variant="primary"
			size="mobile"
			class="ml-auto gap-1.5 sm:ml-0"
			onclick={() => (onboardOpen = true)}
		>
			<Plus class="size-4" /> App
		</Button>
	</div>

	{#snippet matrixCell(app: string, column: ContentColumn)}
		{#if column.key === 'app'}
			<a
				href="/configs/vault?app={encodeURIComponent(app)}"
				class="font-mono text-xs font-medium text-foreground underline-offset-2 hover:underline"
			>
				{app}
			</a>
		{:else}
			{@const env = column.key.slice(4)}
			{@const r = cell(app, env)}
			{#if r}
				{@const { drift, pinDrift, flagged } = status(r, maxKeys(app))}
				<a
					href="/configs/vault?app={encodeURIComponent(app)}&env={encodeURIComponent(env)}"
					class="flex w-fit flex-col gap-0.5 rounded-md py-1 pr-2 transition-colors hover:bg-accent/40"
					title="v{r.version} · {r.keys} keys ({r.emptyKeys} empty){r.pinnedVersion !== null
						? ` · pinned v${r.pinnedVersion}`
						: ''}"
				>
					<span
						class="flex items-center gap-1.5 font-mono text-xs {flagged
							? 'text-accent-amber'
							: 'text-foreground'}"
					>
						v{r.version}
						<span
							class="size-1.5 rounded-full {flagged ? 'bg-accent-amber' : 'bg-muted-foreground/30'}"
							aria-hidden="true"
						></span>
					</span>
					{#if r.pinnedVersion !== null}
						<span
							class="flex items-center gap-1 font-mono text-[10px] {pinDrift
								? 'text-accent-amber'
								: 'text-muted-foreground'}"
						>
							<Pin class="size-2.5" aria-hidden="true" />pinned v{r.pinnedVersion}
						</span>
					{/if}
					{#if drift}
						<span class="font-mono text-[10px] text-accent-amber">trails</span>
					{/if}
					{#if r.emptyKeys > 0}
						<span class="font-mono text-[10px] text-muted-foreground">
							○ {r.emptyKeys} empty
						</span>
					{/if}
				</a>
			{:else}
				<span class="sr-only">no path</span>
			{/if}
		{/if}
	{/snippet}

	<!-- Desktop: the estate matrix. Below lg the same rows stack as cards. -->
	<div class="hidden lg:block">
		<DataTable
			{columns}
			rows={shown}
			rowKey={(app) => app}
			label="Secret paths by app and environment"
			cell={matrixCell}
		>
			{#snippet empty()}
				<EmptyState
					title={filter ? 'No app matches' : 'No paths in scope'}
					description={filter
						? `Nothing matches “${filter}”. Clear the filter to see every app.`
						: 'The plane lists no secret paths yet. Onboard the first app to start a key set.'}
				>
					{#snippet action()}
						{#if filter}
							<Button type="button" variant="quiet" onclick={() => (filter = '')}>
								Clear filter
							</Button>
						{:else}
							<Button type="button" variant="primary" onclick={() => (onboardOpen = true)}>
								Onboard an app
							</Button>
						{/if}
					{/snippet}
				</EmptyState>
			{/snippet}
		</DataTable>
	</div>

	<ul class="flex flex-col gap-2 lg:hidden">
		{#each shown as app (app)}
			{@const appMax = maxKeys(app)}
			<li class="rounded-lg border border-border bg-card p-3">
				<div class="flex items-center justify-between gap-2">
					<a
						href="/configs/vault?app={encodeURIComponent(app)}"
						class="font-mono text-[13px] font-medium text-foreground underline-offset-2 hover:underline"
					>
						{app}
					</a>
					<span class="font-mono text-[10px] text-muted-foreground">
						{data.rows.filter((r) => r.app === app).length} paths
					</span>
				</div>
				<div class="mt-1.5 flex flex-col">
					{#each cols as env (env)}
						{@const r = cell(app, env)}
						{#if r}
							{@const { drift, pinDrift, flagged } = status(r, appMax)}
							<a
								href="/configs/vault?app={encodeURIComponent(app)}&env={encodeURIComponent(env)}"
								class="flex min-h-11 items-center justify-between gap-3 rounded-md py-1 transition-colors hover:bg-accent/40"
							>
								<span class="font-mono text-xs text-muted-foreground">{env}</span>
								<span class="flex flex-col items-end gap-0.5">
									<span
										class="flex items-center gap-1.5 font-mono text-xs {flagged
											? 'text-accent-amber'
											: 'text-foreground'}"
									>
										v{r.version}
										<span
											class="size-1.5 rounded-full {flagged
												? 'bg-accent-amber'
												: 'bg-muted-foreground/30'}"
											aria-hidden="true"
										></span>
									</span>
									{#if r.pinnedVersion !== null}
										<span
											class="flex items-center gap-1 font-mono text-[10px] {pinDrift
												? 'text-accent-amber'
												: 'text-muted-foreground'}"
										>
											<Pin class="size-2.5" aria-hidden="true" />pinned v{r.pinnedVersion}
										</span>
									{/if}
									{#if drift}
										<span class="font-mono text-[10px] text-accent-amber">trails</span>
									{/if}
									{#if r.emptyKeys > 0}
										<span class="font-mono text-[10px] text-muted-foreground">
											○ {r.emptyKeys} empty
										</span>
									{/if}
								</span>
							</a>
						{:else}
							<div class="flex min-h-9 items-center justify-between gap-3">
								<span class="font-mono text-xs text-muted-foreground">{env}</span>
								<span class="sr-only">no path</span>
							</div>
						{/if}
					{/each}
				</div>
			</li>
		{:else}
			<li class="rounded-lg border border-border bg-card">
				<EmptyState
					title={filter ? 'No app matches' : 'No paths in scope'}
					description={filter
						? `Nothing matches “${filter}”. Clear the filter to see every app.`
						: 'The plane lists no secret paths yet. Onboard the first app to start a key set.'}
				/>
			</li>
		{/each}
	</ul>

	<p class="text-xs leading-relaxed text-muted-foreground/70">
		○n = n keys awaiting values (onboarded shape, unfilled env) · pin vN = write lock (saves to that
		path are refused until unpin; head stays what reads serve; amber when pin ≠ head) · trails =
		this env's key set is smaller than its widest sibling. Every cell opens Values.
	</p>
</section>

{#if onboardOpen}
	<OnboardDialog onclose={() => (onboardOpen = false)} ondone={onboarded} />
{/if}
