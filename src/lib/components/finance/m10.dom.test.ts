// M10 behavioral DOM coverage: the plan dialog's split write permissions,
// the expense dialog's metadata-only patch (and barcode preservation when
// items DO change), and the Accounts/Ledger tabs that replaced the old
// Expenses surface.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	FinanceAccount,
	FinanceBudget,
	FinanceCategory,
	FinanceExpense,
	FinanceLedgerEntry,
	FinancePeriod,
	FinancePlan,
	FinanceWorkspace
} from '#lib/api/types.ts';
import AccountsLedger from './AccountsLedger.svelte';
import ExpenseDialog from './ExpenseDialog.svelte';
import { ApiError } from '#lib/api/client.ts';
import PlanDialog from './PlanDialog.svelte';

const api = vi.hoisted(() => ({
	financePlans: vi.fn(),
	financeAccounts: vi.fn(),
	financeLedger: vi.fn(),
	financeExpenseGet: vi.fn(),
	financeExpenseUpdate: vi.fn(),
	financeExpenseCreate: vi.fn(),
	financeCategories: vi.fn(),
	financePeriods: vi.fn(),
	financeBudget: vi.fn(),
	financePlannedIncomeUpdate: vi.fn()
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

const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
	.format(new Date())
	.slice(0, 7);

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
			expenseWrite: false,
			contributionWrite: false,
			workspaceManage: false,
			...overrides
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
	version: 2,
	createdAt: new Date().toISOString()
};

const period: FinancePeriod = {
	id: 'per-1',
	planId: plan.id,
	startsOn: `${month}-01`,
	endsOn: `${month}-31`,
	plannedIncomeMinor: 1_000_000,
	version: 3,
	status: 'current'
};

const category: FinanceCategory = {
	id: 'cat-1',
	planId: plan.id,
	name: 'Groceries',
	icon: 'cart',
	color: 'teal',
	recurring: true,
	sortOrder: 1,
	version: 1
};

const account: FinanceAccount = {
	id: 'acct-1',
	workspaceId: 'ws-1',
	name: 'Main bank',
	type: 'bank',
	currency: 'IDR',
	openingBalanceMinor: 0,
	balanceMinor: 2_000_000,
	creditLimitMinor: null,
	statementDay: null,
	dueDay: null,
	interestRateBps: null,
	archivedAt: null,
	version: 1,
	createdAt: new Date().toISOString()
};

const expense: FinanceExpense = {
	id: 'exp-1',
	workspaceId: 'ws-1',
	planId: plan.id,
	periodId: period.id,
	accountId: account.id,
	primaryCategoryId: category.id,
	description: 'Weekly groceries',
	totalMinor: 75_000,
	itemCount: 1,
	currency: 'IDR',
	occurredOn: `${month}-10`,
	clientId: 'client-1',
	createdBy: 'user-1',
	version: 4,
	createdAt: new Date().toISOString(),
	updatedAt: new Date().toISOString(),
	planName: plan.name,
	primaryCategory: category.name,
	accountName: account.name,
	items: [
		{
			id: 'item-1',
			expenseId: 'exp-1',
			categoryId: category.id,
			name: 'Milk',
			barcode: '8991234567890',
			quantity: 3,
			unitPriceMinor: 25_000,
			amountMinor: 75_000,
			sortOrder: 0,
			categoryName: category.name,
			subItemId: 'ci-1',
			subItemName: 'Dairy'
		}
	]
};

function budget(): FinanceBudget {
	return {
		period,
		lines: [
			{
				id: 'line-1',
				periodId: period.id,
				kind: 'expense',
				categoryId: category.id,
				accountId: null,
				amountMinor: 400_000,
				recurring: true,
				version: 1,
				category,
				subItems: [
					{
						id: 'bsi-1',
						periodId: period.id,
						categoryId: category.id,
						categoryItemId: 'ci-1',
						name: 'Dairy',
						amountMinor: 400_000,
						sortOrder: 1,
						version: 1
					}
				]
			}
		],
		plannedIncomeMinor: 1_000_000,
		allocatedMinor: 400_000,
		unallocatedMinor: 600_000,
		spentMinor: 75_000,
		plannedSavingsMinor: 0,
		fundedMinor: 0,
		savingsExpectedMinor: 0
	};
}

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	api.financePlans.mockResolvedValue([plan]);
	api.financeAccounts.mockResolvedValue([account]);
	api.financeLedger.mockResolvedValue({ entries: [], nextCursor: '' });
	api.financeExpenseGet.mockResolvedValue(expense);
	api.financeCategories.mockResolvedValue([category]);
	api.financePeriods.mockResolvedValue([period]);
	api.financeBudget.mockResolvedValue(budget());
	api.financeExpenseUpdate.mockResolvedValue({ ...expense, version: 5 });
});

describe('the plan dialog write permissions', () => {
	it('lets a budget writer edit planned income without plan-write', async () => {
		render(PlanDialog, {
			props: {
				open: true,
				workspace: workspace({ planWrite: false, budgetWrite: true }),
				plan,
				period,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		await waitFor(() => expect(screen.getByText('Planned income')).toBeTruthy());
		const name = screen.getByPlaceholderText(/Family monthly/) as HTMLInputElement;
		const income = screen.getByLabelText(/Amount \(IDR\)/) as HTMLInputElement;
		expect(name.disabled).toBe(true);
		expect(income.disabled).toBe(false);
	});

	it('keeps planned income read-only without budget-write', async () => {
		render(PlanDialog, {
			props: {
				open: true,
				workspace: workspace({ planWrite: true, budgetWrite: false }),
				plan,
				period,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		await waitFor(() => expect(screen.getByText('Planned income')).toBeTruthy());
		expect((screen.getByLabelText(/Amount \(IDR\)/) as HTMLInputElement).disabled).toBe(true);
	});

	it('uses a text money field and saves income on the first click', async () => {
		api.financePlannedIncomeUpdate.mockResolvedValue({
			...period,
			plannedIncomeMinor: 2_000_000,
			version: 4
		});
		const onSaved = vi.fn();
		render(PlanDialog, {
			props: {
				open: true,
				workspace: workspace({ planWrite: true, budgetWrite: true }),
				plan,
				period,
				onSaved,
				onClose: vi.fn()
			}
		});

		await waitFor(() => expect(screen.getByText('Planned income')).toBeTruthy());
		const income = screen.getByLabelText(/Amount \(IDR\)/) as HTMLInputElement;
		expect(income.type).toBe('text');
		expect(income.getAttribute('inputmode')).toBe('numeric');
		expect(income.value).toBe('1.000.000');

		const save = screen.getByRole('button', { name: 'Save income' }) as HTMLButtonElement;
		// Not disabled by "unchanged": the click itself may commit the field.
		expect(save.disabled).toBe(false);
		await fireEvent.submit(save.closest('form')!);
		expect(api.financePlannedIncomeUpdate).not.toHaveBeenCalled();

		await fireEvent.focus(income);
		await fireEvent.input(income, { target: { value: '2000000' } });
		await fireEvent.change(income);
		await fireEvent.submit(save.closest('form')!);

		await waitFor(() => expect(api.financePlannedIncomeUpdate).toHaveBeenCalledTimes(1));
		expect(api.financePlannedIncomeUpdate).toHaveBeenCalledWith(period.id, 2_000_000, 3);
		expect(onSaved).toHaveBeenCalledWith(null);
	});
});

describe('the expense dialog edit patch', () => {
	it('sends a metadata-only patch when only the description changed', async () => {
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		const description = (await screen.findByLabelText('Expense description')) as HTMLInputElement;
		await waitFor(() => expect(description.value).toBe('Weekly groceries'));
		await fireEvent.input(description, { target: { value: 'Weekly groceries edited' } });
		const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.submit(save.closest('form')!);

		await waitFor(() => expect(api.financeExpenseUpdate).toHaveBeenCalledTimes(1));
		const [id, patch, version] = api.financeExpenseUpdate.mock.calls[0];
		expect(id).toBe('exp-1');
		expect(version).toBe(4);
		expect(patch).toEqual({ description: 'Weekly groceries edited' });
		expect(patch).not.toHaveProperty('items');
	});

	it('keeps the barcode and sub-item link when an item is edited', async () => {
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		const name = (await screen.findByLabelText('Name for item 1')) as HTMLInputElement;
		await waitFor(() => expect(name.value).toBe('Milk'));
		await fireEvent.input(name, { target: { value: 'Milk 2L' } });
		const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.submit(save.closest('form')!);

		await waitFor(() => expect(api.financeExpenseUpdate).toHaveBeenCalledTimes(1));
		const patch = api.financeExpenseUpdate.mock.calls[0][1];
		expect(patch.items).toHaveLength(1);
		expect(patch.items[0]).toMatchObject({
			categoryId: category.id,
			subItemId: 'ci-1',
			name: 'Milk 2L',
			barcode: '8991234567890'
		});
	});

	it('blocks a retry after a 409 until the user reloads', async () => {
		api.financeExpenseUpdate.mockRejectedValueOnce(new ApiError(409, 'version conflict'));
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		const description = (await screen.findByLabelText('Expense description')) as HTMLInputElement;
		await waitFor(() => expect(description.value).toBe('Weekly groceries'));
		await fireEvent.input(description, { target: { value: 'Local edit' } });
		const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.submit(save.closest('form')!);

		await screen.findByText(/reload it before saving again/);
		expect(save.disabled).toBe(true);
		expect(api.financeExpenseUpdate).toHaveBeenCalledTimes(1);

		api.financeExpenseGet.mockResolvedValue({
			...expense,
			description: 'Server changed',
			version: 5
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
		await waitFor(() => expect(description.value).toBe('Server changed'));
		expect(api.financeExpenseUpdate).toHaveBeenCalledTimes(1);

		await fireEvent.input(description, { target: { value: 'Second edit' } });
		const freshSave = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
		await waitFor(() => expect(freshSave.disabled).toBe(false));
		await fireEvent.submit(freshSave.closest('form')!);
		await waitFor(() => expect(api.financeExpenseUpdate).toHaveBeenCalledTimes(2));
		expect(api.financeExpenseUpdate.mock.calls[1][2]).toBe(5);
	});
});

describe('the expense dialog create guard', () => {
	it('keeps Save disabled until the blank item is filled', async () => {
		const plain = budget();
		plain.lines[0].subItems = [];
		api.financeBudget.mockResolvedValue(plain);
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense: null,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		const description = (await screen.findByLabelText('Expense description')) as HTMLInputElement;
		await fireEvent.input(description, { target: { value: 'New basket' } });
		const addItem = screen.getByRole('button', { name: 'Add item' }) as HTMLButtonElement;
		await waitFor(() => expect(addItem.disabled).toBe(false));

		const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
		expect(save.disabled).toBe(true);
		expect(api.financeExpenseCreate).not.toHaveBeenCalled();

		const categoryTrigger = screen.getByLabelText('Category for item 1');
		await fireEvent.click(categoryTrigger);
		const option = await screen.findByRole('option', { name: 'Groceries' });
		await fireEvent.pointerDown(option);
		await fireEvent.pointerUp(option);
		await fireEvent.click(option);
		await waitFor(() => expect(categoryTrigger.textContent).toContain('Groceries'));
		const name = screen.getByLabelText('Name for item 1') as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'Bread' } });
		await waitFor(() => expect(save.disabled).toBe(false));
	});

	it('blocks create when the period budget read fails', async () => {
		api.financeBudget.mockRejectedValue(new Error('budget down'));
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense: null,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		await screen.findByText(/budget down/);
		expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
		expect((screen.getByRole('button', { name: 'Add item' }) as HTMLButtonElement).disabled).toBe(
			true
		);
	});

	it('allows a create when the date has no generated period yet', async () => {
		api.financePeriods.mockResolvedValue([]);
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense: null,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		await screen.findByText(/No period yet/);
		expect(api.financeBudget).not.toHaveBeenCalled();
		const description = screen.getByLabelText('Expense description') as HTMLInputElement;
		await fireEvent.input(description, { target: { value: 'Future basket' } });
		await fireEvent.click(screen.getByLabelText('Category for item 1'));
		const option = await screen.findByRole('option', { name: 'Groceries' });
		await fireEvent.pointerDown(option);
		await fireEvent.pointerUp(option);
		await fireEvent.click(option);
		const name = screen.getByLabelText('Name for item 1') as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'Bread' } });
		const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
	});
});

describe('the expense dialog free-text items', () => {
	async function renderCreate(onSaved = vi.fn()) {
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense: null,
				onSaved,
				onClose: vi.fn()
			}
		});
		const description = (await screen.findByLabelText('Expense description')) as HTMLInputElement;
		await fireEvent.input(description, { target: { value: 'Market run' } });
		await pickOption(screen.getByLabelText('Category for item 1'), 'Groceries');
		return onSaved;
	}

	async function pickOption(trigger: HTMLElement, name: string | RegExp) {
		await fireEvent.click(trigger);
		const option = await screen.findByRole('option', { name });
		await fireEvent.pointerDown(option);
		await fireEvent.pointerUp(option);
		await fireEvent.click(option);
	}

	beforeEach(() => {
		api.financeExpenseCreate.mockResolvedValue({
			expense: { ...expense, id: 'exp-new' },
			replayed: false
		});
	});

	it('creates a free-text line under a category with allocations', async () => {
		const onSaved = await renderCreate();

		// The sub-item starts empty and says so; no validation blocks it.
		const subItem = screen.getByLabelText('Sub-item for item 1');
		expect(subItem.textContent).toContain('No sub-item (free text)');

		const name = screen.getByLabelText('Name for item 1') as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'Bread' } });

		// The unit price is a money field, not a number stepper.
		const price = screen.getByLabelText('Unit price for item 1') as HTMLInputElement;
		expect(price.type).toBe('text');
		expect(price.getAttribute('inputmode')).toBe('numeric');
		await fireEvent.focus(price);
		await fireEvent.input(price, { target: { value: '50000' } });
		await fireEvent.change(price);
		await waitFor(() => expect(price.value).toBe('50.000'));

		const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.submit(save.closest('form')!);

		await waitFor(() => expect(api.financeExpenseCreate).toHaveBeenCalledTimes(1));
		const payload = api.financeExpenseCreate.mock.calls[0][0];
		expect(payload.items[0]).toMatchObject({
			categoryId: category.id,
			subItemId: null,
			name: 'Bread',
			quantity: 1,
			unitPriceMinor: 50_000
		});
		expect(onSaved).toHaveBeenCalledTimes(1);
	});

	it('clears a chosen sub-item back to free text and keeps its name', async () => {
		await renderCreate();

		const subItem = screen.getByLabelText('Sub-item for item 1');
		await pickOption(subItem, /Dairy/);
		const name = screen.getByLabelText('Name for item 1') as HTMLInputElement;
		expect(name.value).toBe('Dairy');

		await pickOption(subItem, 'No sub-item (free text)');
		expect(subItem.textContent).toContain('No sub-item (free text)');
		// The auto-filled name survives as the free-text name.
		expect(name.value).toBe('Dairy');

		const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.submit(save.closest('form')!);

		await waitFor(() => expect(api.financeExpenseCreate).toHaveBeenCalledTimes(1));
		const payload = api.financeExpenseCreate.mock.calls[0][0];
		expect(payload.items[0]).toMatchObject({
			categoryId: category.id,
			subItemId: null,
			name: 'Dairy'
		});
	});

	it('still rejects a supplied sub-item that is no longer allocated', async () => {
		const stale = budget();
		stale.lines[0].subItems = [
			{
				...stale.lines[0].subItems[0],
				id: 'bsi-2',
				categoryItemId: 'ci-2',
				name: 'Bread'
			}
		];
		api.financeBudget.mockResolvedValue(stale);
		render(ExpenseDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				expense,
				onSaved: vi.fn(),
				onClose: vi.fn()
			}
		});

		const name = (await screen.findByLabelText('Name for item 1')) as HTMLInputElement;
		await waitFor(() => expect(name.value).toBe('Milk'));
		await fireEvent.input(name, { target: { value: 'Milk 2L' } });

		const error = await screen.findByRole('alert');
		expect(error.textContent).toContain('no longer allocated');
		const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(true));
		expect(api.financeExpenseUpdate).not.toHaveBeenCalled();
	});
});

describe('the accounts and ledger tabs', () => {
	it('switches from accounts to the ledger without a second surface', async () => {
		const entry: FinanceLedgerEntry = {
			id: 'led-1',
			workspaceId: 'ws-1',
			accountId: account.id,
			kind: 'expense',
			amountMinor: -75_000,
			currency: 'IDR',
			occurredOn: `${month}-10`,
			description: 'Weekly groceries',
			expenseId: expense.id,
			planId: plan.id,
			contributionId: null,
			transferId: null,
			counterAccountId: null,
			clientId: null,
			createdBy: 'user-1',
			createdAt: new Date().toISOString()
		};
		api.financeLedger.mockResolvedValue({ entries: [entry], nextCursor: '' });

		render(AccountsLedger, { props: { workspace: workspace({ expenseWrite: true }) } });
		await waitFor(() => expect(screen.getByText('Main bank')).toBeTruthy());
		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		expect(await screen.findByText('Weekly groceries')).toBeTruthy();
		expect(screen.getByRole('tabpanel')).toBeTruthy();
	});
});
