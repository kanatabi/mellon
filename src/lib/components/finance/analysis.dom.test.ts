// The analysis block's viewer contract: no request/render without
// `permissions.analysisRead`, independent plan/workspace failures, and the
// savings label living on a savings row (not the category header).
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	FinancePlan,
	FinancePlanAnalysis,
	FinanceWorkspace,
	FinanceWorkspaceAnalysis
} from '#lib/api/types.ts';
import Analysis from './Analysis.svelte';
import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';

const api = vi.hoisted(() => ({
	financePlanAnalysis: vi.fn(),
	financeWorkspaceAnalysis: vi.fn(),
	financeOverview: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => ({
	client: api,
	errorText: (e: unknown) => (e instanceof Error ? e.message : String(e))
}));

const month = new Date().toISOString().slice(0, 7);
const period = {
	id: 'per-1',
	planId: 'plan-1',
	startsOn: `${month}-01`,
	endsOn: `${month}-28`,
	plannedIncomeMinor: 1_000_000,
	version: 1,
	status: 'current' as const
};

function workspace(analysisRead: boolean): FinanceWorkspace {
	return {
		id: 'ws-1',
		name: 'Family',
		defaultCurrency: 'IDR',
		timezone: 'Asia/Jakarta',
		role: 'member',
		version: 1,
		createdAt: new Date().toISOString(),
		archivedAt: null,
		permissions: {
			read: true,
			workspaceRead: true,
			planRead: true,
			expenseRead: true,
			analysisRead,
			contributionRead: true,
			planWrite: false,
			budgetWrite: false,
			expenseWrite: false,
			contributionWrite: false,
			workspaceManage: false
		}
	};
}

const plan: FinancePlan = {
	id: 'plan-1',
	workspaceId: 'ws-1',
	name: 'Family Monthly',
	scheduleType: 'recurring',
	recurrence: 'monthly',
	startsOn: `${month}-01`,
	endsOn: null,
	currency: 'IDR',
	budgetCopyMode: 'none',
	targetMinor: null,
	targetDate: null,
	status: 'active',
	version: 1,
	createdAt: new Date().toISOString()
};

function planAnalysis(): FinancePlanAnalysis {
	return {
		planId: plan.id,
		planName: plan.name,
		workspaceId: 'ws-1',
		currency: 'IDR',
		period,
		accrual: {
			plannedIncomeMinor: 1_000_000,
			expenseBudgetMinor: 600_000,
			spentMinor: 150_000,
			budgetRemainingMinor: 450_000,
			allocatedMinor: 700_000,
			unallocatedMinor: 300_000,
			plannedSavingsMinor: 100_000,
			fundedMinor: 75_000,
			savingsExpectedMinor: 100_000,
			debtCommitmentsMinor: 0
		},
		cash: {
			cashAvailableMinor: 1_200_000,
			cardDueMinor: 0,
			loanDueMinor: 0,
			debtDueMinor: 0,
			cashAfterDebtMinor: 1_200_000
		},
		income: { earnedMinor: 500_000, memberContributionsMinor: 0 },
		savings: { fundedMinor: 75_000, expectedMinor: 100_000, progressPercent: 75 },
		categories: [
			{
				categoryId: 'cat-1',
				name: 'Groceries',
				budgetMinor: 600_000,
				spentMinor: 150_000,
				remainingMinor: 450_000,
				unbudgeted: false
			}
		],
		pace: { dayOfPeriod: 15, daysInPeriod: 30, expectedSpentMinor: 300_000, varianceMinor: 0 },
		previous: null,
		loans: []
	};
}

function workspaceAnalysis(): FinanceWorkspaceAnalysis {
	return {
		workspaceId: 'ws-1',
		workspaceName: 'Family',
		currency: 'IDR',
		month,
		cash: {
			cashAvailableMinor: 1_200_000,
			cardDueMinor: 0,
			loanDueMinor: 0,
			debtDueMinor: 0,
			cashAfterDebtMinor: 1_200_000
		},
		income: { earnedMinor: 500_000, memberContributionsMinor: 0 },
		savings: { fundedMinor: 50_000, expectedMinor: 100_000, progressPercent: 50 },
		workspaceExpectedMinor: 100_000,
		workspaceActualMinor: 75_000,
		plans: [
			{
				planId: plan.id,
				name: plan.name,
				periodId: period.id,
				periodStartsOn: period.startsOn,
				periodEndsOn: period.endsOn,
				plannedIncomeMinor: 1_000_000,
				expenseBudgetMinor: 600_000,
				debtCommitmentsMinor: 0,
				spentMinor: 150_000,
				budgetRemainingMinor: 450_000,
				allocatedMinor: 700_000,
				unallocatedMinor: 300_000,
				plannedSavingsMinor: 100_000,
				fundedMinor: 75_000,
				savingsExpectedMinor: 100_000
			}
		]
	};
}

beforeEach(() => {
	api.financePlanAnalysis.mockReset();
	api.financeWorkspaceAnalysis.mockReset();
	api.financeOverview.mockReset();
	api.financePlanAnalysis.mockResolvedValue(planAnalysis());
	api.financeWorkspaceAnalysis.mockResolvedValue(workspaceAnalysis());
	api.financeOverview.mockResolvedValue({
		workspaceId: 'ws-1',
		workspaceName: 'Family',
		currency: 'IDR',
		timezone: 'Asia/Jakarta',
		month,
		expectedMinor: 0,
		actualMinor: 0,
		activeLinks: 0,
		plans: []
	});
});

describe('the finance analysis block', () => {
	it('renders nothing and calls nothing without permissions.analysisRead', async () => {
		const c = render(Analysis, {
			props: { workspace: workspace(false), plan, period }
		});
		await tick();
		expect(api.financePlanAnalysis).not.toHaveBeenCalled();
		expect(api.financeWorkspaceAnalysis).not.toHaveBeenCalled();
		expect(api.financeOverview).not.toHaveBeenCalled();
		expect(c.container.textContent?.trim()).toBe('');
	});

	it('keeps the workspace rollup when plan analysis fails', async () => {
		api.financePlanAnalysis.mockRejectedValue(new Error('plan exploded'));
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText(/plan exploded/)).toBeTruthy());
		expect(screen.getByText(/Plan analysis unavailable/)).toBeTruthy();
		expect(screen.getByText('Workspace · ' + month)).toBeTruthy();
		expect(screen.getByText('Cash after debt')).toBeTruthy();
	});

	it('keeps the plan analysis when the workspace rollup fails', async () => {
		api.financeWorkspaceAnalysis.mockRejectedValue(new Error('rollup exploded'));
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText(/rollup exploded/)).toBeTruthy());
		expect(screen.getByText(/Workspace analysis unavailable/)).toBeTruthy();
		expect(screen.getByText(/Accrual ·/)).toBeTruthy();
		expect(screen.getByText('Expense budget')).toBeTruthy();
	});

	it('puts the funded percentage on a savings row, not the category header', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('Savings funded')).toBeTruthy());
		expect(screen.getByText(/75% funded/)).toBeTruthy();
		const header = screen.getByText('Category budget vs actual');
		expect(header.parentElement?.textContent).not.toContain('% funded');
	});

	it('shows the workspace savings progress beside the rollup', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('Workspace savings funded')).toBeTruthy());
		expect(screen.getByText(/50% funded/)).toBeTruthy();
	});

	it('centers the ring value itself and keeps the caption outside the dial', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByRole('img', { name: 'Budget used: 25%' })).toBeTruthy());
		const dial = screen.getByRole('img', { name: 'Budget used: 25%' });
		expect(dial.textContent?.trim()).toBe('25%');
		const caption = dial.parentElement?.querySelector(':scope > span') ?? null;
		expect(caption?.textContent).toBe('used');
		expect(caption && dial.contains(caption)).toBe(false);
	});

	it('draws the plan target as an animated funding ring', async () => {
		const targetPlan = { ...plan, targetMinor: 1_000_000, targetDate: '2027-06-30' };
		api.financeOverview.mockResolvedValue({
			workspaceId: 'ws-1',
			workspaceName: 'Family',
			currency: 'IDR',
			timezone: 'Asia/Jakarta',
			month,
			expectedMinor: 0,
			actualMinor: 0,
			activeLinks: 1,
			plans: [
				{
					planId: plan.id,
					name: plan.name,
					currency: 'IDR',
					fundedMinor: 400_000,
					expectedMinor: 1_000_000
				}
			]
		});
		render(Analysis, {
			props: { workspace: workspace(true), plan: targetPlan, period }
		});
		await waitFor(() => expect(screen.getByText('Funding target')).toBeTruthy());
		expect(screen.getByText('Momentum building')).toBeTruthy();
		expect(screen.getByText(/400\.000 \/ 1\.000\.000/)).toBeTruthy();
		const ring = screen.getByRole('img', { name: 'Momentum building: 40%' });
		expect(ring.querySelector('circle[pathLength="100"]')).toBeTruthy();
	});

	it('shows loading, not a fake 0%, while target progress is pending', async () => {
		const targetPlan = { ...plan, targetMinor: 1_000_000, targetDate: '2027-06-30' };
		let resolveOverview!: (value: unknown) => void;
		api.financeOverview.mockReturnValue(
			new Promise((resolve) => {
				resolveOverview = resolve;
			})
		);
		render(Analysis, { props: { workspace: workspace(true), plan: targetPlan, period } });
		await waitFor(() => expect(screen.getByText(/Loading funding progress/)).toBeTruthy());
		expect(screen.queryByText('First milestone ahead')).toBeNull();
		expect(screen.queryByText(/0 \/ 1\.000\.000/)).toBeNull();
		resolveOverview({
			workspaceId: 'ws-1',
			workspaceName: 'Family',
			currency: 'IDR',
			timezone: 'Asia/Jakarta',
			month,
			expectedMinor: 0,
			actualMinor: 0,
			activeLinks: 1,
			plans: [
				{
					planId: plan.id,
					name: plan.name,
					currency: 'IDR',
					fundedMinor: 250_000,
					expectedMinor: 1_000_000
				}
			]
		});
		await waitFor(() => expect(screen.getByText('Momentum building')).toBeTruthy());
	});

	it('shows an explicit error instead of a fabricated 0% target', async () => {
		const targetPlan = { ...plan, targetMinor: 1_000_000, targetDate: '2027-06-30' };
		api.financeOverview.mockRejectedValue(new Error('overview exploded'));
		render(Analysis, { props: { workspace: workspace(true), plan: targetPlan, period } });
		await waitFor(() => expect(screen.getByText(/Funding progress unavailable/)).toBeTruthy());
		expect(screen.getByText(/overview exploded/)).toBeTruthy();
		expect(screen.queryByText('Momentum building')).toBeNull();
	});

	it('replaces a good target ring with the error when a refetch fails', async () => {
		const targetPlan = { ...plan, targetMinor: 1_000_000, targetDate: '2027-06-30' };
		api.financeOverview.mockResolvedValue({
			workspaceId: 'ws-1',
			workspaceName: 'Family',
			currency: 'IDR',
			timezone: 'Asia/Jakarta',
			month,
			expectedMinor: 0,
			actualMinor: 0,
			activeLinks: 1,
			plans: [
				{
					planId: plan.id,
					name: plan.name,
					currency: 'IDR',
					fundedMinor: 400_000,
					expectedMinor: 1_000_000
				}
			]
		});
		render(Analysis, { props: { workspace: workspace(true), plan: targetPlan, period } });
		await waitFor(() => expect(screen.getByText('Momentum building')).toBeTruthy());
		api.financeOverview.mockRejectedValue(new Error('refresh down'));
		bumpFinanceRevision();
		await waitFor(() => expect(screen.getByText(/Funding progress unavailable/)).toBeTruthy());
		expect(screen.getByText(/refresh down/)).toBeTruthy();
		expect(screen.queryByText('Momentum building')).toBeNull();
	});

	it('clears a stale error when the refetch succeeds', async () => {
		api.financePlanAnalysis.mockRejectedValueOnce(new Error('transient plan'));
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText(/transient plan/)).toBeTruthy());
		api.financePlanAnalysis.mockResolvedValue(planAnalysis());
		bumpFinanceRevision();
		await waitFor(() => expect(screen.queryByText(/Plan analysis unavailable/)).toBeNull());
		expect(screen.getByText('Expense budget')).toBeTruthy();
	});

	it('refetches the charts when the finance revision bumps', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(api.financePlanAnalysis).toHaveBeenCalledTimes(1));
		bumpFinanceRevision();
		await waitFor(() => expect(api.financePlanAnalysis).toHaveBeenCalledTimes(2));
	});

	it('renders an animated category bar with the spend label', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('Category budget vs actual')).toBeTruthy());
		const bar = screen.getByRole('img', { name: 'Groceries spend: 25%' });
		const fill = bar.firstElementChild as HTMLElement;
		expect(fill.className).toContain('bg-brand');
		expect(fill.style.width).toBe('25%');
	});

	it('prints raw over-100 copy while clamping the bar geometry', async () => {
		const analysis = planAnalysis();
		analysis.categories = [
			{
				categoryId: 'cat-over',
				name: 'Over',
				budgetMinor: 100_000,
				spentMinor: 150_000,
				remainingMinor: -50_000,
				unbudgeted: false
			},
			{
				categoryId: 'cat-none',
				name: 'Unbudgeted',
				budgetMinor: 0,
				spentMinor: 50_000,
				remainingMinor: -50_000,
				unbudgeted: true
			}
		];
		api.financePlanAnalysis.mockResolvedValue(analysis);
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('150% used')).toBeTruthy());
		expect(screen.getByText('no budget')).toBeTruthy();
		const bar = screen.getByRole('img', { name: 'Over spend: 150%' });
		const fill = bar.firstElementChild as HTMLElement;
		expect(fill.style.width).toBe('100%');
	});

	it('keeps the plan-flow rows beside the budget ring', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('Planned income')).toBeTruthy());
		expect(screen.getByText('Allocated')).toBeTruthy();
		expect(screen.getByText('Unallocated')).toBeTruthy();
		expect(screen.getByText('Planned savings')).toBeTruthy();
		expect(screen.getByText('Debt commitments')).toBeTruthy();
	});

	it('flags a truncated schedule beside the loan row', async () => {
		const analysis = planAnalysis();
		analysis.loans = [
			{
				accountId: 'acct-loan',
				name: 'House Loan',
				outstandingMinor: 500_000,
				rateBps: 1200,
				paymentMinor: 50_000,
				monthsRemaining: null,
				truncated: true,
				schedule: []
			}
		];
		api.financePlanAnalysis.mockResolvedValue(analysis);
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText(/schedule capped at 600 rows/)).toBeTruthy());
	});
});

describe('the analysis scope switch', () => {
	it('moves between Plan and Workspace without dropping either read', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan, period } });
		await waitFor(() => expect(screen.getByText('Expense budget')).toBeTruthy());

		const workspaceTab = screen.getByRole('tab', { name: 'Workspace' });
		await fireEvent.click(workspaceTab);
		expect(workspaceTab.getAttribute('aria-selected')).toBe('true');
		expect(screen.getByText('Workspace · ' + month)).toBeTruthy();

		const planTab = screen.getByRole('tab', { name: 'Plan' });
		await fireEvent.click(planTab);
		expect(planTab.getAttribute('aria-selected')).toBe('true');
		expect(api.financePlanAnalysis).toHaveBeenCalledTimes(1);
	});
});

describe('the analysis default scope', () => {
	it('opens Overview on Workspace when no plan is selected', async () => {
		render(Analysis, { props: { workspace: workspace(true), plan: null, period: null } });
		await waitFor(() => expect(screen.getByText('Workspace · ' + month)).toBeTruthy());

		expect(screen.getByRole('tab', { name: 'Workspace' }).getAttribute('aria-selected')).toBe(
			'true'
		);
		expect(screen.getByRole('tab', { name: 'Plan' }).getAttribute('aria-selected')).toBe('false');
		expect(api.financePlanAnalysis).not.toHaveBeenCalled();
	});
});
