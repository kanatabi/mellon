// The Budget frame: the Allocation/Contributions switch, the category groups
// with their plan-analysis spend, and the client-side finder all run against
// the real page and the real contribution surface.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';
import Fixture from './finance-page-fixture.svelte';

const api = vi.hoisted(() => ({
	financeOverview: vi.fn(),
	financePlans: vi.fn(),
	financePeriods: vi.fn(),
	financeCategories: vi.fn(),
	financeBudget: vi.fn(),
	financePlanAnalysis: vi.fn(),
	financeExpenses: vi.fn(),
	financeAccounts: vi.fn(),
	financeLinks: vi.fn(),
	financeContributions: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		status = 0;
	}
	return {
		ApiError,
		errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
		client: api
	};
});

const category = {
	id: 'cat-groceries',
	planId: 'plan-1',
	name: 'Groceries',
	icon: 'shopping-cart',
	color: '#7C3AED',
	recurring: true,
	sortOrder: 0,
	version: 1
};

const transport = {
	...category,
	id: 'cat-transport',
	name: 'Transport',
	color: '#0D9488',
	sortOrder: 1
};

const plan = {
	id: 'plan-1',
	workspaceId: 'w-family',
	name: 'Family Monthly',
	scheduleType: 'recurring',
	recurrence: 'monthly',
	startsOn: '2026-12-01',
	endsOn: null,
	currency: 'IDR',
	budgetCopyMode: 'none',
	targetMinor: null,
	targetDate: null,
	status: 'active',
	version: 1,
	createdAt: '2026-01-01T00:00:00Z'
};

const period = {
	id: 'per-1',
	planId: 'plan-1',
	startsOn: '2026-12-01',
	endsOn: '2026-12-31',
	plannedIncomeMinor: 8_500_000,
	version: 1,
	status: 'current'
};

const budget = {
	period,
	lines: [
		{
			id: 'line-1',
			periodId: period.id,
			kind: 'expense',
			categoryId: category.id,
			accountId: null,
			amountMinor: 2_000_000,
			recurring: true,
			version: 1,
			category,
			subItems: [
				{
					id: 'sub-1',
					periodId: period.id,
					categoryId: category.id,
					categoryItemId: 'item-1',
					name: 'Weekly market',
					amountMinor: 1_400_000,
					sortOrder: 0,
					version: 1
				}
			]
		},
		{
			id: 'line-2',
			periodId: period.id,
			kind: 'expense',
			categoryId: category.id,
			accountId: null,
			amountMinor: 600_000,
			recurring: true,
			version: 1,
			category,
			subItems: []
		},
		{
			id: 'line-3',
			periodId: period.id,
			kind: 'expense',
			categoryId: transport.id,
			accountId: null,
			amountMinor: 1_500_000,
			recurring: true,
			version: 1,
			category: transport,
			subItems: []
		}
	],
	plannedIncomeMinor: 8_500_000,
	allocatedMinor: 4_100_000,
	unallocatedMinor: 4_400_000,
	spentMinor: 1_800_000,
	plannedSavingsMinor: 0,
	fundedMinor: 0,
	savingsExpectedMinor: 0
};

const analysis = {
	planId: plan.id,
	planName: plan.name,
	workspaceId: 'w-family',
	currency: 'IDR',
	period,
	accrual: {
		plannedIncomeMinor: 8_500_000,
		expenseBudgetMinor: 4_100_000,
		spentMinor: 1_800_000,
		budgetRemainingMinor: 2_300_000,
		allocatedMinor: 4_100_000,
		unallocatedMinor: 4_400_000,
		plannedSavingsMinor: 0,
		fundedMinor: 0,
		savingsExpectedMinor: 0,
		debtCommitmentsMinor: 0
	},
	cash: {
		cashAvailableMinor: 0,
		cardDueMinor: 0,
		loanDueMinor: 0,
		debtDueMinor: 0,
		cashAfterDebtMinor: 0
	},
	income: { earnedMinor: 0, memberContributionsMinor: 0 },
	savings: { fundedMinor: 0, expectedMinor: 0, progressPercent: 0 },
	categories: [
		{
			categoryId: category.id,
			name: category.name,
			budgetMinor: 2_600_000,
			spentMinor: 1_540_000,
			remainingMinor: 1_060_000,
			unbudgeted: false
		},
		{
			categoryId: transport.id,
			name: transport.name,
			budgetMinor: 1_500_000,
			spentMinor: 247_000,
			remainingMinor: 1_253_000,
			unbudgeted: false
		}
	],
	pace: { dayOfPeriod: 1, daysInPeriod: 31, expectedSpentMinor: 0, varianceMinor: 0 },
	previous: null,
	loans: []
};

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	api.financeOverview.mockResolvedValue({ month: '2026-12', plans: [] });
	api.financePlans.mockResolvedValue([plan]);
	api.financePeriods.mockResolvedValue([period]);
	api.financeCategories.mockResolvedValue([category, transport]);
	api.financeBudget.mockResolvedValue(budget);
	api.financePlanAnalysis.mockResolvedValue(analysis);
	api.financeExpenses.mockResolvedValue({ expenses: [], nextCursor: '' });
	api.financeAccounts.mockResolvedValue([]);
	api.financeLinks.mockResolvedValue([]);
	api.financeContributions.mockResolvedValue({ contributions: [], nextCursor: '' });
	page.url = new URL('http://localhost/finance?view=budget&plan=plan-1&period=per-1');
});

afterEach(() => {
	page.url = new URL('http://localhost/');
});

function renderBudget() {
	render(Fixture, {
		planRead: true,
		planWrite: true,
		budgetWrite: true,
		contributionRead: true,
		contributionWrite: true
	});
}

describe('the Finance budget frame', () => {
	it('groups allocations by category and joins the plan-analysis spend', async () => {
		renderBudget();
		await screen.findByText('2 lines');
		expect(screen.getAllByText('Groceries').length).toBeGreaterThan(0);
		expect(screen.getByText('1.540.000')).toBeTruthy();
		expect(screen.getAllByText('Transport').length).toBeGreaterThan(0);
		expect(screen.getByText('247.000')).toBeTruthy();
		expect(screen.getByText('Unallocated')).toBeTruthy();
	});

	it('filters the tree by category or sub-item name', async () => {
		renderBudget();
		await screen.findByText('2 lines');
		const finder = screen.getByLabelText('Find a category or line') as HTMLInputElement;
		await fireEvent.input(finder, { target: { value: 'transport' } });

		await waitFor(() => expect(screen.queryByText('Weekly market')).toBeNull());
		expect(screen.getAllByText('Transport').length).toBeGreaterThan(0);
		expect(screen.queryByText('Groceries')).toBeNull();
		// The filtered total uses the filtered scope: one category's spent,
		// not the whole period's 1.800.000.
		expect(screen.getAllByText('247.000').length).toBeGreaterThan(1);
		expect(screen.queryByText('1.800.000')).toBeNull();
	});

	it('switches to the Contributions surface without leaving Budget', async () => {
		renderBudget();
		await screen.findByText('2 lines');
		await fireEvent.click(screen.getByRole('tab', { name: 'Contributions' }));

		// Exactly one Contributions mount: the tab panel is the only source.
		expect(await screen.findAllByText('Funded for Family Monthly')).toHaveLength(1);
		expect(screen.getAllByText('Commitments')).toHaveLength(1);
		expect(screen.getAllByText('This period')).toHaveLength(1);
	});
});

describe('the budget spend states', () => {
	it('keeps spend unknown while the plan analysis is still loading', async () => {
		api.financePlanAnalysis.mockReturnValue(new Promise(() => {}));
		renderBudget();

		await screen.findAllByText('reading spending…');
		expect(screen.queryByText('0 spent')).toBeNull();
		expect(screen.getAllByText('—').length).toBeGreaterThan(0);
	});

	it('refetches the spend columns when a same-view save bumps the revision', async () => {
		api.financePlanAnalysis.mockResolvedValueOnce(analysis).mockResolvedValueOnce({
			...analysis,
			accrual: { ...analysis.accrual, spentMinor: 2_000_000 },
			categories: analysis.categories.map((row) =>
				row.categoryId === category.id ? { ...row, spentMinor: 1_740_000 } : row
			)
		});
		renderBudget();
		await screen.findByText('1.540.000');

		bumpFinanceRevision();
		await waitFor(() => expect(api.financePlanAnalysis).toHaveBeenCalledTimes(2));
		expect(await screen.findByText('1.740.000')).toBeTruthy();
		expect((await screen.findAllByText('2.000.000')).length).toBeGreaterThan(0);
		expect(screen.queryByText('1.800.000')).toBeNull();
	});

	it('keeps Add budget line outside the desktop table on the phone branch', async () => {
		const original = window.matchMedia;
		window.matchMedia = vi.fn().mockReturnValue({
			matches: true,
			addEventListener: () => {},
			removeEventListener: () => {}
		});
		try {
			renderBudget();
			const add = await screen.findByRole('button', { name: 'Add budget line' });
			expect(screen.getAllByRole('button', { name: 'Add budget line' })).toHaveLength(1);
			expect(add.closest('[data-budget-table]')).toBeNull();
		} finally {
			window.matchMedia = original;
		}
	});
});

describe('the budget tree anatomy', () => {
	it('nests sub-items under their line with the frame indent and its own money cell', async () => {
		renderBudget();
		await screen.findByText('2 lines');

		const group = document.querySelector('[data-budget-group]') as HTMLElement;
		expect(group).toBeTruthy();
		// The group row carries a disclosure arrow for its lines.
		expect(group.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');

		const sub = document.querySelector('[data-budget-subitem]') as HTMLElement;
		expect(sub).toBeTruthy();
		expect(sub.className).toContain('lg:pl-16');
		expect(sub.textContent).toContain('Weekly market');
		const amount = sub.querySelector('input') as HTMLInputElement;
		expect(amount.getAttribute('aria-label')).toBe('Amount for Weekly market');
		expect(amount.value).toBe('1.400.000');
		expect(amount.disabled).toBe(false);
	});

	it('folds a category group without losing its planned total', async () => {
		renderBudget();
		await screen.findByText('2 lines');

		await fireEvent.click(screen.getByRole('button', { name: 'Hide 2 lines in Groceries' }));
		expect(screen.queryByText('Weekly market')).toBeNull();
		expect(screen.getAllByText('Groceries').length).toBeGreaterThan(0);
		await fireEvent.click(screen.getByRole('button', { name: 'Show 2 lines in Groceries' }));
		expect(await screen.findByText('Weekly market')).toBeTruthy();
	});

	it('labels the group and total figures for the 768–1023 band', async () => {
		renderBudget();
		await screen.findByText('2 lines');
		const group = document.querySelector('[data-budget-group]') as HTMLElement;
		const total = document.querySelector('[data-budget-total]') as HTMLElement;
		expect(total).toBeTruthy();

		const labelIn = (root: HTMLElement, text: string) =>
			[...root.querySelectorAll('span')].find((node) => node.textContent?.trim() === text);

		// Group and total cells are laid out in the 768–1023 band: their label
		// spans are `lg:hidden` (visible below lg) and the cell is NOT hidden.
		for (const root of [group, total]) {
			for (const label of ['Planned', 'Actual', 'Left', 'Progress']) {
				const node = labelIn(root, label);
				expect(node, `${label} label in the row`).toBeTruthy();
				expect(node?.className).toContain('lg:hidden');
				const cell = node?.parentElement as HTMLElement;
				expect(cell.className).not.toContain('hidden');
				expect(cell.textContent?.trim()).not.toBe(label);
			}
		}

		// Line/sub-item figures the API does not expose are display-none below
		// lg, so the tablet band never shows an unlabeled em dash.
		const line = document.querySelector('[data-budget-line]') as HTMLElement;
		for (const label of ['Actual', 'Left', 'Progress']) {
			const node = labelIn(line, label);
			expect(node, `${label} label in the line`).toBeTruthy();
			const cell = node?.parentElement as HTMLElement;
			expect(cell.className).toContain('hidden');
			expect(cell.className).toContain('lg:flex');
		}
	});
});

describe('the phone budget rows', () => {
	it('bounds the amount so the line name keeps a real column', async () => {
		const original = window.matchMedia;
		window.matchMedia = vi.fn().mockReturnValue({
			matches: true,
			addEventListener: () => {},
			removeEventListener: () => {}
		});
		try {
			renderBudget();
			await screen.findByText('2 lines');
			const line = document.querySelector('[data-budget-phone-line]') as HTMLElement;
			expect(line).toBeTruthy();

			const name = [...line.querySelectorAll('span')].find(
				(node) => node.textContent?.trim() === 'Groceries'
			) as HTMLElement;
			expect(name.className).toContain('flex-1');
			expect(name.className).toContain('min-w-0');
			expect(name.className).toContain('truncate');

			const input = line.querySelector('input[aria-label^="Amount for"]') as HTMLInputElement;
			expect(input).toBeTruthy();
			const amount = input.closest('span.inline-flex') as HTMLElement;
			expect(amount.className).toContain('w-[38%]');
			expect(amount.className).toContain('max-w-40');
			expect(amount.className).toContain('shrink-0');

			// The sub-item row uses the same bounded amount, with its name
			// taking the flexible column.
			const sub = document.querySelector('[data-budget-subitem]') as HTMLElement;
			expect(sub).toBeTruthy();
			const subName = sub.firstElementChild as HTMLElement;
			expect(subName.className).toContain('flex-1');
			const subAmount = [...sub.querySelectorAll('div')].find((node) =>
				node.className.includes('w-[38%]')
			) as HTMLElement;
			expect(subAmount).toBeTruthy();
		} finally {
			window.matchMedia = original;
		}
	});
});

describe('the mobile budget filter row', () => {
	it('stacks the filter full-width and never widens the viewport', async () => {
		const original = window.matchMedia;
		window.matchMedia = vi.fn().mockReturnValue({
			matches: true,
			addEventListener: () => {},
			removeEventListener: () => {}
		});
		try {
			renderBudget();
			const filter = (await screen.findByLabelText('Find a category or line')).closest(
				'[data-budget-filter]'
			) as HTMLElement;
			expect(filter).toBeTruthy();
			expect(filter.className).toContain('min-w-0');
			expect(filter.className).toContain('max-w-full');
			expect(filter.className).toContain('flex-col');

			const search = screen.getByLabelText('Find a category or line') as HTMLInputElement;
			expect(search.className).toContain('w-full');
			expect(search.className).toContain('min-w-0');
			expect(search.parentElement?.className).toContain('w-full');
			expect(search.parentElement?.className).toContain('max-w-full');
		} finally {
			window.matchMedia = original;
		}
	});
});
