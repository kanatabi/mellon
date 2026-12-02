// The More sheet (PLAN §5.8, DESIGN-PORTAL §5.2/§6.5): the mobile navigation
// surface. These tests mount the REAL (app) layout with the REAL destination
// table and force the below-lg branch, so grouping, scope gates and the live
// theme control are asserted on the shipping tree. The close/focus contract
// lives in layout-dock-sheet-focus.dom.test.ts.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import { setTheme, themeState } from '#lib/theme-state.svelte.ts';
import Fixture from './layout-toggle-fixture.svelte';

const originalMatchMedia = window.matchMedia;

beforeAll(() => {
	// IsMobile reads this at construction; report the phone/tablet band so
	// AppSidebar renders the More sheet the dock opens.
	window.matchMedia = ((query: string) =>
		({
			matches: query.includes('max-width: 1023px'),
			media: query,
			onchange: null,
			addEventListener: () => {},
			removeEventListener: () => {},
			addListener: () => {},
			removeListener: () => {},
			dispatchEvent: () => false
		}) as unknown as MediaQueryList) as typeof window.matchMedia;
});

afterAll(() => {
	window.matchMedia = originalMatchMedia;
});

beforeEach(() => {
	setTheme('portal', 'light');
});

afterEach(() => {
	page.url = new URL('http://localhost/');
});

async function settle() {
	await tick();
	await new Promise((resolve) => setTimeout(resolve, 400));
}

function row(dialog: HTMLElement, id: string): HTMLAnchorElement | null {
	return dialog.querySelector<HTMLAnchorElement>(`[data-more-row="${id}"]`);
}

async function openMore(scopes?: string[]) {
	const view = render(Fixture, scopes === undefined ? undefined : { scopes });
	const more = screen.getByRole('button', { name: 'More' });
	await fireEvent.click(more);
	await settle();
	return { ...view, more, dialog: screen.getByRole('dialog') as HTMLElement };
}

describe('the More sheet identity and anatomy', () => {
	it('is a real bottom sheet with the designed shape and no drag grabber', async () => {
		const { dialog } = await openMore();

		expect(dialog.hasAttribute('data-more-sheet')).toBe(true);
		expect(dialog.getAttribute('data-side')).toBe('bottom');
		expect(dialog.className).toContain('rounded-t-2xl');
		expect(dialog.className).toContain('bg-card');
		expect(dialog.className).toContain('max-h-[85svh]');
		expect(dialog.querySelector('[data-sheet-grabber]')).toBeNull();
		const overlay = document.querySelector('[data-slot="sheet-overlay"]');
		expect(overlay).toBeTruthy();
		expect(overlay?.getAttribute('data-variant')).toBe('scrim');

		// The max height is real: the body inside it scrolls, header pinned.
		const body = dialog.querySelector('.overflow-y-auto');
		expect(body).toBeTruthy();
		expect(body?.className).toContain('overscroll-contain');
		expect(body?.className).toContain('env(safe-area-inset-bottom)');

		// The old full-height left sidebar sheet must not be the mobile door.
		expect(dialog.querySelector('[data-slot="sidebar"]')).toBeNull();
		expect(within(dialog).queryByRole('button', { name: 'Collapse' })).toBeNull();
		expect(within(dialog).queryByRole('link', { name: 'mellon dashboard' })).toBeNull();
	});

	it('leads with the More title, subtitle and a 44px close control', async () => {
		const { dialog } = await openMore();

		expect(within(dialog).getByRole('heading', { name: 'More' })).toBeTruthy();
		expect(within(dialog).getByText('Everything else in the estate.')).toBeTruthy();

		const close = within(dialog).getByRole('button', { name: 'Close' });
		expect(close.className).toContain('size-11');
	});

	it('keeps every row at a 44px hit with an icon tile and a chevron', async () => {
		const { dialog } = await openMore();

		for (const id of ['go.photos', 'go.tags', 'go.vault', 'go.users']) {
			const el = row(dialog, id);
			expect(el, id).toBeTruthy();
			expect(el?.className).toContain('min-h-11');
			expect(el?.querySelector('svg')).toBeTruthy();
			expect(el?.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
		}
		expect(row(dialog, 'settings')?.className).toContain('min-h-14');
	});
});

describe('the More sheet content and order', () => {
	it('renders Content, Control plane and Admin in order', async () => {
		const { dialog } = await openMore();

		const groups = [...dialog.querySelectorAll('[data-more-group]')].map((el) =>
			el.getAttribute('data-more-group')
		);
		expect(groups).toEqual(['content', 'control-plane', 'admin']);
	});

	it('renders the exact row order from the destination table, with no dock duplicates', async () => {
		const { dialog } = await openMore();

		const rows = [...dialog.querySelectorAll('[data-more-row]')] as HTMLAnchorElement[];
		expect(rows.map((el) => el.getAttribute('data-more-row'))).toEqual([
			'go.photos',
			'go.tags',
			'go.vault',
			'go.users',
			'settings'
		]);
		expect(rows.map((el) => el.getAttribute('href'))).toEqual([
			'/photos',
			'/tags',
			'/configs',
			'/admin/users',
			'/settings'
		]);

		// The dock already owns these doors; the sheet must not repeat them.
		for (const [label, href] of [
			['Home', '/'],
			['Posts', '/posts'],
			['Finance', '/finance'],
			['Tasks', '/tasks']
		]) {
			expect(within(dialog).queryByRole('link', { name: label })).toBeNull();
			expect(dialog.querySelector(`a[href="${href}"]`)).toBeNull();
		}
	});

	it('shows Vault exactly once and never Configs or Compare', async () => {
		const { dialog } = await openMore();

		expect(dialog.querySelectorAll('[data-more-row="go.vault"]')).toHaveLength(1);
		expect(dialog.querySelectorAll('a[href="/configs"]')).toHaveLength(1);
		expect(dialog.textContent).toContain('Vault');

		expect(dialog.textContent).not.toContain('Configs');
		expect(dialog.textContent).not.toContain('Compare');
		expect(dialog.querySelector('a[href="/configs/vault"]')).toBeNull();
		expect(dialog.querySelector('a[href="/configs/compare"]')).toBeNull();
	});

	it('carries Settings with its subtitle and the scope footnote', async () => {
		const { dialog } = await openMore();

		const settings = row(dialog, 'settings');
		expect(settings?.getAttribute('href')).toBe('/settings');
		expect(settings?.textContent).toContain('Settings');
		expect(settings?.textContent).toContain('Appearance, access, and the editor');
		expect(dialog.textContent).toContain('Rows appear when your scopes allow them.');
	});
});

describe('the More sheet scope gates', () => {
	it('hides every gated group when the principal holds nothing', async () => {
		const { dialog } = await openMore([]);

		expect(dialog.querySelectorAll('[data-more-group]')).toHaveLength(0);
		for (const id of ['go.photos', 'go.tags', 'go.vault', 'go.users']) {
			expect(row(dialog, id)).toBeNull();
		}
		expect(row(dialog, 'settings')).toBeTruthy();
		expect(dialog.querySelector('[data-more-theme]')).toBeTruthy();
		expect(dialog.textContent).toContain('Rows appear when your scopes allow them.');
	});

	it('shows Photos and Tags only with content:manage', async () => {
		const { dialog } = await openMore(['content:manage']);

		expect(row(dialog, 'go.photos')).toBeTruthy();
		expect(row(dialog, 'go.tags')).toBeTruthy();
		expect(row(dialog, 'go.vault')).toBeNull();
		expect(row(dialog, 'go.users')).toBeNull();
		expect(dialog.textContent).not.toContain('Control plane');
		expect(dialog.textContent).not.toContain('Admin');
	});

	it('shows Vault only with secrets:admin', async () => {
		const { dialog } = await openMore(['secrets:admin']);

		expect(row(dialog, 'go.vault')).toBeTruthy();
		expect(row(dialog, 'go.photos')).toBeNull();
		expect(row(dialog, 'go.users')).toBeNull();
	});

	it('shows Users only with users:manage', async () => {
		const { dialog } = await openMore(['users:manage']);

		expect(row(dialog, 'go.users')).toBeTruthy();
		expect(row(dialog, 'go.photos')).toBeNull();
		expect(row(dialog, 'go.vault')).toBeNull();
	});
});

describe('the More sheet theme control', () => {
	it('shows the current theme and flips the mode in place', async () => {
		const { dialog } = await openMore();

		expect(dialog.textContent).toContain('Theme');
		expect(dialog.textContent).toContain('Portal · Light');

		const dark = within(dialog).getByRole('radio', { name: 'Dark' });
		expect(dark.getAttribute('aria-checked')).toBe('false');

		await fireEvent.click(dark);
		await tick();

		expect(themeState.mode).toBe('dark');
		expect(document.documentElement.dataset.mode).toBe('dark');
		expect(dark.getAttribute('aria-checked')).toBe('true');
		expect(dialog.textContent).toContain('Portal · Dark');

		await fireEvent.click(within(dialog).getByRole('radio', { name: 'Light' }));
		await tick();
		expect(themeState.mode).toBe('light');
		expect(dialog.textContent).toContain('Portal · Light');
	});

	it('renders one honest state for a single-mode theme, not an impossible toggle', async () => {
		setTheme('anp-rosepine');
		expect(themeState.mode).toBe('dark');

		const { dialog } = await openMore();

		const radios = within(dialog).getAllByRole('radio');
		expect(radios).toHaveLength(1);
		expect(radios[0].getAttribute('aria-checked')).toBe('true');
		expect(radios[0].textContent).toContain('Dark');
		expect(within(dialog).queryByRole('radio', { name: 'Light' })).toBeNull();
		expect(dialog.textContent).toContain('Rosé Pine · Dark');
	});
});
