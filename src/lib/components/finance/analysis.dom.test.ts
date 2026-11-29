// The analysis block's viewer contract: no request/render without
// `permissions.analysisRead`, independent plan/workspace failures, and the
// savings label living on a savings row (not the category header).
import { render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	FinancePlan,
	FinancePlanAnalysis,
	FinanceWorkspace,
	FinanceWorkspaceAnalysis
} from '#lib/api/types.ts';
import Analysis from './Analysis.svelte';

const api = vi.hoisted(() => ({
	financePlanAnalysis: vi.fn(),
	financeWorkspaceAnalysis: vi.fn()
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
	api.financePlanAnalysis.mockResolvedValue(planAnalysis());
	api.financeWorkspaceAnalysis.mockResolvedValue(workspaceAnalysis());
});

describe('the finance analysis block', () => {
	it('renders nothing and calls nothing without permissions.analysisRead', async () => {
		const c = render(Analysis, {
			props: { workspace: workspace(false), plan, period }
		});
		await tick();
		expect(api.financePlanAnalysis).not.toHaveBeenCalled();
		expect(api.financeWorkspaceAnalysis).not.toHaveBeenCalled();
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
