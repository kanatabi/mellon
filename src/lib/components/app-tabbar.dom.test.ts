import { fireEvent, render, screen } from '@testing-library/svelte';
import { ChartPie, LayoutDashboard, Receipt, Settings, Wallet } from 'lucide-svelte';
import { describe, expect, it, vi } from 'vitest';
import AppTabBar from './AppTabBar.svelte';

describe('AppTabBar', () => {
	it('renders five icon-only tabs with accessible labels and a centered FAB', async () => {
		const onSelect = vi.fn();
		const onFab = vi.fn();
		render(AppTabBar, {
			items: [
				{ id: 'overview', label: 'Overview', icon: LayoutDashboard },
				{ id: 'budget', label: 'Budget', icon: Wallet },
				{ id: 'expenses', label: 'Expenses', icon: Receipt },
				{ id: 'analysis', label: 'Analysis', icon: ChartPie },
				{ id: 'settings', label: 'Settings', icon: Settings }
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
		// The top band keeps the 20px icons clear of the 48px FAB.
		const grid = nav.querySelector('.grid');
		expect(grid?.className).toContain('pt-6');
		// Icon-only: the label is the accessible name, not visible text.
		expect(screen.queryByText('Budget')).toBeNull();
		const activeTab = screen.getByRole('button', { name: 'Budget' });
		expect(activeTab.getAttribute('aria-current')).toBe('page');
		// Non-color cue: the active tab grows a brand dot under its icon.
		const activeDot = activeTab.querySelector('[data-active-dot]');
		expect(activeDot?.className).toContain('bg-brand');
		const idleDot = screen
			.getByRole('button', { name: 'Overview' })
			.querySelector('[data-active-dot]');
		expect(idleDot?.className).toContain('bg-transparent');
		await fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
		expect(onSelect).toHaveBeenCalledWith('expenses');
		const fab = screen.getByRole('button', { name: 'Add expense' });
		expect(fab.className).toContain('left-1/2');
		expect(fab.className).toContain('-translate-x-1/2');
		expect(fab.className).not.toContain('right-3');
		await fireEvent.click(fab);
		expect(onFab).toHaveBeenCalled();
	});

	it('omits the FAB when there is no writable action', () => {
		render(AppTabBar, {
			items: [{ id: 'overview', label: 'Overview', icon: Wallet }],
			active: 'overview',
			onSelect: vi.fn()
		});
		expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
	});
});
