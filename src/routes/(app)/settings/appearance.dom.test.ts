// The appearance section: the current theme's specimen beside the grouped
// library, with the mode control in the header. Mechanics (one setTheme write
// path, custom themes in localStorage) stay behind the same controls.
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import AppearancePage from './appearance/+page.svelte';

beforeEach(() => {
	localStorage.clear();
	page.url = new URL('http://localhost/settings/appearance');
	(page as unknown as { data: unknown }).data = {
		principal: { scopes: ['content:manage', 'users:manage'] }
	};
});

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown }).data = {};
});

describe('appearance', () => {
	it('shows the worn theme specimen beside the library', () => {
		const { getByRole, getByText } = render(AppearancePage);

		expect(getByRole('heading', { name: 'Appearance' })).toBeTruthy();
		expect(getByText('Current theme')).toBeTruthy();
		expect(getByText('Worn')).toBeTruthy();
		expect(getByText('Theme library')).toBeTruthy();
		expect(getByText(/Your themes · 0/)).toBeTruthy();
		expect(getByText(/No custom themes yet/)).toBeTruthy();
	});

	it('groups the library by family and keeps the create/import doors', () => {
		const { getByText, getByRole } = render(AppearancePage);

		expect(getByText(/^Portal · 2 themes$/)).toBeTruthy();
		expect(getByText(/^Catppuccin · 1 theme$/)).toBeTruthy();
		expect(getByText(/^AnuPpuccin · 24 themes$/)).toBeTruthy();
		expect(getByRole('button', { name: /New theme/ })).toBeTruthy();
		expect(getByRole('button', { name: /Import/ })).toBeTruthy();
	});

	it('lays the library out 1/2/3 columns for phone/tablet/desktop', () => {
		const { container } = render(AppearancePage);
		const grids = [...container.querySelectorAll<HTMLElement>('[data-slot="theme-grid"]')];

		// one grid per rendered family (the custom group is empty in a fresh browser)
		expect(grids.length).toBeGreaterThanOrEqual(3);
		for (const grid of grids) {
			const classes = grid.className.split(/\s+/);
			expect(classes).toContain('grid-cols-1');
			expect(classes).toContain('sm:grid-cols-2');
			expect(classes).toContain('xl:grid-cols-3');
			// no fixed card width and no competing base track count
			expect(classes).not.toContain('grid-cols-2');
			expect(classes).not.toContain('grid-cols-3');
		}
	});

	it('gives New theme and Import the same frame height at every width', () => {
		const { getByRole } = render(AppearancePage);
		const neu = getByRole('button', { name: /New theme/ });
		const imp = getByRole('button', { name: /Import/ });

		for (const button of [neu, imp]) {
			expect(button.className).toContain('h-9');
			expect(button.className).toContain('max-lg:h-10');
			// the variants' own heights must not survive the merge
			expect(button.className).not.toContain('h-auto');
			expect(button.className).not.toContain('h-8');
		}
	});

	it('splits the specimen and library to the frame proportions', () => {
		const { container } = render(AppearancePage);
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');

		expect(columns).toBeTruthy();
		expect(columns!.className).toContain('lg:grid-cols-[minmax(0,0.53fr)_minmax(0,1fr)]');
	});

	it('keeps the header mode control wired to the shared segmented', async () => {
		const { getByRole } = render(AppearancePage);
		const mode = getByRole('radiogroup', { name: 'Mode' });
		const dark = within(mode).getByRole('radio', { name: /Dark/ });

		await fireEvent.click(dark);

		expect(dark.getAttribute('aria-checked')).toBe('true');
	});
});
