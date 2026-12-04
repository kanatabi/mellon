// The appearance section: the current theme's specimen beside the grouped
// library, with the mode control in the header. Mechanics (one setTheme write
// path, custom themes in localStorage) stay behind the same controls.
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import { customThemes } from '#lib/custom-themes.svelte.ts';
import type { CustomTheme } from '#lib/custom-theme.ts';
import { PORTAL_THEME, type CoreTokens } from '#lib/theme-registry.ts';
import AppearancePage from './appearance/+page.svelte';

// A custom theme with a name long enough that any single-line header would
// crush it at the 3-up track width.
const longCustom: CustomTheme = {
	id: 'custom-a-very-long-custom-theme-name',
	name: 'A very long custom theme name that must stay readable',
	tokens: {
		light: PORTAL_THEME.preview.light as CoreTokens,
		dark: PORTAL_THEME.preview.dark as CoreTokens
	}
};

beforeEach(() => {
	localStorage.clear();
	customThemes.items = [];
	page.url = new URL('http://localhost/settings/appearance');
	(page as unknown as { data: unknown }).data = {
		principal: { scopes: ['content:manage', 'users:manage'] }
	};
});

afterEach(() => {
	customThemes.items = [];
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

	it('sizes the library tracks from the pane, not the viewport', () => {
		const { container } = render(AppearancePage);
		const grids = [...container.querySelectorAll<HTMLElement>('[data-slot="theme-grid"]')];

		// one grid per rendered family (the custom group is empty in a fresh browser)
		expect(grids.length).toBeGreaterThanOrEqual(3);
		for (const grid of grids) {
			const classes = grid.className.split(/\s+/);
			// auto-fit: 1 at phone, 2 at the 711px pane, 3 only when the pane
			// actually grows; the 17rem floor stops the 220px squeeze
			expect(classes).toContain('grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]');
			expect(classes).not.toContain('xl:grid-cols-3');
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

	it('splits the specimen and library to the frame proportions at xl only', () => {
		const { container } = render(AppearancePage);
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');
		const specimen = columns!.querySelector<HTMLElement>(':scope > [data-slot="section-card"]');

		expect(columns!.className).toContain('xl:grid-cols-[minmax(0,0.53fr)_minmax(0,1fr)]');
		// 1024 stays stacked: a sticky 796px specimen would hide the doors
		expect(columns!.className).not.toContain('lg:grid-cols');
		expect(specimen!.className).toContain('xl:sticky');
		expect(specimen!.className).not.toContain('lg:sticky');
	});

	it('gives the card name its own full-width line', () => {
		const { getByRole } = render(AppearancePage);
		const card = getByRole('button', { name: 'Theme Portal' });
		const header = card.querySelector<HTMLElement>('[data-slot="theme-card-header"]')!;
		const nameRow = card.querySelector<HTMLElement>('[data-slot="theme-card-name-row"]')!;
		const name = card.querySelector<HTMLElement>('[data-slot="theme-card-name"]')!;
		const controls = card.querySelector<HTMLElement>('[data-slot="theme-card-controls"]')!;

		expect(header.className).toContain('flex-col');
		expect(nameRow.className).toContain('w-full');
		expect(nameRow.nextElementSibling).toBe(controls);
		expect(nameRow.querySelector('[role="radiogroup"]')).toBeNull();
		expect(controls.querySelector('[role="radiogroup"]')).toBeTruthy();
		// the name owns the whole first line and truncates only there
		expect(name.className).toContain('flex-1');
		expect(name.className).toContain('min-w-0');
		expect(name.className).toContain('truncate');
		for (const radio of within(controls).getAllByRole('radio')) {
			expect(radio.className).toContain('touch-target');
		}
	});

	it('keeps a long custom name clear of the lens and its four manage actions', () => {
		customThemes.items = [longCustom];
		const { getByRole } = render(AppearancePage);
		const card = getByRole('button', { name: `Theme ${longCustom.name}` });
		const nameRow = card.querySelector<HTMLElement>('[data-slot="theme-card-name-row"]')!;
		const name = card.querySelector<HTMLElement>('[data-slot="theme-card-name"]')!;
		const controls = card.querySelector<HTMLElement>('[data-slot="theme-card-controls"]')!;
		const actions = card.querySelector<HTMLElement>('[data-slot="theme-card-actions"]')!;

		expect(name.textContent?.trim()).toBe(longCustom.name);
		expect(nameRow.querySelectorAll('a, button')).toHaveLength(0);
		expect(actions.querySelectorAll('a, button')).toHaveLength(4);
		for (const action of actions.querySelectorAll<HTMLElement>('a, button')) {
			expect(action.className).toContain('touch-target');
		}
		// the controls row wraps the actions instead of crushing the name
		expect(controls.className).toContain('flex-wrap');
		expect(actions.className).toContain('ml-auto');
	});

	it('keeps the header mode control wired to the shared segmented', async () => {
		const { getByRole } = render(AppearancePage);
		const mode = getByRole('radiogroup', { name: 'Mode' });
		const dark = within(mode).getByRole('radio', { name: /Dark/ });

		await fireEvent.click(dark);

		expect(dark.getAttribute('aria-checked')).toBe('true');
	});
});
