<script lang="ts">
	import { BarChart3, Landmark, Scale, Wallet } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinancePeriod,
		FinancePlan,
		FinancePlanAnalysis,
		FinanceWorkspace,
		FinanceWorkspaceAnalysis
	} from '#lib/api/types.ts';

	interface Props {
		workspace: FinanceWorkspace;
		plan?: FinancePlan | null;
		period?: FinancePeriod | null;
	}

	let { workspace, plan = null, period = null }: Props = $props();

	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);
	const pct = (part: number, whole: number) => {
		if (whole <= 0) return 0;
		return Math.min(100, Math.round((part / whole) * 100));
	};

	let planAnalysis = $state<FinancePlanAnalysis | null>(null);
	let workspaceAnalysis = $state<FinanceWorkspaceAnalysis | null>(null);
	let planError = $state<string | null>(null);
	let workspaceError = $state<string | null>(null);
	let loading = $state(true);
	let generation = 0;

	// Analysis has its own read scope (broad finance:read OR
	// finance:analysis.read). The page mounts this block regardless; an
	// unauthorized viewer gets nothing — and crucially, no request.
	const canRead = $derived(workspace.permissions.analysisRead);

	$effect(() => {
		const allowed = workspace.permissions.analysisRead;
		const workspaceID = workspace.id;
		const planID = plan?.id ?? null;
		const periodID = period?.id;
		const gen = ++generation;
		planAnalysis = null;
		workspaceAnalysis = null;
		planError = null;
		workspaceError = null;
		if (!allowed) {
			loading = false;
			return;
		}
		loading = true;
		void load(workspaceID, planID, periodID, gen);
	});

	async function load(
		workspaceID: string,
		planID: string | null,
		periodID: string | undefined,
		gen: number
	) {
		// The two analyses fail independently: a plan-analysis 403/404 must
		// not discard a workspace rollup that succeeded, and vice versa.
		const [planResult, workspaceResult] = await Promise.allSettled([
			planID ? client.financePlanAnalysis(planID, periodID) : Promise.resolve(null),
			client.financeWorkspaceAnalysis(workspaceID)
		]);
		if (gen !== generation) return;
		if (planResult.status === 'fulfilled') planAnalysis = planResult.value;
		else planError = errorText(planResult.reason);
		if (workspaceResult.status === 'fulfilled') workspaceAnalysis = workspaceResult.value;
		else workspaceError = errorText(workspaceResult.reason);
		loading = false;
	}
</script>

{#if canRead}
	<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
		<div class="flex items-center gap-1.5">
			<BarChart3 size={14} class="text-muted-foreground" />
			<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Analysis</h3>
		</div>

		{#if loading}
			<p class="text-xs text-muted-foreground">Loading analysis…</p>
		{/if}

		{#if planError}
			<p class="text-xs text-danger">Plan analysis unavailable · {planError}</p>
		{/if}

		{#if planAnalysis}
			<div class="grid gap-3 lg:grid-cols-2">
				<section class="flex flex-col gap-2 rounded-md border border-border p-3">
					<div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
						<Scale size={12} /> Accrual · {planAnalysis.period.startsOn} → {planAnalysis.period
							.endsOn}
					</div>
					<div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
						<span class="text-muted-foreground">Planned income</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.accrual.plannedIncomeMinor)}</span
						>
						<span class="text-muted-foreground">Expense budget</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.accrual.expenseBudgetMinor)}</span
						>
						<span class="text-muted-foreground">Spent</span>
						<span class="text-right font-mono">{format(planAnalysis.accrual.spentMinor)}</span>
						<span class="text-muted-foreground">Budget remaining</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.accrual.budgetRemainingMinor)}</span
						>
						<span class="text-muted-foreground">Allocated</span>
						<span class="text-right font-mono">{format(planAnalysis.accrual.allocatedMinor)}</span>
						<span class="text-muted-foreground">Unallocated</span>
						<span class="text-right font-mono">{format(planAnalysis.accrual.unallocatedMinor)}</span
						>
						<span class="text-muted-foreground">Planned savings</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.accrual.plannedSavingsMinor)}</span
						>
						<span class="text-muted-foreground">Debt commitments</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.accrual.debtCommitmentsMinor)}</span
						>
					</div>
					<svg
						viewBox="0 0 100 6"
						class="h-2 w-full overflow-hidden rounded-sm"
						role="img"
						aria-label="Budget spent"
					>
						<rect width="100" height="6" class="fill-border" />
						<rect
							width={pct(planAnalysis.accrual.spentMinor, planAnalysis.accrual.expenseBudgetMinor)}
							height="6"
							class="fill-brand"
						/>
					</svg>
					<div
						class="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground"
					>
						<span>
							Day {planAnalysis.pace.dayOfPeriod}/{planAnalysis.pace.daysInPeriod} · expected spend {format(
								planAnalysis.pace.expectedSpentMinor
							)}
						</span>
						<span
							class="text-muted-foreground"
							class:text-danger={planAnalysis.pace.varianceMinor > 0}
						>
							{planAnalysis.pace.varianceMinor > 0 ? 'ahead' : 'under'} by
							{format(Math.abs(planAnalysis.pace.varianceMinor))}
						</span>
					</div>
				</section>

				<section class="flex flex-col gap-2 rounded-md border border-border p-3">
					<div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
						<Wallet size={12} /> Cash · {workspace.name}
					</div>
					<div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
						<span class="text-muted-foreground">Cash available</span>
						<span class="text-right font-mono">{format(planAnalysis.cash.cashAvailableMinor)}</span>
						<span class="text-muted-foreground">Card due</span>
						<span class="text-right font-mono">{format(planAnalysis.cash.cardDueMinor)}</span>
						<span class="text-muted-foreground">Loan due</span>
						<span class="text-right font-mono">{format(planAnalysis.cash.loanDueMinor)}</span>
						<span class="text-muted-foreground">Debt due</span>
						<span class="text-right font-mono">{format(planAnalysis.cash.debtDueMinor)}</span>
						<span class="font-medium">Cash after debt</span>
						<span class="text-right font-mono font-medium"
							>{format(planAnalysis.cash.cashAfterDebtMinor)}</span
						>
					</div>
					<div
						class="grid grid-cols-2 gap-2 border-t border-border pt-2 text-[10px] text-muted-foreground"
					>
						<span>Earned income</span>
						<span class="text-right font-mono">{format(planAnalysis.income.earnedMinor)}</span>
						<span>Member contributions</span>
						<span class="text-right font-mono"
							>{format(planAnalysis.income.memberContributionsMinor)}</span
						>
					</div>
				</section>
			</div>

			<div
				class="flex flex-wrap items-center justify-between gap-1 rounded-md border border-border px-2.5 py-1.5 text-[11px]"
			>
				<span class="text-muted-foreground">Savings funded</span>
				<span class="font-mono">
					{format(planAnalysis.savings.fundedMinor)} / {format(planAnalysis.savings.expectedMinor)}
					· {planAnalysis.savings.progressPercent}% funded
				</span>
			</div>

			<section class="flex flex-col gap-1.5">
				<div
					class="flex items-center justify-between text-[10px] tracking-wide text-muted-foreground uppercase"
				>
					<span>Category budget vs actual</span>
				</div>
				{#if planAnalysis.categories.length === 0}
					<p class="text-xs text-muted-foreground">No budget lines or expenses in this period.</p>
				{:else}
					<ul class="divide-y divide-border rounded-md border border-border">
						{#each planAnalysis.categories as row (row.categoryId)}
							<li class="flex flex-col gap-1 px-2.5 py-1.5">
								<div class="flex items-center justify-between gap-2 text-xs">
									<span
										>{row.name}{#if row.unbudgeted}<span class="text-[10px] text-muted-foreground">
												· unbudgeted</span
											>{/if}</span
									>
									<span class="font-mono">{format(row.spentMinor)} / {format(row.budgetMinor)}</span
									>
								</div>
								<svg
									viewBox="0 0 100 4"
									class="h-1.5 w-full overflow-hidden rounded-sm"
									role="img"
									aria-label={`${row.name} spend`}
								>
									<rect width="100" height="4" class="fill-border" />
									<rect
										width={pct(row.spentMinor, row.budgetMinor)}
										height="4"
										class="fill-brand"
									/>
								</svg>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			{#if planAnalysis.loans.length > 0}
				<section class="flex flex-col gap-1.5">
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

		{#if workspaceError}
			<p class="text-xs text-danger">Workspace analysis unavailable · {workspaceError}</p>
		{/if}

		{#if workspaceAnalysis}
			<section class="flex flex-col gap-1.5 border-t border-border pt-3">
				<div
					class="flex flex-wrap items-center justify-between gap-1 text-[10px] tracking-wide text-muted-foreground uppercase"
				>
					<span>Workspace · {workspaceAnalysis.month}</span>
					<span>
						contributions {format(workspaceAnalysis.workspaceActualMinor)} / {format(
							workspaceAnalysis.workspaceExpectedMinor
						)}
					</span>
				</div>
				<div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
					<span class="text-muted-foreground">Cash after debt</span>
					<span class="text-right font-mono"
						>{format(workspaceAnalysis.cash.cashAfterDebtMinor)}</span
					>
					<span class="text-muted-foreground">Earned income</span>
					<span class="text-right font-mono">{format(workspaceAnalysis.income.earnedMinor)}</span>
					<span class="text-muted-foreground">Member contributions</span>
					<span class="text-right font-mono"
						>{format(workspaceAnalysis.income.memberContributionsMinor)}</span
					>
				</div>
				<div
					class="flex flex-wrap items-center justify-between gap-1 rounded-md border border-border px-2.5 py-1.5 text-[11px]"
				>
					<span class="text-muted-foreground">Workspace savings funded</span>
					<span class="font-mono">
						{format(workspaceAnalysis.savings.fundedMinor)} / {format(
							workspaceAnalysis.savings.expectedMinor
						)}
						· {workspaceAnalysis.savings.progressPercent}% funded
					</span>
				</div>
				{#if workspaceAnalysis.plans.length > 0}
					<ul class="divide-y divide-border rounded-md border border-border">
						{#each workspaceAnalysis.plans as row (row.planId)}
							<li class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 text-[11px]">
								<span>{row.name}</span>
								<span class="font-mono text-muted-foreground">
									spent {format(row.spentMinor)} / {format(row.expenseBudgetMinor)} · unallocated
									{format(row.unallocatedMinor)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</div>
{/if}
