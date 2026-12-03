<script lang="ts">
	import {
		BarChart3,
		Landmark,
		ReceiptText,
		Scale,
		Target,
		TrendingDown,
		TrendingUp,
		Wallet
	} from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinancePeriod,
		FinancePlan,
		FinancePlanAnalysis,
		FinancePlanProgress,
		FinanceWorkspace,
		FinanceWorkspaceAnalysis
	} from '#lib/api/types.ts';
	import { financeRevision } from '#lib/finance/revision.svelte.ts';
	import SectionHint from '#lib/components/SectionHint.svelte';
	import ProgressBar from './visuals/ProgressBar.svelte';
	import ProgressRing from './visuals/ProgressRing.svelte';

	interface Props {
		workspace: FinanceWorkspace;
		plan?: FinancePlan | null;
		period?: FinancePeriod | null;
	}

	let { workspace, plan = null, period = null }: Props = $props();

	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);
	const pct = (part: number, whole: number) => {
		if (whole <= 0) return part > 0 ? 100 : 0;
		return Math.round((part / whole) * 100);
	};
	const tone = (used: number, whole: number): 'brand' | 'amber' | 'danger' => {
		if (whole <= 0) return used > 0 ? 'danger' : 'brand';
		const ratio = used / whole;
		if (ratio > 1) return 'danger';
		if (ratio >= 0.8) return 'amber';
		return 'brand';
	};

	let planAnalysis = $state<FinancePlanAnalysis | null>(null);
	let workspaceAnalysis = $state<FinanceWorkspaceAnalysis | null>(null);
	let planProgress = $state<FinancePlanProgress | null>(null);
	let progressError = $state<string | null>(null);
	let planError = $state<string | null>(null);
	let workspaceError = $state<string | null>(null);
	let loading = $state(true);
	let generation = 0;
	let dataKey = '';
	let progressGen = 0;
	let progressBase = '';
	let progressRequest = '';
	let progressLoaded = $state(false);

	// Analysis has its own read scope (broad finance:read OR
	// finance:analysis.read). The page mounts this block regardless; an
	// unauthorized viewer gets nothing — and crucially, no request.
	const canRead = $derived(workspace.permissions.analysisRead);

	$effect(() => {
		// Reading the epoch is the subscription: every successful finance
		// mutation bumps it and refetches these charts in place.
		financeRevision();
		const allowed = workspace.permissions.analysisRead;
		const workspaceID = workspace.id;
		const planID = plan?.id ?? null;
		const periodID = period?.id;
		const key = `${workspaceID}:${planID ?? 'workspace'}:${periodID ?? 'none'}:${allowed}`;
		const same = key === dataKey;
		dataKey = key;
		const gen = ++generation;
		if (!same) {
			planAnalysis = null;
			workspaceAnalysis = null;
			planError = null;
			workspaceError = null;
		}
		loading = true;
		if (!allowed) {
			loading = false;
			return;
		}
		void loadAnalyses(workspaceID, planID, periodID, gen);
	});

	async function loadAnalyses(
		workspaceID: string,
		planID: string | null,
		periodID: string | undefined,
		gen: number
	) {
		// Apply each analysis as it lands: a slow plan read must not hide a
		// workspace rollup that already succeeded (and vice versa).
		let pending = 2;
		const finish = () => {
			pending -= 1;
			if (pending === 0 && gen === generation) loading = false;
		};
		if (planID) {
			void client
				.financePlanAnalysis(planID, periodID)
				.then((value) => {
					if (gen !== generation) return;
					planAnalysis = value;
					planError = null;
				})
				.catch((reason) => {
					if (gen !== generation) return;
					planError = errorText(reason);
				})
				.finally(finish);
		} else {
			planAnalysis = null;
			planError = null;
			finish();
		}
		void client
			.financeWorkspaceAnalysis(workspaceID)
			.then((value) => {
				if (gen !== generation) return;
				workspaceAnalysis = value;
				workspaceError = null;
			})
			.catch((reason) => {
				if (gen !== generation) return;
				workspaceError = errorText(reason);
			})
			.finally(finish);
	}

	// Target progress is its own fetch: adding/clearing a target must start a
	// request even though the plan/period key did not change, and its latency
	// must not hold the analysis cards hostage.
	$effect(() => {
		const revision = financeRevision();
		const allowed = workspace.permissions.analysisRead;
		const planID = plan?.id ?? null;
		const target = plan?.targetMinor ?? null;
		const base = `${workspace.id}:${planID ?? ''}:${target ?? ''}:${allowed}`;
		if (!allowed || !planID || target === null || target <= 0) {
			progressBase = '';
			progressRequest = '';
			++progressGen;
			planProgress = null;
			progressError = null;
			progressLoaded = false;
			return;
		}
		const request = `${base}:${revision}`;
		if (request === progressRequest) return;
		const structureChanged = base !== progressBase;
		progressBase = base;
		progressRequest = request;
		if (structureChanged) planProgress = null;
		progressLoaded = false;
		progressError = null;
		const gen = ++progressGen;
		void client
			.financeOverview(workspace.id)
			.then((overview) => {
				if (gen !== progressGen) return;
				planProgress = overview.plans.find((row) => row.planId === planID) ?? null;
				progressError = null;
				progressLoaded = true;
			})
			.catch((reason) => {
				if (gen !== progressGen) return;
				planProgress = null;
				progressError = errorText(reason);
				progressLoaded = true;
			});
	});

	const budgetPct = $derived(
		planAnalysis ? pct(planAnalysis.accrual.spentMinor, planAnalysis.accrual.expenseBudgetMinor) : 0
	);
	const budgetTone = $derived(
		planAnalysis
			? tone(planAnalysis.accrual.spentMinor, planAnalysis.accrual.expenseBudgetMinor)
			: 'brand'
	);
	const budgetRemaining = $derived(
		planAnalysis ? planAnalysis.accrual.expenseBudgetMinor - planAnalysis.accrual.spentMinor : 0
	);
	const fundingTarget = $derived(plan?.targetMinor ?? 0);
	const hasTarget = $derived(fundingTarget > 0);
	const fundedMinor = $derived(
		hasTarget ? (planProgress?.fundedMinor ?? 0) : (planAnalysis?.savings.fundedMinor ?? 0)
	);
	const expectedMinor = $derived(
		hasTarget ? fundingTarget : (planAnalysis?.savings.expectedMinor ?? 0)
	);
	const fundingPct = $derived(
		hasTarget
			? expectedMinor > 0
				? Math.max(0, Math.round((fundedMinor / expectedMinor) * 100))
				: 0
			: (planAnalysis?.savings.progressPercent ?? 0)
	);
	const fundingTone = $derived(fundingPct >= 100 ? 'teal' : fundingPct >= 50 ? 'brand' : 'amber');
	const fundingCopy = $derived.by(() => {
		if (!hasTarget) return 'Savings funded';
		if (progressLoaded && !progressError && !planProgress) return 'No confirmed contributions';
		if (fundingPct >= 100) return 'Target reached';
		if (fundingPct >= 75) return 'Final stretch';
		if (fundingPct >= 50) return 'Halfway there';
		if (fundingPct >= 25) return 'Momentum building';
		return 'First milestone ahead';
	});
	const fundingPending = $derived(hasTarget && !progressLoaded && !progressError);
	const fundingUnavailable = $derived(hasTarget && progressLoaded && progressError !== null);
	const targetDays = $derived.by(() => {
		if (!plan?.targetDate) return null;
		const target = new Date(`${plan.targetDate}T00:00:00`);
		if (Number.isNaN(target.getTime())) return null;
		return Math.ceil((target.getTime() - Date.now()) / 86_400_000);
	});
	const debtMinor = $derived(planAnalysis?.cash.debtDueMinor ?? 0);
	const cashMinor = $derived(planAnalysis?.cash.cashAvailableMinor ?? 0);
	const debtShare = $derived(
		cashMinor + debtMinor > 0 ? Math.round((debtMinor / (cashMinor + debtMinor)) * 100) : 0
	);
	const workspaceBudget = $derived(
		(workspaceAnalysis?.plans ?? []).reduce((sum, row) => sum + row.expenseBudgetMinor, 0)
	);
	const workspaceSpent = $derived(
		(workspaceAnalysis?.plans ?? []).reduce((sum, row) => sum + row.spentMinor, 0)
	);
	const workspacePct = $derived(pct(workspaceSpent, workspaceBudget));
	const workspaceTone = $derived(tone(workspaceSpent, workspaceBudget));
	let mode = $state<'plan' | 'workspace'>('workspace');
	let modePicked = $state(false);

	// Overview mounts this block without a plan; opening it on an empty Plan
	// tab would lie about the data. Start on whatever the props can show and
	// follow a plan that arrives after mount until the reader picks a scope.
	$effect(() => {
		if (!modePicked && plan) mode = 'plan';
	});
</script>

{#if canRead}
	<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-1.5">
				<BarChart3 size={14} class="text-muted-foreground" />
				<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Analysis</h3>
			</div>
			<div class="flex items-center gap-2">
				<div
					role="tablist"
					aria-label="Analysis scope"
					class="inline-flex items-center gap-1 rounded-lg bg-muted p-0.5"
				>
					<button
						type="button"
						role="tab"
						aria-selected={mode === 'plan'}
						class="h-7 rounded-md px-2.5 text-[11px] font-medium {mode === 'plan'
							? 'bg-card text-foreground shadow-sm'
							: 'text-muted-foreground hover:text-foreground'}"
						onclick={() => {
							modePicked = true;
							mode = 'plan';
						}}>Plan</button
					>
					<button
						type="button"
						role="tab"
						aria-selected={mode === 'workspace'}
						class="h-7 rounded-md px-2.5 text-[11px] font-medium {mode === 'workspace'
							? 'bg-card text-foreground shadow-sm'
							: 'text-muted-foreground hover:text-foreground'}"
						onclick={() => {
							modePicked = true;
							mode = 'workspace';
						}}>Workspace</button
					>
				</div>
				{#if loading}<span class="text-[10px] text-muted-foreground">Refreshing…</span>{/if}
			</div>
		</div>

		<div class="flex flex-col gap-4" class:hidden={mode !== 'plan'}>
			{#if planAnalysis}
				<p
					class="rounded-lg border border-border bg-background/60 px-3 py-2 text-[12px] leading-relaxed"
				>
					You spent <strong class="font-mono font-medium"
						>{format(planAnalysis.accrual.spentMinor)}</strong
					>
					of your <span class="font-mono">{format(planAnalysis.accrual.expenseBudgetMinor)}</span>
					budget and have <span class="font-mono">{format(Math.abs(budgetRemaining))}</span>
					{budgetRemaining < 0 ? 'over' : 'left'}. Your cash is
					<span class="font-mono">{format(Math.abs(cashMinor))}</span>
					{cashMinor < 0 ? 'below' : 'above'} zero, and your savings goal has
					<span class="font-mono">{format(fundedMinor)}</span> of
					<span class="font-mono">{format(expectedMinor)}</span>.
				</p>
			{/if}
			{#if planError}
				<p class="text-xs text-danger">Plan analysis unavailable · {planError}</p>
			{/if}

			{#if planAnalysis}
				<div class="grid gap-3 xl:grid-cols-3">
					<section class="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-4">
						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
								<Scale size={12} /> Accrual · {planAnalysis.period.startsOn} → {planAnalysis.period
									.endsOn}
								<SectionHint
									text="Planned income, allocated budget, spending, savings and debt commitments for this period."
									label="About the accrual card"
									side="top"
								/>
							</div>
							<span class="rounded-sm bg-accent px-1.5 py-0.5 text-[10px]">
								{budgetPct}% used
							</span>
						</div>
						<div class="flex items-center gap-4">
							<ProgressRing
								value={budgetPct}
								label={`Budget used: ${budgetPct}%`}
								tone={budgetTone}
								size={92}
								stroke={4.5}
								caption="used"
							>
								<span class="font-mono text-lg leading-none font-semibold">{budgetPct}%</span>
							</ProgressRing>
							<dl class="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
								<dt class="text-muted-foreground">Expense budget</dt>
								<dd class="text-right font-mono">
									{format(planAnalysis.accrual.expenseBudgetMinor)}
								</dd>
								<dt class="text-muted-foreground">Spent</dt>
								<dd class="text-right font-mono">{format(planAnalysis.accrual.spentMinor)}</dd>
								<dt class="text-muted-foreground">Remaining</dt>
								<dd class="text-right font-mono" class:text-danger={budgetRemaining < 0}>
									{format(Math.abs(budgetRemaining))}{budgetRemaining < 0 ? ' over' : ''}
								</dd>
							</dl>
						</div>
						<ProgressBar
							value={budgetPct}
							label={`Budget spent: ${budgetPct}%`}
							tone={budgetTone}
							height={5}
						/>
						<div
							class="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground"
						>
							<span>Day {planAnalysis.pace.dayOfPeriod}/{planAnalysis.pace.daysInPeriod}</span>
							<span
								class="inline-flex items-center gap-1"
								class:text-danger={planAnalysis.pace.varianceMinor > 0}
							>
								{#if planAnalysis.pace.varianceMinor > 0}
									<TrendingUp size={11} /> ahead by {format(planAnalysis.pace.varianceMinor)}
								{:else}
									<TrendingDown size={11} /> under by {format(
										Math.abs(planAnalysis.pace.varianceMinor)
									)}
								{/if}
							</span>
						</div>
						<dl
							class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-2 text-[10px] text-muted-foreground"
						>
							<dt>Planned income</dt>
							<dd class="text-right font-mono">
								{format(planAnalysis.accrual.plannedIncomeMinor)}
							</dd>
							<dt>Allocated</dt>
							<dd class="text-right font-mono">{format(planAnalysis.accrual.allocatedMinor)}</dd>
							<dt>Unallocated</dt>
							<dd class="text-right font-mono">{format(planAnalysis.accrual.unallocatedMinor)}</dd>
							<dt>Planned savings</dt>
							<dd class="text-right font-mono">
								{format(planAnalysis.accrual.plannedSavingsMinor)}
							</dd>
							<dt>Debt commitments</dt>
							<dd class="text-right font-mono">
								{format(planAnalysis.accrual.debtCommitmentsMinor)}
							</dd>
						</dl>
					</section>

					<section class="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-4">
						<div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
							<Wallet size={12} /> Cash & debt · {workspace.name}
							<SectionHint
								text="Cash available, card/loan due dates and the balance left after debt."
								label="About the cash and debt card"
								side="top"
							/>
						</div>
						<div class="grid grid-cols-2 gap-3">
							<div class="rounded-md border border-border bg-card px-3 py-2">
								<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
									Cash available
								</p>
								<p class="mt-1 font-mono text-sm">{format(cashMinor)}</p>
							</div>
							<div class="rounded-md border border-border bg-card px-3 py-2">
								<p class="text-[10px] tracking-wide text-muted-foreground uppercase">Debt due</p>
								<p class="mt-1 font-mono text-sm" class:text-danger={debtMinor > 0}>
									{format(debtMinor)}
								</p>
							</div>
						</div>
						<ProgressBar
							value={debtShare}
							label={`Debt share of cash plus debt: ${debtShare}%`}
							tone={debtMinor > cashMinor ? 'danger' : 'teal'}
							height={5}
						/>
						<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
							<dt class="text-muted-foreground">Card due</dt>
							<dd class="text-right font-mono">{format(planAnalysis.cash.cardDueMinor)}</dd>
							<dt class="text-muted-foreground">Loan due</dt>
							<dd class="text-right font-mono">{format(planAnalysis.cash.loanDueMinor)}</dd>
							<dt class="font-medium">Cash after debt</dt>
							<dd class="text-right font-mono font-medium">
								{format(planAnalysis.cash.cashAfterDebtMinor)}
							</dd>
						</dl>
						<p class="text-[10px] text-muted-foreground">
							Earned {format(planAnalysis.income.earnedMinor)} · contributions
							{format(planAnalysis.income.memberContributionsMinor)}
						</p>
					</section>

					<section class="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-4">
						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
								<Target size={12} />
								{hasTarget ? 'Funding target' : 'Savings'}
								<SectionHint
									text={hasTarget
										? "Confirmed contributions across periods against this plan's funding target."
										: 'Savings funded vs expected for this period.'}
									label="About funding"
									side="top"
								/>
							</div>
							{#if hasTarget && plan?.targetDate}
								<span class="text-[10px] text-muted-foreground">
									{plan.targetDate}{#if targetDays !== null}
										· {targetDays >= 0
											? `${targetDays} days left`
											: `${Math.abs(targetDays)} days past`}{/if}
								</span>
							{/if}
						</div>
						{#if fundingPending}
							<p class="text-xs text-muted-foreground">Loading funding progress…</p>
						{:else if fundingUnavailable}
							<p class="text-xs text-danger">Funding progress unavailable · {progressError}</p>
						{:else}
							<div class="flex items-center gap-4">
								<ProgressRing
									value={fundingPct}
									label={`${fundingCopy}: ${fundingPct}%`}
									tone={fundingTone}
									size={92}
									stroke={4.5}
									caption={hasTarget ? 'funded' : 'of expected'}
								>
									<span class="font-mono text-lg leading-none font-semibold">{fundingPct}%</span>
								</ProgressRing>
								<div class="min-w-0 flex-1">
									<p class="text-sm font-medium">{fundingCopy}</p>
									<p class="mt-1 font-mono text-xs">
										{format(fundedMinor)} / {format(expectedMinor)}
									</p>
									{#if hasTarget}
										<p class="mt-1 text-[10px] text-muted-foreground">
											Confirmed contributions · all periods
										</p>
									{:else}
										<p class="mt-1 text-[10px] text-muted-foreground">
											Savings funded · {planAnalysis.savings.progressPercent}% funded
										</p>
									{/if}
								</div>
							</div>
							{#if hasTarget}
								<div class="flex items-center gap-1.5" aria-hidden="true">
									{#each [25, 50, 75, 100] as milestone (milestone)}
										<span
											class="h-1 flex-1 rounded-sm {fundingPct >= milestone
												? 'bg-accent-teal'
												: 'bg-border'}"
										></span>
									{/each}
								</div>
							{/if}
						{/if}
					</section>
				</div>

				<section class="flex flex-col gap-2">
					<div
						class="flex items-center justify-between text-[10px] tracking-wide text-muted-foreground uppercase"
					>
						<span>Category budget vs actual</span>
						<span>{planAnalysis.categories.length} categories</span>
					</div>
					{#if planAnalysis.categories.length === 0}
						<p class="text-xs text-muted-foreground">No budget lines or expenses in this period.</p>
					{:else}
						<ul class="divide-y divide-border rounded-lg border border-border">
							{#each planAnalysis.categories as row (row.categoryId)}
								{@const used = pct(row.spentMinor, row.budgetMinor)}
								{@const over = row.spentMinor - row.budgetMinor}
								<li class="flex flex-col gap-1.5 px-3 py-2.5">
									<div class="flex items-center justify-between gap-2 text-xs">
										<span class="truncate">
											{row.name}{#if row.unbudgeted}<span class="text-[10px] text-muted-foreground">
													· unbudgeted</span
												>{/if}
										</span>
										<span class="shrink-0 font-mono">
											{format(row.spentMinor)} / {format(row.budgetMinor)}
										</span>
									</div>
									<ProgressBar
										value={used}
										label={`${row.name} spend: ${row.unbudgeted ? 'no budget' : `${used}%`}`}
										tone={tone(row.spentMinor, row.budgetMinor)}
									/>
									<div class="flex justify-between text-[10px] text-muted-foreground">
										<span>{row.unbudgeted ? 'no budget' : `${used}% used`}</span>
										<span class:text-danger={over > 0}>
											{over > 0 ? `${format(over)} over` : `${format(Math.abs(over))} left`}
										</span>
									</div>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				{#if planAnalysis.loans.length > 0}
					<section class="flex flex-col gap-1.5 border-t border-border pt-3">
						<div
							class="flex items-center gap-1.5 text-[10px] tracking-wide text-muted-foreground uppercase"
						>
							<Landmark size={12} /> Loan schedule (derived)
						</div>
						{#each planAnalysis.loans as loan (loan.accountId)}
							<div class="rounded-md border border-border p-2">
								<div class="flex flex-wrap items-center justify-between gap-1 text-xs">
									<span>{loan.name}</span>
									<span class="text-muted-foreground">
										owed {format(loan.outstandingMinor)} · payment {format(loan.paymentMinor)}
										{loan.monthsRemaining !== null ? ` · ${loan.monthsRemaining} months` : ''}
										{loan.truncated ? ' · schedule capped at 600 rows' : ''}
									</span>
								</div>
								{#if loan.schedule.length > 0}
									<div class="mt-1 max-h-40 overflow-auto">
										<table class="w-full text-[10px]">
											<thead class="text-muted-foreground">
												<tr>
													<th class="text-left font-normal">#</th>
													<th class="text-right font-normal">Opening</th>
													<th class="text-right font-normal">Principal</th>
													<th class="text-right font-normal">Interest</th>
													<th class="text-right font-normal">Closing</th>
												</tr>
											</thead>
											<tbody>
												{#each loan.schedule as row (row.number)}
													<tr>
														<td>{row.number}</td>
														<td class="text-right font-mono">{format(row.openingMinor)}</td>
														<td class="text-right font-mono">{format(row.principalMinor)}</td>
														<td class="text-right font-mono">{format(row.interestMinor)}</td>
														<td class="text-right font-mono">{format(row.closingMinor)}</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								{/if}
							</div>
						{/each}
					</section>
				{/if}

				{#if planAnalysis.previous}
					<div
						class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5 text-[11px]"
					>
						<span class="text-muted-foreground">
							Previous period · {planAnalysis.previous.startsOn} → {planAnalysis.previous.endsOn}
						</span>
						<span class="font-mono">
							spent {format(planAnalysis.previous.spentMinor)} / {format(
								planAnalysis.previous.expenseBudgetMinor
							)}
						</span>
					</div>
				{/if}
			{/if}
		</div>

		<div class="flex flex-col gap-4" class:hidden={mode !== 'workspace'}>
			{#if workspaceError}
				<p class="text-xs text-danger">Workspace analysis unavailable · {workspaceError}</p>
			{/if}

			{#if workspaceAnalysis}
				<section class="flex flex-col gap-3 border-t border-border pt-3">
					<div
						class="flex items-center justify-between text-[10px] tracking-wide text-muted-foreground uppercase"
					>
						<span>Workspace · {workspaceAnalysis.month}</span>
						<span>{workspaceAnalysis.plans.length} plans</span>
					</div>
					<div class="grid gap-3 md:grid-cols-3">
						<div class="rounded-lg border border-border bg-background/40 p-3">
							<div class="flex items-center gap-1.5">
								<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
									Workspace budget
								</p>
								<SectionHint
									text="Total spent against the combined budgets of all active plans this month."
									label="About workspace budget"
									side="top"
								/>
							</div>
							<div class="mt-2 flex items-center gap-3">
								<ProgressRing
									value={workspacePct}
									label={`Workspace budget used: ${workspacePct}%`}
									tone={workspaceTone}
									size={64}
									stroke={4}
								>
									<span class="font-mono text-xs leading-none font-semibold">{workspacePct}%</span>
								</ProgressRing>
								<div class="min-w-0 text-xs">
									<p class="font-mono">{format(workspaceSpent)}</p>
									<p class="text-[10px] text-muted-foreground">of {format(workspaceBudget)}</p>
								</div>
							</div>
						</div>
						<div class="rounded-lg border border-border bg-background/40 p-3">
							<div class="flex items-center gap-1.5">
								<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
									Cash after debt
								</p>
								<SectionHint
									text="Workspace cash left after card and loan obligations."
									label="About workspace cash"
									side="top"
								/>
							</div>
							<p class="mt-2 font-mono text-sm">
								{format(workspaceAnalysis.cash.cashAfterDebtMinor)}
							</p>
							<p class="text-[10px] text-muted-foreground">
								debt due {format(workspaceAnalysis.cash.debtDueMinor)}
							</p>
						</div>
						<div class="rounded-lg border border-border bg-background/40 p-3">
							<div class="flex items-center gap-1.5">
								<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
									Workspace savings funded
								</p>
								<SectionHint
									text="Confirmed savings contributions across the workspace this month."
									label="About workspace savings"
									side="top"
								/>
							</div>
							<div class="mt-2 flex items-center gap-3">
								<ProgressRing
									value={workspaceAnalysis.savings.progressPercent}
									label={`Workspace savings funded: ${workspaceAnalysis.savings.progressPercent}%`}
									tone="teal"
									size={64}
									stroke={4}
								>
									<span class="font-mono text-xs leading-none font-semibold"
										>{workspaceAnalysis.savings.progressPercent}%</span
									>
								</ProgressRing>
								<div class="min-w-0 text-xs">
									<p class="font-mono">
										{format(workspaceAnalysis.savings.fundedMinor)} / {format(
											workspaceAnalysis.savings.expectedMinor
										)}
									</p>
									<p class="text-[10px] text-muted-foreground">
										{workspaceAnalysis.savings.progressPercent}% funded
									</p>
								</div>
							</div>
						</div>
					</div>
					<div class="grid gap-2 text-xs sm:grid-cols-2">
						<div
							class="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5"
						>
							<span class="text-muted-foreground">Contributions</span>
							<span class="font-mono">
								{format(workspaceAnalysis.workspaceActualMinor)} / {format(
									workspaceAnalysis.workspaceExpectedMinor
								)}
							</span>
						</div>
						<div
							class="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5"
						>
							<span class="text-muted-foreground">Earned income</span>
							<span class="font-mono">{format(workspaceAnalysis.income.earnedMinor)}</span>
						</div>
					</div>
					{#if workspaceAnalysis.plans.length > 0}
						<ul class="divide-y divide-border rounded-lg border border-border">
							{#each workspaceAnalysis.plans as row (row.planId)}
								<li class="flex flex-col gap-1.5 px-3 py-2 text-[11px]">
									<div class="flex flex-wrap items-center justify-between gap-2">
										<span class="truncate">{row.name}</span>
										<span class="font-mono text-muted-foreground">
											spent {format(row.spentMinor)} / {format(row.expenseBudgetMinor)}
										</span>
									</div>
									<ProgressBar
										value={pct(row.spentMinor, row.expenseBudgetMinor)}
										label={`${row.name} spend: ${pct(row.spentMinor, row.expenseBudgetMinor)}%`}
										tone={tone(row.spentMinor, row.expenseBudgetMinor)}
									/>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}
		</div>

		<footer class="flex items-center gap-1.5 text-[10px] text-muted-foreground">
			<ReceiptText size={11} />
			Charts refresh after every saved budget, expense, account or contribution change.
		</footer>
	</div>
{/if}
