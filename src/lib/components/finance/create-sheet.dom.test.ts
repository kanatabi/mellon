import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CreateSheet from './CreateSheet.svelte';

function renderSheet(canExpense = true) {
	const onExpense = vi.fn();
	const onLedger = vi.fn();
	const onClose = vi.fn();
	render(CreateSheet, {
		props: {
			open: true,
			workspace: 'Family',
			canExpense,
			onExpense,
			onLedger,
			onClose
		}
	});
	return { onExpense, onLedger, onClose };
}

describe('CreateSheet', () => {
	it('scopes the sheet to the current workspace and offers the two create doors', () => {
		renderSheet();
		expect(screen.getByRole('heading', { name: 'Create' })).toBeTruthy();
		expect(screen.getByText(/Add a record to/)).toBeTruthy();
		expect(screen.getByText('Family')).toBeTruthy();

		const expense = document.querySelector('[data-create-tile="expense"]') as HTMLElement;
		const ledger = document.querySelector('[data-create-tile="ledger"]') as HTMLElement;
		expect(expense.className).toContain('animate-in');
		expect(expense.style.animationDelay).toBe('0ms');
		expect(ledger.style.animationDelay).toBe('60ms');
		expect(expense.className).toContain('motion-reduce:animate-none');

		// The sheet is create-only: Settings must not leak in as an action.
		expect(screen.queryByText(/settings/i)).toBeNull();
	});

	it('opens the expense flow and the ledger from their tiles', async () => {
		const { onExpense, onLedger } = renderSheet();
		await fireEvent.click(screen.getByRole('button', { name: /Add expense/ }));
		expect(onExpense).toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: /Accounts & ledger/ }));
		expect(onLedger).toHaveBeenCalled();
	});

	it('hides the expense tile when the member cannot write expenses', () => {
		renderSheet(false);
		expect(document.querySelector('[data-create-tile="expense"]')).toBeNull();
		expect(document.querySelector('[data-create-tile="ledger"]')).toBeTruthy();
	});
});
