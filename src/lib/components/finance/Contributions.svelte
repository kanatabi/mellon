<script lang="ts">
	import { Link2, Plus, SkipForward, Trash2 } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceAccount,
		FinanceContribution,
		FinanceLink,
		FinanceLinkCadence,
		FinanceLinkCreate,
		FinanceLinkMode,
		FinanceLinkPurpose,
		FinanceOverview,
		FinancePeriod,
		FinancePlan,
		FinanceWorkspace
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';

	interface Props {
		workspace: FinanceWorkspace;
		workspaces: FinanceWorkspace[];
		plan?: FinancePlan | null;
		period?: FinancePeriod | null;
	}

	let { workspace, workspaces, plan = null, period = null }: Props = $props();

	const canWrite = $derived(workspace.permissions.contributionWrite);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);
	const today = () => {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: workspace.timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	};
	/** Contribution accounts are assets in the plan/workspace currency; cards
	 *  and loans are liabilities and never sources/targets (TECH_SPEC §5.6). */
	function eligibleAccounts(accounts: FinanceAccount[]) {
		const currency = plan?.currency ?? workspace.defaultCurrency;
		return accounts.filter(
			(account) =>
				account.type !== 'credit_card' && account.type !== 'loan' && account.currency === currency
		);
	}

	let links = $state<FinanceLink[]>([]);
	let contributions = $state<FinanceContribution[]>([]);
	let overview = $state<FinanceOverview | null>(null);
	let sourceAccounts = $state<FinanceAccount[]>([]);
	let targetPlans = $state<FinancePlan[]>([]);
	let targetAccounts = $state<FinanceAccount[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let generation = 0;
	let nextCursor = $state('');
	let loadingMore = $state(false);
	let contributionsError = $state<string | null>(null);
	let targetError = $state<string | null>(null);
	let targetLoading = $state(false);
	let targetGeneration = 0;

	let formOpen = $state(false);
	let purpose = $state<FinanceLinkPurpose>('plan_funding');
	// svelte-ignore state_referenced_locally
	let targetWorkspaceId = $state(workspace.id);
	let targetPlanId = $state<string | null>(null);
	let sourceAccountId = $state<string | null>(null);
	let targetAccountId = $state<string | null>(null);
	let amount = $state(0);
	let cadence = $state<FinanceLinkCadence>('monthly');
	let mode = $state<FinanceLinkMode>('transfer');
	let startsOn = $state(today());
	let endsOn = $state('');
	let anonymous = $state(false);
	let autoConfirm = $state(false);
	let saving = $state(false);
	let formError = $state<string | null>(null);
	let busyId = $state<string | null>(null);
	let unlinkTarget = $state<FinanceLink | null>(null);
	let amountDrafts = $state<Record<string, number>>({});

	/** Links are same-currency in the MVP; pick target options by that
	 *  currency so the form cannot submit a pair lumen will 400. */
	const sourceCurrency = $derived(plan?.currency ?? workspace.defaultCurrency);
	const targetWorkspaceOptions = $derived(
		workspaces.filter((row) => row.defaultCurrency === sourceCurrency)
	);
	const targetPlanOptions = $derived(targetPlans.filter((row) => row.currency === sourceCurrency));
	const targetWorkspaceMissing = $derived(formOpen && targetWorkspaceOptions.length === 0);
	const targetPlanMissing = $derived(
		formOpen &&
			purpose === 'plan_funding' &&
			!!targetWorkspaceId &&
			!targetLoading &&
			!targetError &&
			targetPlanOptions.length === 0
	);
	const targetAccountMissing = $derived(
		formOpen && mode === 'transfer' && !targetLoading && !targetError && targetAccounts.length === 0
	);
	const canCreate = $derived(
		!!plan &&
			!saving &&
			amount > 0 &&
			targetWorkspaceOptions.some((row) => row.id === targetWorkspaceId) &&
			(purpose !== 'plan_funding' || targetPlanOptions.some((row) => row.id === targetPlanId)) &&
			(mode !== 'transfer' || (!!sourceAccountId && !!targetAccountId))
	);

	$effect(() => {
		const id = workspace.id;
		const planId = plan?.id ?? null;
		const periodId = period?.id;
		const gen = ++generation;
		links = [];
		contributions = [];
		nextCursor = '';
		loadingMore = false;
		contributionsError = null;
		overview = null;
		loadError = null;
		loading = true;
		void load(id, planId, periodId, gen);
	});

	$effect(() => {
		const targetID = targetWorkspaceId;
		const currency = sourceCurrency;
		const gen = ++targetGeneration;
		targetError = null;
		if (!formOpen || !targetID) {
			targetPlans = [];
			targetAccounts = [];
			targetLoading = false;
			return;
		}
		targetLoading = true;
		void loadTargetOptions(targetID, currency, gen);
	});

	$effect(() => {
		if (!formOpen) return;
		const options = targetWorkspaceOptions;
		if (!options.some((row) => row.id === targetWorkspaceId))
			targetWorkspaceId = options[0]?.id ?? '';
	});

	$effect(() => {
		if (!formOpen || purpose !== 'plan_funding') return;
		const options = targetPlanOptions;
		if (!options.some((row) => row.id === targetPlanId)) targetPlanId = options[0]?.id ?? null;
	});

	async function load(
		workspaceID: string,
		planID: string | null,
		periodID: string | undefined,
		gen: number
	) {
		try {
			const [accounts, overviewRow] = await Promise.all([
				client.financeAccounts(workspaceID),
				client.financeOverview(workspaceID)
			]);
			const [linkRows, page] = planID
				? await Promise.all([
						client.financeLinks(planID),
						client.financeContributions(workspaceID, {
							planId: planID,
							periodId: periodID,
							limit: 50
						})
					])
				: [[], { contributions: [], nextCursor: '' }];
			if (gen !== generation) return;
			sourceAccounts = eligibleAccounts(accounts);
			overview = overviewRow;
			links = linkRows;
			contributions = page.contributions;
			nextCursor = page.nextCursor;
			contributionsError = null;
			if (!sourceAccountId || !sourceAccounts.some((row) => row.id === sourceAccountId))
				sourceAccountId = sourceAccounts[0]?.id ?? null;
			const drafts: Record<string, number> = {};
			for (const link of linkRows) drafts[link.id] = link.amountMinor;
			amountDrafts = drafts;
			if (targetWorkspaceId === workspaceID) {
				targetAccounts = eligibleAccounts(accounts);
				if (!targetAccounts.some((row) => row.id === targetAccountId))
					targetAccountId = targetAccounts[0]?.id ?? null;
			}
		} catch (e) {
			if (gen !== generation) return;
			loadError = errorText(e);
		} finally {
			if (gen === generation) loading = false;
		}
	}

	async function loadMore() {
		if (!plan || !nextCursor || loadingMore) return;
		const gen = generation;
		loadingMore = true;
		contributionsError = null;
		try {
			const page = await client.financeContributions(workspace.id, {
				planId: plan.id,
				periodId: period?.id,
				cursor: nextCursor,
				limit: 50
			});
			if (gen !== generation) return;
			const seen = new Set(contributions.map((row) => row.id));
			contributions = [...contributions, ...page.contributions.filter((row) => !seen.has(row.id))];
			nextCursor = page.nextCursor;
		} catch (e) {
			if (gen !== generation) return;
			contributionsError = errorText(e);
		} finally {
			if (gen === generation) loadingMore = false;
		}
	}

	async function loadTargetOptions(targetID: string, currency: string, gen: number) {
		targetError = null;
		try {
			const [plans, accounts] = await Promise.all([
				client.financePlans(targetID),
				client.financeAccounts(targetID)
			]);
			if (gen !== targetGeneration) return;
			targetPlans = plans.filter((row) => row.id !== plan?.id && row.currency === currency);
			targetAccounts = eligibleAccounts(accounts).filter(
				(account) => account.currency === currency
			);
			if (!targetPlans.some((row) => row.id === targetPlanId))
				targetPlanId = targetPlans[0]?.id ?? null;
			if (!targetAccounts.some((row) => row.id === targetAccountId))
				targetAccountId = targetAccounts[0]?.id ?? null;
		} catch (e) {
			if (gen !== targetGeneration) return;
			targetError = errorText(e);
			targetPlans = [];
			targetAccounts = [];
			targetPlanId = null;
			targetAccountId = null;
		} finally {
			if (gen === targetGeneration) targetLoading = false;
		}
	}

	function openForm() {
		formOpen = true;
		formError = null;
		targetError = null;
		purpose = 'plan_funding';
		targetWorkspaceId = targetWorkspaceOptions[0]?.id ?? '';
		sourceAccountId = sourceAccounts[0]?.id ?? null;
		targetAccountId = null;
		targetPlanId = null;
		amount = 0;
		cadence = 'monthly';
		mode = 'transfer';
		startsOn = today();
		endsOn = '';
		anonymous = false;
		autoConfirm = false;
	}

	function onPurposeChange(next: FinanceLinkPurpose) {
		purpose = next;
		if (next === 'workspace_contribution') {
			mode = 'transfer';
			targetPlanId = null;
		}
	}

	async function createLink() {
		if (!plan || saving || amount <= 0) return;
		if (!targetWorkspaceOptions.some((row) => row.id === targetWorkspaceId)) {
			formError = `No target workspace uses ${sourceCurrency}.`;
			return;
		}
		if (purpose === 'plan_funding' && !targetPlanOptions.some((row) => row.id === targetPlanId)) {
			formError = `No active ${sourceCurrency} target plan in this workspace.`;
			return;
		}
		if (mode === 'transfer' && (!sourceAccountId || !targetAccountId)) {
			formError = 'Choose a source and a target account.';
			return;
		}
		saving = true;
		formError = null;
		try {
			const input: FinanceLinkCreate = {
				purpose,
				targetWorkspaceId,
				targetPlanId: purpose === 'plan_funding' ? (targetPlanId ?? undefined) : undefined,
				sourceAccountId: mode === 'transfer' ? (sourceAccountId ?? undefined) : undefined,
				targetAccountId: mode === 'transfer' ? (targetAccountId ?? undefined) : undefined,
				amountMinor: amount,
				cadence,
				mode,
				startsOn,
				...(endsOn ? { endsOn } : {}),
				anonymous,
				autoConfirm
			};
			await client.financeLinkCreate(plan.id, input);
			bumpFinanceRevision();
			formOpen = false;
			await load(workspace.id, plan.id, period?.id, ++generation);
			flash({ kind: 'ok', title: 'Commitment created' });
		} catch (e) {
			formError = errorText(e);
		} finally {
			saving = false;
		}
	}

	async function saveAmount(link: FinanceLink) {
		const next = amountDrafts[link.id];
		if (!Number.isFinite(next) || next <= 0 || next === link.amountMinor) return;
		busyId = link.id;
		try {
			await client.financeLinkUpdate(link.id, { amountMinor: next }, link.version);
			bumpFinanceRevision();
			await load(workspace.id, plan?.id ?? null, period?.id, ++generation);
			flash({ kind: 'ok', title: 'Commitment updated' });
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not update the commitment',
				description: errorText(e)
			});
		} finally {
			busyId = null;
		}
	}

	async function setStatus(link: FinanceLink, status: 'active' | 'paused' | 'completed') {
		busyId = link.id;
		try {
			await client.financeLinkUpdate(link.id, { status }, link.version);
			bumpFinanceRevision();
			await load(workspace.id, plan?.id ?? null, period?.id, ++generation);
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not change the commitment',
				description: errorText(e)
			});
		} finally {
			busyId = null;
		}
	}

	async function unlink() {
		if (!unlinkTarget) return;
		try {
			await client.financeLinkUnlink(unlinkTarget.id);
			bumpFinanceRevision();
			unlinkTarget = null;
			await load(workspace.id, plan?.id ?? null, period?.id, ++generation);
			flash({ kind: 'ok', title: 'Commitment unlinked' });
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not unlink the commitment',
				description: errorText(e)
			});
		}
	}

	async function settle(contribution: FinanceContribution, action: 'confirm' | 'skip') {
		busyId = contribution.id;
		try {
			if (action === 'confirm') await client.financeContributionConfirm(contribution.id);
			else await client.financeContributionSkip(contribution.id);
			bumpFinanceRevision();
			await load(workspace.id, plan?.id ?? null, period?.id, ++generation);
			flash({
				kind: 'ok',
				title: action === 'confirm' ? 'Contribution confirmed' : 'Contribution skipped'
			});
		} catch (e) {
			flash({
				kind: 'danger',
				title: action === 'confirm' ? 'Could not confirm the contribution' : 'Could not skip it',
				description: errorText(e)
			});
		} finally {
			busyId = null;
		}
	}

	function progressFor(planID: string | undefined | null) {
		if (!planID) return null;
		return overview?.plans.find((row) => row.planId === planID) ?? null;
	}

	function percent(funded: number, expected: number) {
		if (expected <= 0) return 0;
		return Math.min(100, Math.round((funded / expected) * 100));
	}
</script>

{#snippet newCommitment()}
	{#if plan && canWrite}
		<Button variant="quiet" class="h-9 gap-1.5 px-3" onclick={openForm}
			><Plus size={14} /> New commitment</Button
		>
	{/if}
{/snippet}

{#if loading}
	<SectionCard title={plan ? `Funded for ${plan.name}` : 'Workspace contributions'}>
		<p class="text-xs text-muted-foreground">Loading contributions…</p>
	</SectionCard>
{:else if loadError}
	<SectionCard title={plan ? `Funded for ${plan.name}` : 'Workspace contributions'}>
		<p class="text-xs text-danger" role="alert">{loadError}</p>
	</SectionCard>
{:else if plan}
	{@const progress = progressFor(plan.id)}
	<div class="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
		<div class="flex min-w-0 flex-col gap-4">
			<SectionCard
				title={`Funded for ${plan.name}`}
				description="Recurring links fund the plan and the workspace"
				actions={newCommitment}
			>
				{#if progress && progress.expectedMinor > 0}
					<div class="flex flex-col gap-2">
						<div class="flex flex-wrap items-baseline gap-2">
							<span class="font-mono text-2xl font-medium tracking-tight"
								>{format(progress.fundedMinor)}</span
							>
							<span class="text-xs text-muted-foreground">
								of {format(progress.expectedMinor)} ·
								{percent(progress.fundedMinor, progress.expectedMinor)}%
							</span>
							{#if progress.fundedMinor >= progress.expectedMinor}
								<StatusBadge label="fully funded" tone="positive" />
							{/if}
						</div>
						<div class="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden="true">
							<div
								class="h-full rounded-sm bg-brand"
								style={`width: ${percent(progress.fundedMinor, progress.expectedMinor)}%`}
							></div>
						</div>
						<p class="text-[10px] text-muted-foreground">
							{progress.fundedMinor >= progress.expectedMinor
								? 'The plan is funded for this period.'
								: `${format(progress.expectedMinor - progress.fundedMinor)} to go, expected from the commitments below.`}
						</p>
					</div>
				{:else}
					<p class="text-xs text-muted-foreground">
						No confirmed or expected funding for this period yet.
					</p>
				{/if}
			</SectionCard>

			<SectionCard
				title="Commitments"
				description="Recurring links that fund this plan or another workspace"
				actions={newCommitment}
			>
				{#if links.length === 0}
					<p class="text-xs text-muted-foreground">No commitments fund this plan yet.</p>
				{:else}
					<ul class="divide-y divide-border rounded-lg border border-border">
						{#each links as link (link.id)}
							<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
								<span class="flex min-w-0 items-start gap-2">
									<span
										class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-accent text-muted-foreground"
										aria-hidden="true"
									>
										<Link2 size={12} />
									</span>
									<span class="flex min-w-0 flex-col gap-0.5">
										<span class="flex flex-wrap items-center gap-1.5">
											<span class="truncate text-sm font-medium"
												>{link.targetPlanName ?? link.targetWorkspaceName}</span
											>
											<span class="text-[10px] text-muted-foreground">
												{link.cadence.replace('_', ' ')} · {link.mode}{link.anonymous
													? ' · anonymous'
													: ''}{link.autoConfirm ? ' · auto' : ''}
											</span>
											<StatusBadge
												label={link.status}
												tone={link.status === 'paused'
													? 'attention'
													: link.status === 'active'
														? 'positive'
														: 'neutral'}
											/>
										</span>
										<span class="text-[10px] text-muted-foreground">
											{link.sourceAccountName ?? 'envelope'} → {link.targetAccountName ??
												'funded only'}
										</span>
									</span>
								</span>
								<span class="flex items-center gap-1.5">
									{#if canWrite && link.status !== 'unlinked'}
										<Input
											type="number"
											min="1"
											step="1"
											bind:value={amountDrafts[link.id]}
											aria-label={`Amount for ${link.targetPlanName ?? link.targetWorkspaceName}`}
											class="w-24 font-mono"
										/>
										<Button
											variant="ghost"
											size="xs"
											disabled={busyId === link.id || amountDrafts[link.id] === link.amountMinor}
											onclick={() => void saveAmount(link)}>Save</Button
										>
										{#if link.status === 'active'}
											<Button
												variant="ghost"
												size="xs"
												disabled={busyId === link.id}
												onclick={() => void setStatus(link, 'paused')}>Pause</Button
											>
										{:else if link.status === 'paused'}
											<Button
												variant="ghost"
												size="xs"
												disabled={busyId === link.id}
												onclick={() => void setStatus(link, 'active')}>Resume</Button
											>
										{/if}
										<button
											type="button"
											class="grid size-7 place-items-center rounded-md text-muted-foreground hover:text-danger focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
											aria-label="Unlink commitment"
											onclick={() => (unlinkTarget = link)}
										>
											<Trash2 size={12} />
										</button>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
					<p class="mt-2 text-[10px] text-muted-foreground">
						Unlinking cancels future planned contributions. Confirmed history stays.
					</p>
				{/if}
			</SectionCard>
		</div>

		<div class="flex min-w-0 flex-col gap-4">
			<SectionCard title="Workspace contributions" description={overview?.month ?? undefined}>
				{#if overview}
					<div class="flex flex-col gap-2">
						<div class="flex flex-wrap items-baseline gap-2">
							<span class="font-mono text-2xl font-medium tracking-tight"
								>{format(overview.actualMinor)}</span
							>
							<span class="text-xs text-muted-foreground">
								of {format(overview.expectedMinor)} ·
								{percent(overview.actualMinor, overview.expectedMinor)}%
							</span>
						</div>
						<div class="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden="true">
							<div
								class="h-full rounded-sm bg-brand"
								style={`width: ${percent(overview.actualMinor, overview.expectedMinor)}%`}
							></div>
						</div>
						<p class="text-[10px] text-muted-foreground">
							Actual against expected across the workspace links · {overview.activeLinks}
							active
						</p>
					</div>
				{:else}
					<p class="text-xs text-muted-foreground">Workspace totals are unavailable.</p>
				{/if}
			</SectionCard>

			<SectionCard
				title="This period"
				description={period ? `${period.startsOn} → ${period.endsOn}` : undefined}
			>
				{#if contributions.length === 0}
					<p class="text-xs text-muted-foreground">No contributions are planned for this period.</p>
				{:else}
					<ul class="divide-y divide-border">
						{#each contributions as contribution (contribution.id)}
							<li class="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0">
								<span class="flex min-w-0 flex-col gap-0.5">
									<span class="flex flex-wrap items-center gap-1.5">
										<span class="truncate text-sm font-medium">
											{contribution.sourcePlanName} → {contribution.targetPlanName ??
												contribution.targetWorkspaceName}
										</span>
										<StatusBadge
											label={contribution.status}
											tone={contribution.status === 'confirmed'
												? 'positive'
												: contribution.status === 'skipped'
													? 'neutral'
													: 'attention'}
										/>
									</span>
									<span class="text-[10px] text-muted-foreground">
										{contribution.dueOn} · {contribution.cadence.replace('_', ' ')} ·
										{contribution.mode}{contribution.anonymous ? ' · anonymous' : ''}
									</span>
								</span>
								<span class="flex items-center gap-1.5">
									<span class="font-mono text-xs">{format(contribution.amountMinor)}</span>
									{#if canWrite && contribution.status === 'planned'}
										<Button
											variant="outline"
											size="xs"
											disabled={busyId === contribution.id}
											onclick={() => void settle(contribution, 'confirm')}>Confirm</Button
										>
										<Button
											variant="ghost"
											size="xs"
											disabled={busyId === contribution.id}
											onclick={() => void settle(contribution, 'skip')}
											><SkipForward size={12} /> Skip</Button
										>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
					{#if nextCursor}
						<div class="flex justify-center pt-2">
							<Button
								variant="ghost"
								size="xs"
								disabled={loadingMore}
								onclick={() => void loadMore()}
							>
								{loadingMore ? 'Loading…' : 'Load more'}
							</Button>
						</div>
					{/if}
					{#if contributionsError}
						<p class="text-xs text-danger" role="alert">{contributionsError}</p>
					{/if}
				{/if}
			</SectionCard>
		</div>
	</div>
{:else}
	<SectionCard title="Workspace contributions" description="Cross-workspace links">
		{#if overview}
			<div class="flex flex-col gap-2">
				<div class="flex flex-wrap items-baseline gap-2">
					<span class="font-mono text-2xl font-medium tracking-tight"
						>{format(overview.actualMinor)}</span
					>
					<span class="text-xs text-muted-foreground">
						of {format(overview.expectedMinor)} ·
						{percent(overview.actualMinor, overview.expectedMinor)}%
					</span>
				</div>
				<div class="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden="true">
					<div
						class="h-full rounded-sm bg-brand"
						style={`width: ${percent(overview.actualMinor, overview.expectedMinor)}%`}
					></div>
				</div>
				<p class="text-[10px] text-muted-foreground">
					Workspace contributions · {overview.month} · {overview.activeLinks} active link(s)
				</p>
			</div>
		{:else}
			<p class="text-xs text-muted-foreground">Workspace totals are unavailable.</p>
		{/if}
	</SectionCard>
{/if}

{#if formOpen && plan}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
		<form
			class="flex w-full max-w-lg flex-col gap-2 rounded-lg border border-border bg-card p-4 shadow-lg"
			onsubmit={(e) => {
				e.preventDefault();
				void createLink();
			}}
		>
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold">New commitment</h3>
				<button
					type="button"
					class="text-xs text-muted-foreground"
					onclick={() => (formOpen = false)}>close</button
				>
			</div>
			<div class="flex flex-wrap gap-1">
				{#each [{ id: 'plan_funding', label: 'Plan funding' }, { id: 'workspace_contribution', label: 'Workspace contribution' }] as option (option.id)}
					<button
						type="button"
						class="rounded-md border px-2 py-1 text-[11px] {purpose === option.id
							? 'border-brand bg-accent'
							: 'border-border'}"
						onclick={() => onPurposeChange(option.id as FinanceLinkPurpose)}
					>
						{option.label}
					</button>
				{/each}
			</div>
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Target workspace
				<select
					class="rounded-md border border-border bg-background px-2 py-1 text-xs"
					bind:value={targetWorkspaceId}
					disabled={targetWorkspaceOptions.length === 0}
				>
					{#each targetWorkspaceOptions as target (target.id)}
						<option value={target.id}>{target.name}</option>
					{/each}
				</select>
			</label>
			{#if purpose === 'plan_funding'}
				<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
					>Target plan
					<select
						class="rounded-md border border-border bg-background px-2 py-1 text-xs"
						bind:value={targetPlanId}
						disabled={targetPlanOptions.length === 0}
					>
						{#each targetPlanOptions as target (target.id)}
							<option value={target.id}>{target.name}</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if targetWorkspaceMissing}
				<p class="text-xs text-danger" role="alert">
					No target workspace uses {sourceCurrency}.
				</p>
			{:else if targetPlanMissing}
				<p class="text-xs text-danger" role="alert">
					No active {sourceCurrency} target plan in this workspace.
				</p>
			{:else if targetAccountMissing}
				<p class="text-xs text-danger" role="alert">
					No eligible {sourceCurrency} target account in this workspace.
				</p>
			{/if}
			{#if targetLoading}
				<p class="text-xs text-muted-foreground">Loading target options…</p>
			{:else if targetError}
				<p class="text-xs text-danger" role="alert">{targetError}</p>
			{/if}
			<div class="flex flex-wrap gap-1">
				{#each ['envelope', 'transfer'] as option (option)}
					<button
						type="button"
						disabled={purpose === 'workspace_contribution' && option === 'envelope'}
						class="rounded-md border px-2 py-1 text-[11px] {mode === option
							? 'border-brand bg-accent'
							: 'border-border'} disabled:opacity-40"
						onclick={() => (mode = option as FinanceLinkMode)}
					>
						{option}
					</button>
				{/each}
			</div>
			{#if mode === 'transfer'}
				<div class="grid gap-2 sm:grid-cols-2">
					<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
						>From account
						<select
							class="rounded-md border border-border bg-background px-2 py-1 text-xs"
							bind:value={sourceAccountId}
						>
							{#each sourceAccounts as account (account.id)}
								<option value={account.id}>{account.name}</option>
							{/each}
						</select>
					</label>
					<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
						>To account
						<select
							class="rounded-md border border-border bg-background px-2 py-1 text-xs"
							bind:value={targetAccountId}
						>
							{#each targetAccounts as account (account.id)}
								<option value={account.id}>{account.name}</option>
							{/each}
						</select>
					</label>
				</div>
			{/if}
			<div class="grid gap-2 sm:grid-cols-3">
				<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
					>Amount<Input
						type="number"
						min="1"
						step="1"
						bind:value={amount}
						class="font-mono"
					/></label
				>
				<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
					>Starts on<Input type="date" bind:value={startsOn} /></label
				>
				<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
					>Ends on (optional)<Input type="date" bind:value={endsOn} /></label
				>
			</div>
			<div class="flex flex-wrap gap-1">
				{#each ['one_off', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'] as option (option)}
					<button
						type="button"
						class="rounded-md border px-2 py-1 text-[10px] {cadence === option
							? 'border-brand bg-accent'
							: 'border-border'}"
						onclick={() => (cadence = option as FinanceLinkCadence)}
					>
						{option}
					</button>
				{/each}
			</div>
			<div class="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
				<label class="flex items-center gap-1"
					><input type="checkbox" bind:checked={anonymous} /> anonymous</label
				>
				<label class="flex items-center gap-1"
					><input type="checkbox" bind:checked={autoConfirm} /> auto-confirm</label
				>
			</div>
			{#if formError}
				<p class="text-xs text-danger">{formError}</p>
			{/if}
			<div class="flex justify-end gap-2">
				<Button type="button" variant="ghost" size="xs" onclick={() => (formOpen = false)}
					>Cancel</Button
				>
				<Button type="submit" variant="primary" size="xs" disabled={!canCreate}>
					Create commitment
				</Button>
			</div>
		</form>
	</div>
{/if}

{#if unlinkTarget}
	<Confirm
		heading="Unlink this commitment?"
		description="Future planned contributions are cancelled; confirmed history stays."
		confirmLabel="Unlink"
		onConfirm={() => void unlink()}
		onClose={() => (unlinkTarget = null)}
	/>
{/if}
