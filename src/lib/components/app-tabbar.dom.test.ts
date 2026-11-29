import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AppTabBar from './AppTabBar.svelte';

describe('AppTabBar', () => {
	it('renders the labels, marks the active tab and fires the FAB', async () => {
		const onSelect = vi.fn();
		const onFab = vi.fn();
		render(AppTabBar, {
			items: [
				{ id: 'overview', label: 'Overview' },
				{ id: 'budget', label: 'Budget' },
				{ id: 'expenses', label: 'Expenses' }
			],
			active: 'budget',
			onSelect,
			fabLabel: 'Add expense',
			onFab
		});
		const nav = screen.getByRole('navigation', { name: 'App sections' });
		expect(nav).toBeTruthy();
		expect(nav.className).toContain('lg:hidden');
		expect(nav.className).toContain('env(safe-area-inset-bottom)');
		expect(screen.getByRole('button', { name: 'Budget' }).getAttribute('aria-current')).toBe(
			'page'
		);
		await fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
		expect(onSelect).toHaveBeenCalledWith('expenses');
		await fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
		expect(onFab).toHaveBeenCalled();
	});

	it('omits the FAB when there is no writable action', () => {
		render(AppTabBar, {
			items: [{ id: 'overview', label: 'Overview' }],
			active: 'overview',
			onSelect: vi.fn()
		});
		expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
	});
});
