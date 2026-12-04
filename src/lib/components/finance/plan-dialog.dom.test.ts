// The plan dialogs are the frame's two doors: New plan (schedule, copy mode,
// funding target) and Plan settings (plan name, copy/target, the selected
// period's income, the category catalog). The assertions pin the fields the
// frames show and the writes each door performs.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	FinanceCategory,
	FinancePeriod,
	FinancePlan,
	FinanceWorkspace
} from '#lib/api/types.ts';
import PlanDialog from './PlanDialog.svelte';

const api = vi.hoisted(() => ({
	financeCategories: vi.fn(),
	financePeriods: vi.fn(),
	financePlanCreate: vi.fn(),
	financePlanUpdate: vi.fn(),
	financePlanGet: vi.fn(),
	financePlanArchive: vi.fn(),
	financeCategoryCreate: vi.fn(),
	financeCategoryUpdate: vi.fn(),
	financeCategoryArchive: vi.fn(),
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

function workspace(): FinanceWorkspace {
	return {
		id: 'ws-1',
		name: 'Family',
		defaultCurrency: 'IDR',
		timezone: 'Asia/Jakarta',
		role: 'admin',
		version: 1,
		createdAt: '2026-01-01T00:00:00Z',
		archivedAt: null,
		permissions: {
			read: true,
			workspaceRead: true,
			planRead: true,
			expenseRead: true,
			analysisRead: true,
			contributionRead: false,
			planWrite: true,
			budgetWrite: true,
			expenseWrite: true,
			contributionWrite: false,
			workspaceManage: true
		}
	};
}

const plan: FinancePlan = {
	id: 'plan-1',
	workspaceId: 'ws-1',
	name: 'Family Monthly',
	scheduleType: 'recurring',
	recurrence: 'monthly',
	startsOn: '2026-09-01',
	endsOn: '2027-12-31',
	currency: 'IDR',
	budgetCopyMode: 'recurring_only',
	targetMinor: 15_000_000,
	targetDate: '2026-12-31',
	status: 'active',
	version: 2,
	createdAt: '2026-01-01T00:00:00Z'
};

const period: FinancePeriod = {
	id: 'per-1',
	planId: plan.id,
	startsOn: '2026-09-01',
	endsOn: '2026-09-30',
	plannedIncomeMinor: 2_400_000,
	version: 3,
	status: 'past'
};

const categories: FinanceCategory[] = [
	{
		id: 'cat-1',
		planId: plan.id,
		name: 'Groceries',
		icon: 'cart',
		color: '#7C3AED',
		recurring: true,
		sortOrder: 0,
		version: 1
	},
	{
		id: 'cat-2',
		planId: plan.id,
		name: 'Transport',
		icon: 'bus',
		color: '#0D9488',
		recurring: true,
		sortOrder: 1,
		version: 1
	}
];

beforeEach(() => {
	for (const fn of Object.values(api)) fn.mockReset();
	api.financeCategories.mockResolvedValue(categories);
	api.financePeriods.mockResolvedValue([period]);
	api.financePlanCreate.mockResolvedValue({ ...plan, id: 'plan-2', name: 'Vacation 2027' });
	api.financePlanUpdate.mockResolvedValue({ ...plan, version: 3 });
});

function renderNewPlan() {
	render(PlanDialog, {
		props: {
			open: true,
			workspace: workspace(),
			plan: null,
			period,
			onSaved: vi.fn(),
			onClose: vi.fn()
		}
	});
}

function renderSettings() {
	render(PlanDialog, {
		props: {
			open: true,
			workspace: workspace(),
			plan,
			period,
			onSaved: vi.fn(),
			onClose: vi.fn()
		}
	});
}

describe('the New plan dialog', () => {
	it('lays out the frame schedule, copy mode and funding target', async () => {
		renderNewPlan();

		expect(await screen.findByRole('heading', { name: 'New plan' })).toBeTruthy();
		expect(screen.getByText('A period, a schedule, and the lines inside it.')).toBeTruthy();
		expect(screen.getByRole('group', { name: 'Plan schedule' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Recurring' }).getAttribute('aria-pressed')).toBe(
			'true'
		);
		expect(screen.getByLabelText('Recurrence')).toBeTruthy();
		expect(screen.getByLabelText('Starts on')).toBeTruthy();
		expect(screen.getByLabelText('Ends on')).toBeTruthy();
		expect(screen.getByLabelText('Budget copy mode')).toBeTruthy();
		expect(screen.getByText('Funding target')).toBeTruthy();
		expect(screen.getByLabelText('Target amount')).toBeTruthy();
		expect(
			screen.getByText('leave both blank to skip the target; the budget still works without one.')
		).toBeTruthy();
		expect(screen.getByText('the first period is created on save')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
	});

	it('creates a recurring plan with its optional end and funding target', async () => {
		renderNewPlan();
		await screen.findByRole('heading', { name: 'New plan' });

		await fireEvent.input(screen.getByPlaceholderText(/Family monthly/), {
			target: { value: 'Vacation 2027' }
		});
		await fireEvent.input(screen.getByLabelText('Starts on'), { target: { value: '2027-01-01' } });
		await fireEvent.input(screen.getByLabelText('Ends on'), { target: { value: '2027-12-31' } });

		const target = screen.getByLabelText('Target amount') as HTMLInputElement;
		await fireEvent.focus(target);
		await fireEvent.input(target, { target: { value: '2000000' } });
		await fireEvent.change(target);
		await fireEvent.input(screen.getByLabelText('Target date'), {
			target: { value: '2027-12-31' }
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
		await waitFor(() => expect(api.financePlanCreate).toHaveBeenCalledTimes(1));
		expect(api.financePlanCreate).toHaveBeenCalledWith(
			'ws-1',
			expect.objectContaining({
				name: 'Vacation 2027',
				scheduleType: 'recurring',
				recurrence: 'monthly',
				startsOn: '2027-01-01',
				endsOn: '2027-12-31',
				targetMinor: 2_000_000,
				targetDate: '2027-12-31'
			})
		);
	});
});

describe('the Plan settings dialog', () => {
	it('matches the frame: plan fields, period income and the category catalog', async () => {
		renderSettings();

		expect(await screen.findByRole('heading', { name: 'Plan settings' })).toBeTruthy();
		expect(screen.getByText('Family Monthly · Sep 2026')).toBeTruthy();
		expect(screen.getByLabelText('Budget copy mode').textContent).toContain('Recurring only');
		expect((screen.getByLabelText('Target amount') as HTMLInputElement).value).toBe('15.000.000');
		expect(screen.getByLabelText(/Target date/)).toBeTruthy();

		expect(await screen.findByText('This period ·')).toBeTruthy();
		expect(screen.getByText('Planned income')).toBeTruthy();
		expect(screen.getByLabelText('Amount (IDR)')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Save income' })).toBeTruthy();
		expect(screen.getByText('period only')).toBeTruthy();

		expect(await screen.findByText('2 categories · add, rename, remove')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Rename Groceries' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Archive Groceries' })).toBeTruthy();
		expect(screen.getByPlaceholderText('New category…')).toBeTruthy();
		expect(screen.getByText('Add')).toBeTruthy();
		expect(
			screen.getByText(
				'categories group budget lines; sub-item budgets live on the budget surface.'
			)
		).toBeTruthy();
		expect(screen.getByText('category edits save immediately')).toBeTruthy();
	});

	it('keeps archive reachable from the header without crowding the footer', async () => {
		renderSettings();
		await fireEvent.click(await screen.findByRole('button', { name: 'Archive plan' }));
		expect(await screen.findByText('Archive Family Monthly?')).toBeTruthy();
	});

	it('saves plan fields with the versioned patch', async () => {
		renderSettings();
		const name = (await screen.findByPlaceholderText(/Family monthly/)) as HTMLInputElement;
		await waitFor(() => expect(name.value).toBe('Family Monthly'));
		await fireEvent.input(name, { target: { value: 'Family Monthly 2027' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));

		await waitFor(() => expect(api.financePlanUpdate).toHaveBeenCalledTimes(1));
		expect(api.financePlanUpdate).toHaveBeenCalledWith(
			'plan-1',
			expect.objectContaining({
				name: 'Family Monthly 2027',
				budgetCopyMode: 'recurring_only',
				targetMinor: 15_000_000,
				targetDate: '2026-12-31'
			}),
			2
		);
	});
});
