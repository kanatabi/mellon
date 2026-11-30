import { fireEvent, render, screen } from '@testing-library/svelte';
import { ChartPie, LayoutDashboard, Receipt, Wallet } from 'lucide-svelte';
import { describe, expect, it, vi } from 'vitest';
import AppTabBar from './AppTabBar.svelte';

const items = [
	{ id: 'overview', label: 'Overview', icon: LayoutDashboard },
	{ id: 'budget', label: 'Budget', icon: Wallet },
	{ id: 'expenses', label: 'Expenses', icon: Receipt },
	{ id: 'analysis', label: 'Analysis', icon: ChartPie }
];

describe('AppTabBar', () => {
	it('renders a floating dock with the workspace avatar as its left cap', async () => {
		const onSelect = vi.fn();
		const onWorkspace = vi.fn();
		const onFab = vi.fn();
		render(AppTabBar, {
			items,
			active: 'budget',
			onSelect,
			onWorkspace,
			workspaceLabel: 'Family',
			workspaceInitials: 'FA',
			fabLabel: 'Create',
			onFab
		});

		const nav = screen.getByRole('navigation', { name: 'App sections' });
		expect(nav.className).toContain('lg:hidden');
		expect(nav.className).toContain('env(safe-area-inset-bottom)');

		const dock = nav.querySelector('[data-dock]') as HTMLElement;
		expect(dock.className).toContain('rounded-3xl');
		expect(dock.className).toContain('bg-card/95');
		expect(dock.className).toContain('backdrop-blur');
		expect(dock.querySelector('[data-dock-divider]')).toBeTruthy();

		const avatar = screen.getByRole('button', { name: 'Workspace: Family' });
		expect(avatar.textContent?.trim()).toBe('FA');
		expect(dock.firstElementChild).toBe(avatar);
		await fireEvent.click(avatar);
		expect(onWorkspace).toHaveBeenCalled();

		// Icon-only: the label is the accessible name, not visible text.
		expect(screen.queryByText('Budget')).toBeNull();
		expect(screen.getByRole('button', { name: 'Budget' }).getAttribute('aria-current')).toBe(
			'page'
		);
	});

	it('slides the active pill to the active icon slot', () => {
		render(AppTabBar, {
			items,
			active: 'expenses',
			onSelect: vi.fn(),
			workspaceInitials: 'FA',
			onWorkspace: vi.fn()
		});
		const pill = document.querySelector('[data-active-pill]') as HTMLElement;
		expect(pill.style.transform).toBe('translateX(200%)');
		expect(pill.className).toContain('transition-transform');
		expect(pill.className).toContain('motion-reduce:transition-none');

		const activeTab = screen.getByRole('button', { name: 'Expenses' });
		expect(activeTab.className).toContain('scale-110');
		expect(activeTab.querySelector('[data-active-dot]')?.className).toContain('bg-brand');
		const idleDot = screen
			.getByRole('button', { name: 'Overview' })
			.querySelector('[data-active-dot]');
		expect(idleDot?.className).toContain('bg-transparent');
	});

	it('keeps the FAB outside the dock, centered and clear of the icon slots', async () => {
		const onFab = vi.fn();
		const onSelect = vi.fn();
		render(AppTabBar, {
			items,
			active: 'overview',
			onSelect,
			fabLabel: 'Create',
			onFab
		});

		const fab = screen.getByRole('button', { name: 'Create' });
		expect(fab.hasAttribute('data-fab')).toBe(true);
		expect(fab.closest('[data-dock]')).toBeNull();
		expect(fab.className).toContain('rounded-full');
		expect(fab.className).not.toContain('-translate-y-1');
		expect(fab.className).toContain('size-12');

		await fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
		expect(onSelect).toHaveBeenCalledWith('expenses');
		await fireEvent.click(fab);
		expect(onFab).toHaveBeenCalled();
	});

	it('paints no active pill or active styling when the view has no dock slot', () => {
		render(AppTabBar, {
			items,
			active: 'settings',
			onSelect: vi.fn(),
			workspaceInitials: 'FA',
			onWorkspace: vi.fn()
		});
		expect(document.querySelector('[data-active-pill]')).toBeNull();
		for (const item of items) {
			const tab = screen.getByRole('button', { name: item.label });
			expect(tab.getAttribute('aria-current')).toBeNull();
			expect(tab.className).not.toContain('scale-110');
			expect(tab.className).not.toContain('text-brand');
			expect(tab.querySelector('[data-active-dot]')?.className).toContain('bg-transparent');
		}
	});

	it('keeps the avatar opener when there are no readable destinations', async () => {
		const onWorkspace = vi.fn();
		render(AppTabBar, {
			items: [],
			active: 'settings',
			onSelect: vi.fn(),
			workspaceLabel: 'No reads',
			workspaceInitials: 'NO',
			onWorkspace
		});
		const avatar = screen.getByRole('button', { name: 'Workspace: No reads' });
		await fireEvent.click(avatar);
		expect(onWorkspace).toHaveBeenCalled();
		expect(document.querySelector('[data-active-pill]')).toBeNull();
		expect(document.querySelector('[data-dock-divider]')).toBeNull();
		expect(document.querySelector('[data-fab]')).toBeNull();
	});

	it('omits the avatar cap and FAB when the page has neither', () => {
		render(AppTabBar, {
			items: [{ id: 'overview', label: 'Overview', icon: Wallet }],
			active: 'overview',
			onSelect: vi.fn()
		});
		expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
		expect(screen.queryByRole('button', { name: /^Workspace:/ })).toBeNull();
		expect(document.querySelector('[data-dock-divider]')).toBeNull();
	});
});
