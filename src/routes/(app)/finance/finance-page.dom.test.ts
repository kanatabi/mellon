// The Finance FAB gate at the component level (review round 2): the dock
// action is the page's own Add expense. With expenseWrite AND a readable
// Expenses view it opens the real expense sheet; without either the FAB is
// absent. No source greps decide this — the page, dialog and dock mount.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import Fixture from './finance-page-fixture.svelte';

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		status = 0;
	}
	return {
		ApiError,
		errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
		client: {
			financeOverview: vi.fn(async () => ({ month: '2026-12' })),
			financeExpenses: vi.fn(async () => ({ expenses: [], nextCursor: '' })),
			financePlans: vi.fn(async () => []),
			financeAccounts: vi.fn(async () => []),
			financeCategories: vi.fn(async () => []),
			financePeriods: vi.fn(async () => []),
			financeBudget: vi.fn(async () => null)
		}
	};
});

const fab = () => document.querySelector<HTMLElement>('[data-dock-fab]');

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('the Finance title (page-title scale)', () => {
	it('is Inter at the page-title scale, never the Fraunces brand face', () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { expenseWrite: true, expenseRead: true });

		const title = screen.getByRole('heading', { level: 1 });
		expect(title.textContent).toContain('Finance');
		// phone ~20px (text-xl), desktop 24px (lg:text-2xl); the 30px legacy
		// exception and font-brand are gone (DESIGN.md §11.2).
		expect(title.className).toContain('text-xl');
		expect(title.className).toContain('lg:text-2xl');
		expect(title.className).not.toContain('font-brand');
		expect(title.className).not.toContain('30px');
	});

	it('keeps the workspace crumb out of the page header (the topbar owns it)', () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { expenseWrite: true, expenseRead: true });

		// the frames show no in-page `Finance / Family` line; the workspace is
		// named by the topbar trail and the subtitle, never repeated as a crumb
		expect(screen.queryByText(/^Finance\s*\/\s*Family$/)).toBeNull();
		const heading = screen.getByRole('heading', { level: 1 });
		expect(heading.previousElementSibling).toBeNull();
	});
});

describe('the Finance Add expense FAB', () => {
	it('opens the real expense sheet when expenseWrite and the view are available', async () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { expenseWrite: true, expenseRead: true });

		await waitFor(() => expect(fab()).toBeTruthy());
		expect(fab()?.getAttribute('aria-label')).toBe('Add expense');
		// the FAB is an action beside the dock, not a navigation slot
		expect(fab()?.closest('nav')).toBeNull();

		await fireEvent.click(fab() as HTMLElement);
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('New expense')).toBeTruthy();
		// addExpense also moves the page onto the Expenses surface
		await waitFor(() => expect(document.querySelector('h2.sr-only')?.textContent).toBe('Expenses'));
	});

	it('is absent without expenseWrite', () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { expenseWrite: false, expenseRead: true });

		expect(fab()).toBeNull();
		expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
	});

	it('is absent when the Expenses view is not readable, even with write', () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { expenseWrite: true, expenseRead: false });

		expect(fab()).toBeNull();
	});
});
