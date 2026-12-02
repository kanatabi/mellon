import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import FinanceTabs from './FinanceTabs.svelte';
import { FINANCE_VIEWS } from '#lib/finance/views.ts';

describe('FinanceTabs', () => {
	it('renders every readable view as a tab in model order', () => {
		render(FinanceTabs, {
			items: FINANCE_VIEWS,
			active: 'overview',
			onSelect: vi.fn()
		});

		expect(screen.getByRole('navigation', { name: 'Finance views' })).toBeTruthy();
		const strip = screen.getByRole('navigation', { name: 'Finance views' });
		const labels = [...strip.querySelectorAll('button')].map((tab) => tab.textContent?.trim());
		expect(labels).toEqual(FINANCE_VIEWS.map((view) => view.label));
		for (const view of FINANCE_VIEWS) {
			expect(screen.getByRole('button', { name: view.label })).toBeTruthy();
		}
	});

	it('marks only the active view and moves the underline with it', async () => {
		const onSelect = vi.fn();
		render(FinanceTabs, {
			items: FINANCE_VIEWS,
			active: 'budget',
			onSelect
		});

		const active = screen.getByRole('button', { name: 'Budget' });
		expect(active.getAttribute('aria-current')).toBe('page');
		expect(active.textContent?.trim()).toBe('Budget');

		const idle = screen.getByRole('button', { name: 'Overview' });
		expect(idle.getAttribute('aria-current')).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Accounts' }));
		expect(onSelect).toHaveBeenCalledWith('accounts');
	});

	it('uses a 40px visible tab inside a 44px hit frame and scrolls the strip', () => {
		render(FinanceTabs, {
			items: FINANCE_VIEWS,
			active: 'settings',
			onSelect: vi.fn()
		});

		const strip = screen.getByRole('navigation', { name: 'Finance views' });
		expect(strip.className).toContain('overflow-x-auto');
		expect(strip.className).toContain('min-w-0');
		expect(strip.className).toContain('[scrollbar-width:none]');

		const tab = screen.getByRole('button', { name: 'Settings' });
		expect(tab.className).toContain('h-11');
		const visible = tab.firstElementChild as HTMLElement;
		expect(visible.className).toContain('h-10');
		expect(visible.className).toContain('border-b-2');
		expect(visible.className).toContain('border-foreground');
	});
});
