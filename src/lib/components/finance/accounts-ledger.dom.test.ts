// Stream B behavioral DOM coverage: the rich account cards, the account
// create/edit dialog, and the ledger recorder dialog. The old inline forms
// must be gone from both tabs.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinanceAccount, FinanceLedgerEntry, FinanceWorkspace } from '#lib/api/types.ts';
import AccountsLedger from './AccountsLedger.svelte';
import LedgerEntryDialog from './LedgerEntryDialog.svelte';
import { ApiError } from '#lib/api/client.ts';

const api = vi.hoisted(() => ({
	financeAccounts: vi.fn(),
	financeLedger: vi.fn(),
	financeAccountGet: vi.fn(),
	financeAccountCreate: vi.fn(),
	financeAccountUpdate: vi.fn(),
	financeIncomeCreate: vi.fn(),
	financeTransferCreate: vi.fn(),
	financeDebtPaymentCreate: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		constructor(
			readonly status: number,
			message: string,
			readonly details?: Record<string, unknown>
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

function workspace(overrides: Partial<FinanceWorkspace['permissions']> = {}): FinanceWorkspace {
	return {
		id: 'ws-1',
		name: 'Family',
		defaultCurrency: 'IDR',
		timezone: 'Asia/Jakarta',
		role: 'admin',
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

function account(overrides: Partial<FinanceAccount> = {}): FinanceAccount {
	return {
		id: 'acct-bank',
		workspaceId: 'ws-1',
		name: 'Main bank',
		type: 'bank',
		currency: 'IDR',
		openingBalanceMinor: 2_000_000,
		balanceMinor: 2_000_000,
		creditLimitMinor: null,
		statementDay: null,
		dueDay: null,
		interestRateBps: null,
		archivedAt: null,
		version: 3,
		createdAt: new Date().toISOString(),
		...overrides
	};
}

const bank = account();
const wallet = account({
	id: 'acct-cash',
	name: 'Wallet',
	type: 'cash',
	openingBalanceMinor: 150_000,
	balanceMinor: 150_000
});
const visa = account({
	id: 'acct-card',
	name: 'Visa',
	type: 'credit_card',
	openingBalanceMinor: 0,
	balanceMinor: -1_250_000,
	creditLimitMinor: 5_000_000,
	statementDay: 5,
	dueDay: 20,
	interestRateBps: 2400
});
const carLoan = account({
	id: 'acct-loan',
	name: 'Car loan',
	type: 'loan',
	openingBalanceMinor: -8_000_000,
	balanceMinor: -8_000_000,
	interestRateBps: 900
});

const allAccounts = [bank, wallet, visa, carLoan];

const incomeEntry: FinanceLedgerEntry = {
	id: 'led-1',
	workspaceId: 'ws-1',
	accountId: bank.id,
	kind: 'income',
	amountMinor: 500_000,
	currency: 'IDR',
	occurredOn: '2026-11-20',
	description: 'Monthly salary',
	expenseId: null,
	planId: null,
	contributionId: null,
	transferId: null,
	counterAccountId: null,
	clientId: null,
	createdBy: 'user-1',
	createdAt: new Date().toISOString()
};

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	api.financeAccounts.mockResolvedValue([...allAccounts]);
	api.financeLedger.mockResolvedValue({ entries: [incomeEntry], nextCursor: '' });
	api.financeAccountCreate.mockResolvedValue(
		account({ id: 'acct-new', name: 'Pocket cash', type: 'cash', version: 1 })
	);
	api.financeAccountUpdate.mockResolvedValue({ ...bank, name: 'Main bank edited', version: 4 });
	api.financeIncomeCreate.mockResolvedValue({ entry: incomeEntry });
	api.financeTransferCreate.mockResolvedValue({});
	api.financeDebtPaymentCreate.mockResolvedValue({});
	api.financeAccountGet.mockResolvedValue(bank);
});

/** Open the edit door and wait until the dialog has seeded its drafts. */
async function openAccountDialog(name: string): Promise<HTMLInputElement> {
	await screen.findByText(name);
	await fireEvent.click(screen.getByRole('button', { name: `Edit ${name}` }));
	const input = (await screen.findByLabelText('Account name')) as HTMLInputElement;
	await waitFor(() => expect(input.value).toBe(name));
	return input;
}

describe('the account cards', () => {
	it('renders asset and liability cards with human labels and metadata', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		expect(screen.getByText('Wallet')).toBeTruthy();
		expect(screen.getByText('Visa')).toBeTruthy();
		expect(screen.getByText('Car loan')).toBeTruthy();

		expect(screen.getByText('Bank')).toBeTruthy();
		expect(screen.getByText('Credit card')).toBeTruthy();
		expect(screen.getByText('Loan')).toBeTruthy();

		expect(screen.getByText('owed 1.250.000')).toBeTruthy();
		expect(screen.getByText('Limit 5.000.000')).toBeTruthy();
		expect(screen.getByText('Statement day 5')).toBeTruthy();
		expect(screen.getByText('Due day 20')).toBeTruthy();
		expect(screen.getByText('24% interest')).toBeTruthy();
		expect(screen.getByText('9% interest')).toBeTruthy();

		const text = document.body.textContent ?? '';
		expect(text).not.toContain('credit_card');
		expect(text).not.toContain('debt_payment');
	});

	it('offers no inline account or entry form', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true, expenseWrite: true }) }
		});

		await screen.findByText('Main bank');
		expect(document.querySelector('#accounts-panel form')).toBeNull();
		expect(document.querySelector('#accounts-panel input')).toBeNull();

		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		expect(document.querySelector('#ledger-panel form')).toBeNull();
		expect(document.querySelector('#ledger-panel input')).toBeNull();
	});
});

describe('the accounts surface layout', () => {
	it('keeps the header title but drops the account counter', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		expect(screen.getByText('Accounts & ledger')).toBeTruthy();
		expect(document.body.textContent ?? '').not.toMatch(/\d+\s+accounts/);
	});

	it('lays the asset and liability cards on auto-fit grids', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		const assetsGrid = screen.getByTestId('assets-grid');
		const liabilitiesGrid = screen.getByTestId('liabilities-grid');
		for (const grid of [assetsGrid, liabilitiesGrid]) {
			expect(grid.className).toContain('grid-cols-[repeat(auto-fit,minmax(280px,1fr))]');
			// A fixed two-column rule is what left a half-width card behind.
			expect(grid.className).not.toContain('md:grid-cols-2');
		}
		// One asset card fills the row instead of sitting in a fixed half.
		expect(within(assetsGrid).getAllByRole('article')).toHaveLength(2);
		expect(within(liabilitiesGrid).getAllByRole('article')).toHaveLength(2);
	});

	it('renders a compact empty line when a section has no accounts', async () => {
		api.financeAccounts.mockResolvedValue([]);

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		const assetsEmpty = await screen.findByText('No asset accounts yet.');
		const liabilitiesEmpty = screen.getByText('No card or loan accounts yet.');
		for (const empty of [assetsEmpty, liabilitiesEmpty]) {
			expect(empty.tagName).toBe('P');
			expect(empty.className).not.toContain('border');
			expect(empty.className).not.toContain('py-2.5');
		}
		expect(screen.queryByTestId('assets-grid')).toBeNull();
		expect(screen.queryByTestId('liabilities-grid')).toBeNull();
	});
});

describe('the account dialog', () => {
	it('opens from Add account and submits a create with the chosen type', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Add account' }));

		const name = (await screen.findByLabelText('Account name')) as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'Pocket cash' } });

		const typeTrigger = screen.getByLabelText('Account type');
		expect(typeTrigger.textContent).toContain('Bank');
		await fireEvent.click(typeTrigger);
		const cashOption = await screen.findByRole('option', { name: 'Cash' });
		await fireEvent.pointerDown(cashOption);
		await fireEvent.pointerUp(cashOption);
		await fireEvent.click(cashOption);
		await waitFor(() => expect(typeTrigger.textContent).toContain('Cash'));

		const opening = screen.getByLabelText('Opening balance') as HTMLInputElement;
		await fireEvent.input(opening, { target: { value: '250000' } });
		await fireEvent.blur(opening);

		const dialog = screen.getByRole('dialog');
		const save = within(dialog).getByRole('button', {
			name: 'Create account'
		}) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.click(save);

		await waitFor(() => expect(api.financeAccountCreate).toHaveBeenCalledTimes(1));
		const [workspaceId, input] = api.financeAccountCreate.mock.calls[0];
		expect(workspaceId).toBe('ws-1');
		expect(input).toMatchObject({
			name: 'Pocket cash',
			type: 'cash',
			openingBalanceMinor: 250_000
		});
	});

	it('edits with a versioned patch and keeps the type fixed', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Main bank' }));

		expect(await screen.findByText('Account settings')).toBeTruthy();
		expect(screen.queryByLabelText('Account type')).toBeNull();
		expect(screen.getByText('The type cannot change after creation.')).toBeTruthy();

		const name = (await screen.findByLabelText('Account name')) as HTMLInputElement;
		await waitFor(() => expect(name.value).toBe('Main bank'));
		await fireEvent.input(name, { target: { value: 'Main bank edited' } });

		const dialog = screen.getByRole('dialog');
		const save = within(dialog).getByRole('button', { name: 'Save account' }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(false));
		await fireEvent.click(save);

		await waitFor(() => expect(api.financeAccountUpdate).toHaveBeenCalledTimes(1));
		const [id, patch, version] = api.financeAccountUpdate.mock.calls[0];
		expect(id).toBe('acct-bank');
		expect(version).toBe(3);
		expect(patch).toMatchObject({ name: 'Main bank edited', openingBalanceMinor: 2_000_000 });
		expect(patch).not.toHaveProperty('type');
	});

	it('archives a card behind the confirm', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Archive Main bank' }));
		await screen.findByText('Archive Main bank?');
		await fireEvent.click(screen.getByRole('button', { name: 'Archive account' }));

		await waitFor(() => expect(api.financeAccountUpdate).toHaveBeenCalledTimes(1));
		const [id, patch, version] = api.financeAccountUpdate.mock.calls[0];
		expect(id).toBe('acct-bank');
		expect(patch).toEqual({ archived: true });
		expect(version).toBe(3);
	});

	it('never claims that a blank or zero clears card metadata', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Visa');
		await openAccountDialog('Visa');

		expect(screen.getByText('0 leaves the current limit unchanged')).toBeTruthy();
		expect(screen.getAllByText('1–28 · blank leaves it unchanged')).toHaveLength(2);
		expect(screen.getByText('24% a year · blank leaves it unchanged')).toBeTruthy();

		const limit = screen.getByLabelText('Credit limit') as HTMLInputElement;
		await fireEvent.input(limit, { target: { value: '0' } });
		await fireEvent.blur(limit);
		const statement = screen.getByLabelText('Statement day') as HTMLInputElement;
		await fireEvent.input(statement, { target: { value: '' } });
		const due = screen.getByLabelText('Due day') as HTMLInputElement;
		await fireEvent.input(due, { target: { value: '' } });
		const interest = screen.getByLabelText('Interest rate in basis points') as HTMLInputElement;
		await fireEvent.input(interest, { target: { value: '' } });

		await fireEvent.click(screen.getByRole('button', { name: 'Save account' }));

		await waitFor(() => expect(api.financeAccountUpdate).toHaveBeenCalledTimes(1));
		const [id, patch] = api.financeAccountUpdate.mock.calls[0];
		expect(id).toBe('acct-card');
		expect(patch).not.toHaveProperty('creditLimitMinor');
		expect(patch).not.toHaveProperty('statementDay');
		expect(patch).not.toHaveProperty('dueDay');
		expect(patch).not.toHaveProperty('interestRateBps');
		expect(patch.openingBalanceMinor).toBe(0);
	});

	it('normalizes a liability opening to a negative balance on create', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Add account' }));

		const name = (await screen.findByLabelText('Account name')) as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'New card' } });

		await fireEvent.click(screen.getByLabelText('Account type'));
		const cardOption = await screen.findByRole('option', { name: 'Credit card' });
		await fireEvent.pointerDown(cardOption);
		await fireEvent.pointerUp(cardOption);
		await fireEvent.click(cardOption);

		const owed = (await screen.findByLabelText('Owed today')) as HTMLInputElement;
		await fireEvent.input(owed, { target: { value: '500000' } });
		await fireEvent.blur(owed);

		await fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
		await waitFor(() => expect(api.financeAccountCreate).toHaveBeenCalledTimes(1));
		const input = api.financeAccountCreate.mock.calls[0][1];
		expect(input).toMatchObject({
			name: 'New card',
			type: 'credit_card',
			openingBalanceMinor: -500_000
		});
	});

	it('keeps an asset opening sign when editing', async () => {
		const negativeAsset = account({
			id: 'acct-neg',
			name: 'Overdrawn bank',
			type: 'bank',
			openingBalanceMinor: -50_000,
			balanceMinor: -70_000,
			version: 2
		});
		api.financeAccounts.mockResolvedValue([negativeAsset]);

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Overdrawn bank');
		await openAccountDialog('Overdrawn bank');

		const opening = (await screen.findByLabelText('Opening balance')) as HTMLInputElement;
		expect(opening.disabled).toBe(false);
		await fireEvent.click(screen.getByRole('button', { name: 'Save account' }));

		await waitFor(() => expect(api.financeAccountUpdate).toHaveBeenCalledTimes(1));
		const patch = api.financeAccountUpdate.mock.calls[0][1];
		expect(patch.openingBalanceMinor).toBe(-50_000);
	});

	it('surfaces an opening-lock 409 verbatim without refreshing', async () => {
		api.financeAccountUpdate.mockRejectedValueOnce(new ApiError(409, 'finance conflict'));

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await openAccountDialog('Main bank');
		const opening = (await screen.findByLabelText('Opening balance')) as HTMLInputElement;
		await fireEvent.input(opening, { target: { value: '300000' } });
		await fireEvent.blur(opening);
		await fireEvent.click(screen.getByRole('button', { name: 'Save account' }));

		expect(await screen.findByText('finance conflict')).toBeTruthy();
		expect(api.financeAccountGet).not.toHaveBeenCalled();
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('reloads the latest version on a version-conflict 409', async () => {
		api.financeAccountUpdate.mockRejectedValueOnce(
			new ApiError(409, 'version conflict — reload and retry', { currentVersion: 9 })
		);
		api.financeAccountGet.mockResolvedValue({ ...bank, name: 'Server bank', version: 9 });

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await openAccountDialog('Main bank');
		await fireEvent.click(await screen.findByRole('button', { name: 'Save account' }));

		await screen.findByText(/the latest values are loaded/);
		expect(api.financeAccountGet).toHaveBeenCalledWith('acct-bank');
		expect((screen.getByLabelText('Account name') as HTMLInputElement).value).toBe('Server bank');
	});

	it('refreshes the version when archiving hits a 409', async () => {
		api.financeAccountUpdate.mockRejectedValueOnce(
			new ApiError(409, 'version conflict — reload and retry', { currentVersion: 7 })
		);
		api.financeAccountGet.mockResolvedValue({ ...bank, version: 7 });

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await openAccountDialog('Main bank');
		await fireEvent.click(await screen.findByRole('button', { name: 'Archive account' }));
		const confirm = await screen.findByRole('alertdialog');
		await fireEvent.click(within(confirm).getByRole('button', { name: 'Archive account' }));

		await screen.findByText(/the latest version is loaded/);
		expect(api.financeAccountGet).toHaveBeenCalledWith('acct-bank');
	});

	it('reloads the card list when a card archive fails', async () => {
		api.financeAccountUpdate.mockRejectedValueOnce(new ApiError(409, 'version conflict'));

		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Archive Main bank' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Archive account' }));

		await waitFor(() => expect(api.financeAccounts).toHaveBeenCalledTimes(2));
	});
});

describe('the ledger entry dialog', () => {
	it('records an income entry from the Record entry door', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ expenseWrite: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));

		expect(await screen.findByText('Monthly salary')).toBeTruthy();
		const dialog = screen.getByRole('dialog');

		const amount = within(dialog).getByLabelText('Amount') as HTMLInputElement;
		await fireEvent.input(amount, { target: { value: '150000' } });
		await fireEvent.blur(amount);

		const submit = within(dialog).getByRole('button', {
			name: 'Record entry'
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		await fireEvent.click(submit);

		await waitFor(() => expect(api.financeIncomeCreate).toHaveBeenCalledTimes(1));
		const [workspaceId, input] = api.financeIncomeCreate.mock.calls[0];
		expect(workspaceId).toBe('ws-1');
		expect(input).toMatchObject({
			accountId: bank.id,
			amountMinor: 150_000,
			description: ''
		});
		expect(input.clientId).toBeTruthy();
	});

	it('relabels the debt kind without the wire value', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ expenseWrite: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));

		const text = document.body.textContent ?? '';
		expect(text).not.toContain('debt_payment');

		await fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
		const dialog = screen.getByRole('dialog');
		const debt = within(dialog).getByRole('button', { name: 'Debt payment' });
		await fireEvent.click(debt);
		expect(within(dialog).getByLabelText('Liability account')).toBeTruthy();
		expect(within(dialog).getByLabelText('Interest amount')).toBeTruthy();
	});

	it('names an archived account in ledger history', async () => {
		api.financeLedger.mockResolvedValue({
			entries: [{ ...incomeEntry, accountId: 'acct-archived' }],
			nextCursor: ''
		});

		render(AccountsLedger, {
			props: { workspace: workspace({ expenseWrite: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		expect(await screen.findByText('Archived account')).toBeTruthy();
	});

	it('refuses an empty or invalid date before calling lumen', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ expenseWrite: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
		const dialog = screen.getByRole('dialog');

		const amount = within(dialog).getByLabelText('Amount') as HTMLInputElement;
		await fireEvent.input(amount, { target: { value: '150000' } });
		await fireEvent.blur(amount);
		const date = within(dialog).getByLabelText('Date') as HTMLInputElement;
		await fireEvent.input(date, { target: { value: '' } });

		await fireEvent.click(within(dialog).getByRole('button', { name: 'Record entry' }));

		expect(await within(dialog).findByText('Choose a valid date.')).toBeTruthy();
		expect(api.financeIncomeCreate).not.toHaveBeenCalled();
	});
});

describe('the ledger entry dialog seed', () => {
	function renderDialog(initialKind?: 'income' | 'transfer' | 'debt') {
		render(LedgerEntryDialog, {
			props: {
				open: true,
				workspace: workspace({ expenseWrite: true }),
				accounts: allAccounts,
				...(initialKind ? { initialKind } : {}),
				onSaved: () => {},
				onClose: () => {}
			}
		});
	}

	it('defaults to the income kind', async () => {
		renderDialog();
		const dialog = await screen.findByRole('dialog');
		const income = within(dialog).getByRole('button', { name: 'Income' });
		await waitFor(() => expect(income.getAttribute('aria-pressed')).toBe('true'));
	});

	it('seeds a transfer when asked', async () => {
		renderDialog('transfer');
		const dialog = await screen.findByRole('dialog');
		const transfer = within(dialog).getByRole('button', { name: 'Transfer' });
		await waitFor(() => expect(transfer.getAttribute('aria-pressed')).toBe('true'));
		expect(within(dialog).getByLabelText('To account')).toBeTruthy();
	});

	it('maps the debt seed onto the debt payment kind', async () => {
		renderDialog('debt');
		const dialog = await screen.findByRole('dialog');
		const debt = within(dialog).getByRole('button', { name: 'Debt payment' });
		await waitFor(() => expect(debt.getAttribute('aria-pressed')).toBe('true'));
		expect(within(dialog).getByLabelText('Liability account')).toBeTruthy();
		expect(within(dialog).getByLabelText('Interest amount')).toBeTruthy();
	});
});

describe('the accounts grouping and filter', () => {
	it('groups the ledger by account and clears the group to one flat list', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		expect(screen.getByText('Account · Main bank')).toBeTruthy();

		await fireEvent.click(screen.getByLabelText('Group ledger by'));
		const none = await screen.findByRole('option', { name: 'None' });
		await fireEvent.pointerDown(none);
		await fireEvent.pointerUp(none);
		await fireEvent.click(none);

		await waitFor(() => expect(screen.queryByText('Account · Main bank')).toBeNull());
		expect(screen.getByText(/one flat list across accounts/)).toBeTruthy();
	});

	it('filters the ledger from a card and restores it with Clear filter', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		await fireEvent.click(screen.getByRole('button', { name: 'Filter ledger by Main bank' }));
		expect(screen.getByText(/filtered/)).toBeTruthy();
		expect(screen.getByText('Monthly salary')).toBeTruthy();

		await fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
		await waitFor(() => expect(screen.queryByRole('button', { name: 'Clear filter' })).toBeNull());
	});
});

describe('the accounts breakpoint and ledger columns', () => {
	it('keeps the ledger reachable at 1024 and a card click opens it', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		const tabs = screen.getByRole('tablist', { name: 'Accounts and ledger' });
		expect(tabs.className).toContain('xl:hidden');
		expect(tabs.className).not.toContain('lg:hidden');

		await fireEvent.click(screen.getByRole('tab', { name: 'Ledger' }));
		expect(document.querySelector('#ledger-panel')?.getAttribute('role')).toBe('tabpanel');
		expect(document.querySelector('#accounts-panel')?.getAttribute('role')).toBeNull();

		await fireEvent.click(screen.getByRole('tab', { name: 'Accounts' }));
		await fireEvent.click(screen.getByText('Main bank'));
		expect(document.querySelector('#ledger-panel')?.getAttribute('role')).toBe('tabpanel');
		expect(screen.getByText(/one account selected/)).toBeTruthy();
	});

	it('uses one column model and does not advertise a Balance cell', async () => {
		render(AccountsLedger, {
			props: { workspace: workspace({ workspaceManage: true }) }
		});

		await screen.findByText('Main bank');
		expect(screen.queryByText('Balance')).toBeNull();
		const header = screen.getByText('Description').parentElement;
		expect(header?.className).toContain('lg:grid-cols-[64px_minmax(0,1fr)_140px_100px]');
		const row = document.querySelector('#ledger-panel li');
		expect(row?.className).toContain('lg:grid-cols-[64px_minmax(0,1fr)_140px_100px]');
		expect(row?.querySelectorAll(':scope > span')).toHaveLength(4);
	});
});
