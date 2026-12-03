// The Settings frame: the workspace patch, the roster role control and the
// invite dialog's role choice all sit on the real Finance page. The page is
// mounted through the shared fixture so the header, top strip and view routing
// stay part of the assertion surface.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import Fixture from './finance-page-fixture.svelte';

const api = vi.hoisted(() => ({
	financeOverview: vi.fn(),
	financePlans: vi.fn(),
	financePeriods: vi.fn(),
	financeCategories: vi.fn(),
	financeBudget: vi.fn(),
	financeExpenses: vi.fn(),
	financeAccounts: vi.fn(),
	financeLedger: vi.fn(),
	financeMembers: vi.fn(),
	financeWorkspaceUpdate: vi.fn(),
	financeInviteCreate: vi.fn(),
	financePeople: vi.fn()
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

const plan = {
	id: 'plan-1',
	workspaceId: 'w-family',
	name: 'Family Monthly',
	scheduleType: 'recurring',
	recurrence: 'monthly',
	startsOn: '2026-09-01',
	endsOn: null,
	currency: 'IDR',
	budgetCopyMode: 'none',
	targetMinor: null,
	targetDate: null,
	status: 'active',
	version: 1,
	createdAt: '2026-01-01T00:00:00Z'
};

const member = {
	userId: 'u-me',
	username: 'gofar',
	name: 'Gofar',
	role: 'admin',
	invitedBy: null,
	joinedAt: '2026-01-01T00:00:00Z'
};

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	api.financeOverview.mockResolvedValue({ month: '2026-12', plans: [] });
	api.financePlans.mockResolvedValue([plan]);
	api.financePeriods.mockResolvedValue([]);
	api.financeCategories.mockResolvedValue([]);
	api.financeBudget.mockResolvedValue(null);
	api.financeExpenses.mockResolvedValue({ expenses: [], nextCursor: '' });
	api.financeAccounts.mockResolvedValue([]);
	api.financeLedger.mockResolvedValue({ entries: [], nextCursor: '' });
	api.financeMembers.mockResolvedValue([member]);
	api.financePeople.mockResolvedValue([]);
	api.financeWorkspaceUpdate.mockResolvedValue({});
	api.financeInviteCreate.mockResolvedValue({});
	page.url = new URL('http://localhost/finance?view=settings');
});

afterEach(() => {
	page.url = new URL('http://localhost/');
});

function renderSettings() {
	render(Fixture, {
		workspaceRead: true,
		workspaceManage: true,
		planRead: true,
		planWrite: true
	});
}

describe('the Finance settings frame', () => {
	it('patches the workspace with its current version', async () => {
		renderSettings();
		const name = (await screen.findByLabelText('Name')) as HTMLInputElement;
		await waitFor(() => expect(name.value).toBe('Family'));

		await fireEvent.input(name, { target: { value: 'Family 2027' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save workspace' }));

		await waitFor(() =>
			expect(api.financeWorkspaceUpdate).toHaveBeenCalledWith(
				'w-family',
				{ name: 'Family 2027', defaultCurrency: 'IDR', timezone: 'Asia/Jakarta' },
				1
			)
		);
	});

	it('sends the chosen invite role instead of always member', async () => {
		renderSettings();
		await screen.findByText('Invite someone');

		await fireEvent.click(screen.getByRole('radio', { name: /Admin/ }));
		const username = screen.getByLabelText('Username or display name');
		await fireEvent.input(username, { target: { value: '@rina' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));

		await waitFor(() =>
			expect(api.financeInviteCreate).toHaveBeenCalledWith('w-family', '@rina', 'admin')
		);
	});

	it('keeps archive behind the confirm dialog', async () => {
		renderSettings();
		await screen.findByRole('button', { name: 'Archive this workspace' });
		await fireEvent.click(screen.getByRole('button', { name: 'Archive this workspace' }));
		expect(await screen.findByText('Archive Family?')).toBeTruthy();
	});
});
