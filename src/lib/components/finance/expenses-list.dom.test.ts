// Stream C: the expenses surface is one generic DataTable — grouped and
// collapsible, client-side search, one date sort, and no second create door
// (the page header/FAB own create). Cursor pagination and the delete
// contract (confirm → 409 reload → revision bump) stay intact.
//
// The table renders BOTH the desktop table and the `mobileRow` cards (CSS
// hides one per breakpoint), so assertions that match visible content use
// getAllBy* — the shared collapsedGroups state keeps both in step.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinanceExpense, FinanceWorkspace } from '#lib/api/types.ts';
import ExpensesList from './ExpensesList.svelte';
import { ApiError } from '#lib/api/client.ts';
import { flash } from '#lib/flash.svelte.ts';
import { financeRevision } from '#lib/finance/revision.svelte.ts';

const api = vi.hoisted(() => ({
	financeExpenses: vi.fn(),
	financeExpenseDelete: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		constructor(
			readonly status: number,
			message: string
		) {
			super(message);
			this.name = 'ApiError';
		}
	}
	return {
		client: api,
		errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
		ApiError
	};
});

vi.mock('#lib/flash.svelte.ts', () => ({ flash: vi.fn() }));

function workspace(overrides: Partial<FinanceWorkspace['permissions']> = {}): FinanceWorkspace {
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
			analysisRead: true,
			contributionRead: true,
			planWrite: false,
			budgetWrite: false,
			expenseWrite: true,
			contributionWrite: false,
			workspaceManage: false,
			...overrides
		}
	};
}

function expense(overrides: Partial<FinanceExpense> = {}): FinanceExpense {
	return {
		id: 'exp-1',
		workspaceId: 'ws-1',
		planId: 'plan-1',
		periodId: 'per-1',
		accountId: 'acct-1',
		primaryCategoryId: 'cat-1',
		description: 'Weekly groceries',
		totalMinor: 75_000,
		itemCount: 1,
		currency: 'IDR',
		occurredOn: '2026-11-20',
		clientId: null,
		createdBy: 'user-1',
		version: 4,
		createdAt: '2026-11-20T09:00:00Z',
		updatedAt: '2026-11-20T09:00:00Z',
		planName: 'Family Monthly',
		primaryCategory: 'Groceries',
		accountName: 'Main bank',
		items: [
			{
				id: 'item-1',
				expenseId: 'exp-1',
				categoryId: 'cat-1',
				name: 'Milk',
				barcode: null,
				quantity: 1,
				unitPriceMinor: 75_000,
				amountMinor: 75_000,
				sortOrder: 0,
				categoryName: 'Groceries',
				subItemId: null,
				subItemName: null
			}
		],
		...overrides
	};
}

const rows: FinanceExpense[] = [
	expense(),
	expense({
		id: 'exp-2',
		planId: 'plan-1',
		accountId: 'acct-2',
		primaryCategoryId: 'cat-2',
		description: 'Fuel top-up',
		totalMinor: 120_000,
		itemCount: 2,
		occurredOn: '2026-11-22',
		primaryCategory: 'Transport',
		accountName: 'Wallet'
	}),
	expense({
		id: 'exp-3',
		planId: 'plan-2',
		primaryCategoryId: 'cat-1',
		description: 'Snacks',
		totalMinor: 5_000,
		itemCount: 1,
		occurredOn: '2026-11-22',
		planName: 'Daily',
		primaryCategory: 'Groceries',
		accountName: 'Main bank'
	})
];

/** The page behind `nextCursor: 'c2'` in the load-more tests. */
const extra = expense({
	id: 'exp-4',
	description: 'Extra coffee',
	totalMinor: 25_000,
	occurredOn: '2026-11-23',
	primaryCategory: 'Coffee',
	accountName: 'Wallet'
});

/** Desktop table rows only (the mobile cards are not <tr>s). */
const descriptions = (container: HTMLElement) =>
	[...container.querySelectorAll('tbody tr')]
		.map((row) => row.textContent ?? '')
		.filter((text) => /Weekly groceries|Fuel top-up|Snacks/.test(text));

function renderList(overrides: Partial<FinanceWorkspace['permissions']> = {}) {
	const onEdit = vi.fn();
	const result = render(ExpensesList, {
		props: {
			workspace: workspace(overrides),
			revision: 0,
			onEdit: (expense: FinanceExpense) => onEdit(expense)
		}
	});
	return { onEdit, ...result };
}

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	vi.mocked(flash).mockReset();
	api.financeExpenses.mockResolvedValue({ expenses: rows, nextCursor: '' });
	api.financeExpenseDelete.mockResolvedValue(undefined);
});

describe('the expenses table', () => {
	it('renders a single table, newest group first, with group counts and subtotals', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');

		expect(container.querySelectorAll('table')).toHaveLength(1);
		expect(screen.getAllByRole('button', { name: /22 Nov 2026/ }).length).toBeGreaterThan(0);
		expect(screen.getAllByRole('button', { name: /20 Nov 2026/ }).length).toBeGreaterThan(0);
		expect(screen.getAllByText('2 expenses · 125.000').length).toBeGreaterThan(0);
		expect(screen.getAllByText('1 expense · 75.000').length).toBeGreaterThan(0);
		expect(descriptions(container)[0]).toContain('Fuel top-up');
	});

	it('collapses a group header and keeps the rest of the table mounted', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');

		const toggle = screen.getAllByRole('button', { name: /20 Nov 2026/ })[0];
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(screen.queryByText('Weekly groceries')).toBeNull();
		expect(screen.getAllByText('Fuel top-up').length).toBeGreaterThan(0);
		expect(container.querySelectorAll('table')).toHaveLength(1);
	});

	it('filters client-side across description, plan, account and category', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');

		const search = screen.getByLabelText('Search expenses') as HTMLInputElement;
		await fireEvent.input(search, { target: { value: 'TRANSPORT' } });
		await waitFor(() => expect(descriptions(container)).toHaveLength(1));
		expect(descriptions(container)[0]).toContain('Fuel top-up');

		await fireEvent.input(search, { target: { value: 'daily' } });
		await waitFor(() => expect(descriptions(container)).toHaveLength(1));
		expect(descriptions(container)[0]).toContain('Snacks');

		await fireEvent.input(search, { target: { value: 'nothing-matches' } });
		await screen.findByText(/No expenses match/);
	});

	it('flips the date sort direction from the toolbar toggle', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');
		expect(descriptions(container)[0]).toContain('Fuel top-up');

		await fireEvent.click(screen.getByRole('button', { name: /Sort by date ascending/ }));
		expect(descriptions(container)[0]).toContain('Weekly groceries');
		expect(screen.getByRole('button', { name: /Sort by date descending/ })).toBeTruthy();
	});

	it('keeps the header and FAB as the only create doors', async () => {
		renderList();
		await screen.findAllByText('Weekly groceries');
		expect(screen.queryByRole('button', { name: /New expense/i })).toBeNull();
		expect(screen.queryByRole('button', { name: /Add expense/i })).toBeNull();
	});

	it('routes edit to onEdit and delete through the confirm to a revision bump', async () => {
		const before = financeRevision();
		const { onEdit } = renderList();
		await screen.findAllByText('Weekly groceries');

		await fireEvent.click(screen.getAllByRole('button', { name: 'Edit Weekly groceries' })[0]);
		expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'exp-1' }));

		await fireEvent.click(screen.getAllByRole('button', { name: 'Delete Weekly groceries' })[0]);
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

		await waitFor(() => expect(api.financeExpenseDelete).toHaveBeenCalledWith('exp-1', 4));
		await waitFor(() => expect(api.financeExpenses).toHaveBeenCalledTimes(2));
		expect(financeRevision()).toBe(before + 1);
		expect(flash).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ok' }));
	});

	it('reloads and bumps the revision when the server answers 409', async () => {
		api.financeExpenseDelete.mockRejectedValueOnce(new ApiError(409, 'version conflict'));
		const before = financeRevision();
		renderList();
		await screen.findAllByText('Weekly groceries');

		await fireEvent.click(screen.getAllByRole('button', { name: 'Delete Weekly groceries' })[0]);
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

		await waitFor(() => expect(api.financeExpenses).toHaveBeenCalledTimes(2));
		expect(financeRevision()).toBe(before + 1);
		expect(flash).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'danger', title: 'Expense changed — reloaded' })
		);
	});

	it('hides row actions without expense-write', async () => {
		renderList({ expenseWrite: false });
		await screen.findAllByText('Weekly groceries');
		expect(screen.queryByRole('button', { name: /Edit Weekly groceries/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Delete Weekly groceries/ })).toBeNull();
	});

	it('shows the permission note and no table without expense-read', async () => {
		const { container } = renderList({ expenseRead: false });
		await screen.findByText('Reading expenses needs finance:expense.read.');
		expect(container.querySelectorAll('table')).toHaveLength(0);
	});

	it('keeps the empty state in expense language', async () => {
		api.financeExpenses.mockResolvedValue({ expenses: [], nextCursor: '' });
		renderList();
		await screen.findByText('No expenses yet');
		expect(screen.getByText('Add the first expense to start the ledger.')).toBeTruthy();
		expect(screen.queryByText(/basket/i)).toBeNull();
	});

	it('keeps Load more reachable when the search hides every loaded row', async () => {
		api.financeExpenses.mockImplementation((_id: string, query?: { cursor?: string }) =>
			Promise.resolve(
				query?.cursor === 'c2'
					? { expenses: [extra], nextCursor: '' }
					: { expenses: rows, nextCursor: 'c2' }
			)
		);
		renderList();
		await screen.findAllByText('Weekly groceries');
		expect(screen.getAllByText(/3\+ expenses loaded/).length).toBeGreaterThan(0);
		expect(screen.getAllByText(/partial/i).length).toBeGreaterThan(0);

		const search = screen.getByLabelText('Search expenses') as HTMLInputElement;
		await fireEvent.input(search, { target: { value: 'no-such-expense' } });
		await screen.findByText(/No expenses match/);
		const loadMore = screen.getByRole('button', { name: 'Load more' });

		await fireEvent.click(loadMore);
		await waitFor(() =>
			expect(api.financeExpenses).toHaveBeenLastCalledWith('ws-1', { limit: 100, cursor: 'c2' })
		);
		await fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
		await screen.findAllByText('Extra coffee');
	});

	it('regroups from the group-by select and clears the collapsed state', async () => {
		renderList();
		await screen.findAllByText('Weekly groceries');

		await fireEvent.click(screen.getAllByRole('button', { name: /20 Nov 2026/ })[0]);
		expect(screen.queryByText('Weekly groceries')).toBeNull();

		await fireEvent.click(screen.getByLabelText('Group expenses by'));
		const option = await screen.findByRole('option', { name: 'Category' });
		await fireEvent.pointerDown(option);
		await fireEvent.pointerUp(option);
		await fireEvent.click(option);

		await waitFor(() =>
			expect(screen.getByLabelText('Group expenses by').textContent).toContain('Category')
		);
		expect(screen.getAllByRole('button', { name: /Groceries/ }).length).toBeGreaterThan(0);
		expect(screen.getAllByText('Weekly groceries').length).toBeGreaterThan(0);
		expect(screen.getAllByText('2 expenses · 80.000').length).toBeGreaterThan(0);
	});

	it('clears the search from the toolbar control', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');
		const search = screen.getByLabelText('Search expenses') as HTMLInputElement;

		await fireEvent.input(search, { target: { value: 'fuel' } });
		await waitFor(() => expect(descriptions(container)).toHaveLength(1));
		await fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
		expect(search.value).toBe('');
		await waitFor(() => expect(descriptions(container)).toHaveLength(3));
	});

	it('offers an inline retry for a failed initial load', async () => {
		api.financeExpenses.mockRejectedValueOnce(new Error('ledger offline'));
		renderList();
		await screen.findByText('ledger offline');

		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await screen.findAllByText('Weekly groceries');
		expect(api.financeExpenses).toHaveBeenCalledTimes(2);
	});

	it('resets search and collapsed groups when the workspace changes', async () => {
		const { rerender } = renderList();
		await screen.findAllByText('Weekly groceries');
		const search = screen.getByLabelText('Search expenses') as HTMLInputElement;

		await fireEvent.input(search, { target: { value: 'fuel' } });
		await waitFor(() => expect(search.value).toBe('fuel'));
		await fireEvent.click(screen.getAllByRole('button', { name: /22 Nov 2026/ })[0]);
		expect(screen.queryByText('Fuel top-up')).toBeNull();

		await rerender({
			workspace: { ...workspace(), id: 'ws-2' },
			revision: 0,
			onEdit: vi.fn()
		});
		// The workspace effect swaps the ledger (loading unmounts the table), so
		// re-query the re-rendered search field instead of the detached node.
		await screen.findAllByText('Fuel top-up');
		expect((screen.getByLabelText('Search expenses') as HTMLInputElement).value).toBe('');
		expect(
			screen.getAllByRole('button', { name: /22 Nov 2026/ })[0].getAttribute('aria-expanded')
		).toBe('true');
	});
});

describe('the expenses filters', () => {
	it('narrows the ledger by category and then by account', async () => {
		const { container } = renderList();
		await screen.findAllByText('Weekly groceries');

		await fireEvent.click(screen.getByLabelText('Filter expenses by category'));
		const transport = await screen.findByRole('option', { name: 'Transport' });
		await fireEvent.pointerDown(transport);
		await fireEvent.pointerUp(transport);
		await fireEvent.click(transport);
		await waitFor(() => expect(descriptions(container)).toHaveLength(1));
		expect(descriptions(container)[0]).toContain('Fuel top-up');

		await fireEvent.click(screen.getByLabelText('Filter expenses by account'));
		const wallet = await screen.findByRole('option', { name: 'Wallet' });
		await fireEvent.pointerDown(wallet);
		await fireEvent.pointerUp(wallet);
		await fireEvent.click(wallet);
		await waitFor(() => expect(descriptions(container)).toHaveLength(1));
		expect(descriptions(container)[0]).toContain('Fuel top-up');
	});
});

describe('the filter-empty state', () => {
	it('does not claim the ledger is empty when filters hide every row', async () => {
		renderList();
		await screen.findAllByText('Weekly groceries');

		await fireEvent.click(screen.getByLabelText('Filter expenses by category'));
		const groceries = await screen.findByRole('option', { name: 'Groceries' });
		await fireEvent.pointerDown(groceries);
		await fireEvent.pointerUp(groceries);
		await fireEvent.click(groceries);

		await fireEvent.click(screen.getByLabelText('Filter expenses by account'));
		const wallet = await screen.findByRole('option', { name: 'Wallet' });
		await fireEvent.pointerDown(wallet);
		await fireEvent.pointerUp(wallet);
		await fireEvent.click(wallet);

		await screen.findByText('No expenses match the active filters');
		expect(screen.queryByText('No expenses yet')).toBeNull();
		expect(screen.getByText(/Clear the filters/)).toBeTruthy();
	});
});
