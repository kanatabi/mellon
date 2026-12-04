// The Settings frame: the workspace patch, the roster role control and the
// invite dialog's role choice all sit on the real Finance page. The page is
// mounted through the shared fixture so the header, top strip and view routing
// stay part of the assertion surface.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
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
	api.financeInviteCreate.mockResolvedValue({
		id: 'i-1',
		workspaceId: 'w-family',
		role: 'admin',
		createdAt: '2026-12-04T09:00:00Z'
	});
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
		await screen.findByText('Invite by username');

		const role = screen.getByLabelText('Invite role');
		await fireEvent.click(role);
		const admin = await screen.findByRole('option', { name: 'Admin' });
		await fireEvent.pointerDown(admin);
		await fireEvent.pointerUp(admin);
		await fireEvent.click(admin);
		await waitFor(() => expect(role.textContent).toContain('Admin'));

		const username = screen.getByLabelText('Invite by username');
		await fireEvent.input(username, { target: { value: '@rina' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));

		await waitFor(() =>
			expect(api.financeInviteCreate).toHaveBeenCalledWith('w-family', '@rina', 'admin')
		);
		// the frame's pending row appears with its resend/revoke doors
		expect(await screen.findByText('@rina')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Resend' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Revoke' })).toBeTruthy();
	});

	it('keeps archive behind the confirm dialog', async () => {
		renderSettings();
		await screen.findByRole('button', { name: 'Archive this workspace' });
		await fireEvent.click(screen.getByRole('button', { name: 'Archive this workspace' }));
		expect(await screen.findByText('Archive Family?')).toBeTruthy();
	});
});

describe('the settings sections', () => {
	it('matches the frame cards, captions and rows', async () => {
		renderSettings();
		await screen.findByText('@gofar');
		await screen.findByText('Family Monthly');

		const membersCard = screen.getByRole('region', { name: 'Members' });
		expect(
			within(membersCard).getByText('1 person · roles decide what each member can change')
		).toBeTruthy();
		expect(within(membersCard).getByText('admin · member')).toBeTruthy();
		expect(within(membersCard).getByText('@gofar')).toBeTruthy();
		// The invite row lives inside the members card, as the frame draws it.
		expect(within(membersCard).getByText('Invite by username')).toBeTruthy();
		expect(within(membersCard).getByLabelText('Invite role')).toBeTruthy();
		expect(within(membersCard).getByRole('button', { name: 'Send invite' })).toBeTruthy();
		expect(screen.queryByText('Invite someone')).toBeNull();

		const workspaceCard = screen.getByRole('region', { name: 'Workspace' });
		expect(within(workspaceCard).getByText('Visible to every member')).toBeTruthy();

		const plansCard = screen.getByRole('region', { name: 'Plans' });
		expect(within(plansCard).getByText('Family Monthly')).toBeTruthy();
		expect(within(plansCard).getByText('active')).toBeTruthy();
	});

	it('marks the archive card and keeps its danger action', async () => {
		renderSettings();
		const archiveCard = await screen.findByRole('region', { name: 'Archive this workspace' });
		expect(archiveCard.className).toContain('border-danger/40');
		const action = within(archiveCard).getByRole('button', { name: 'Archive this workspace' });
		expect(action.className).toContain('w-full');
		expect(action.className).toContain('text-danger');
	});

	it('exposes the last admin role as a locked control', async () => {
		renderSettings();
		const membersCard = await screen.findByRole('region', { name: 'Members' });
		const lock = within(membersCard).getByLabelText('Role for Gofar: Admin');
		expect(lock.textContent).toContain('Admin');
		expect(lock.querySelector('svg')).toBeTruthy();
	});

	it('disables member removal for the last admin with the reason', async () => {
		renderSettings();
		await screen.findByRole('region', { name: 'Members' });
		await fireEvent.click(screen.getByRole('button', { name: 'Actions for Gofar' }));

		const item = await screen.findByRole('menuitem', { name: 'Remove member' });
		expect(
			item.getAttribute('aria-disabled') === 'true' || item.hasAttribute('data-disabled')
		).toBe(true);
		expect(screen.getByText('A workspace needs at least one admin.')).toBeTruthy();

		await fireEvent.click(item);
		expect(screen.queryByText('Remove Gofar?')).toBeNull();
	});
});
