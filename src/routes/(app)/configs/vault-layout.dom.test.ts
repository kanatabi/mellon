// The one Vault surface (PLAN §5.4): Browse / Values / Compare are real
// links under one layout, active by pathname, and every direct route still
// renders its own page. The fixture mounts the REAL layout around the REAL
// page for the current `$app/state` URL — the seam the tab logic lives on.
// The shared header carries the in-page `app / env` crumb and pickers on
// Values AND Compare (the topbar owns `Vault`). A selection writes the URL and
// never invents a path; every tab preserves the live app/env query.
import { render, within, fireEvent, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import { DESTINATION_GROUPS } from '#lib/destinations.ts';
import Fixture from './vault-layout-fixture.svelte';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	return { ...actual, goto };
});

const ROUTES = [
	{ path: '/configs', tab: 'Browse', heading: 'Secrets summary' },
	{ path: '/configs/vault', tab: 'Values', heading: 'Values' },
	{ path: '/configs/compare', tab: 'Compare', heading: 'Compare versions' }
];

const tabs = (container: HTMLElement) => {
	const nav = container.querySelector('nav[aria-label="Vault sections"]');
	expect(nav, 'the Vault tab strip').toBeTruthy();
	return [...(nav as HTMLElement).querySelectorAll('a')] as HTMLAnchorElement[];
};

const crumb = (container: HTMLElement) =>
	container.querySelector('[data-slot="vault-breadcrumb"]') as HTMLElement | null;

afterEach(() => {
	page.url = new URL('http://localhost/');
	page.data = {} as never;
	goto.mockReset();
});

describe('the Vault surface', () => {
	it('renders its three tabs as anchors to the real routes, in owner order', () => {
		page.url = new URL('http://localhost/configs');
		const { container } = render(Fixture);
		const links = tabs(container);

		expect(links.map((a) => a.getAttribute('href'))).toEqual([
			'/configs',
			'/configs/vault',
			'/configs/compare'
		]);
		expect(links.map((a) => a.textContent?.trim())).toEqual(['Browse', 'Values', 'Compare']);
		// Compare is the owner's label — the .fig's Diff never ships.
		expect(links.map((a) => a.textContent?.trim())).not.toContain('Diff');
	});

	it('keeps the strip scrollable, 40px tall and keyboard focusable', () => {
		page.url = new URL('http://localhost/configs');
		const { container } = render(Fixture);

		const nav = container.querySelector('nav[aria-label="Vault sections"]') as HTMLElement;
		expect(nav.className).toContain('overflow-x-auto');
		const links = tabs(container);
		for (const link of links) {
			expect(link.className).toContain('h-10');
			expect(link.getAttribute('tabindex')).toBeNull();
			link.focus();
			expect(document.activeElement).toBe(link);
		}
	});

	it("puts Values' app / env crumb and pin in the shared header, without Vault", () => {
		// No query: the load already resolved the default path; the crumb
		// renders that default rather than inventing one. `Vault` stays in the
		// topbar, so the in-page crumb starts at the app.
		page.url = new URL('http://localhost/configs/vault');
		const { container } = render(Fixture);

		const nav = crumb(container);
		expect(nav, 'the shared path crumb').toBeTruthy();
		expect(nav?.getAttribute('aria-label')).toBe('Vault path');
		expect(within(nav as HTMLElement).queryByRole('link', { name: 'Vault' })).toBeNull();
		expect(nav?.textContent?.trim().startsWith('lumen')).toBe(true);

		const triggers = within(nav as HTMLElement).getAllByRole('combobox');
		expect(triggers[0].getAttribute('aria-label')).toBe('App namespace');
		expect(triggers[0].textContent).toContain('lumen');
		expect(triggers[1].getAttribute('aria-label')).toBe('Environment');
		expect(triggers[1].textContent).toContain('production');
		expect(nav?.textContent).toContain('pinned v13');
	});

	it('keeps the app / env picker on Compare (the topbar owns only Vault)', () => {
		page.url = new URL('http://localhost/configs/compare');
		const { container } = render(Fixture);

		const nav = crumb(container);
		expect(nav).toBeTruthy();
		expect(nav?.textContent?.trim().startsWith('lumen')).toBe(true);
		expect(within(nav as HTMLElement).queryByRole('link', { name: 'Vault' })).toBeNull();
		expect(
			within(nav as HTMLElement).getByRole('combobox', { name: 'App namespace' })
		).toBeTruthy();
		expect(within(nav as HTMLElement).getByRole('combobox', { name: 'Environment' })).toBeTruthy();
	});

	it('navigates with both params when Compare changes app or env', async () => {
		page.url = new URL('http://localhost/configs/compare');
		const { container } = render(Fixture);

		const appTrigger = within(crumb(container) as HTMLElement).getAllByRole('combobox')[0];
		await fireEvent.click(appTrigger);
		const appOption = await waitFor(() =>
			within(document.body).getByRole('option', { name: 'earendil' })
		);
		await fireEvent.pointerDown(appOption, { pointerType: 'mouse' });
		await fireEvent.pointerUp(appOption, { pointerType: 'mouse' });
		await waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/configs/compare?app=earendil&env=production')
		);

		goto.mockReset();
		const envTrigger = within(crumb(container) as HTMLElement).getAllByRole('combobox')[1];
		await fireEvent.click(envTrigger);
		const envOption = await waitFor(() =>
			within(document.body).getByRole('option', { name: 'staging' })
		);
		await fireEvent.pointerDown(envOption, { pointerType: 'mouse' });
		await fireEvent.pointerUp(envOption, { pointerType: 'mouse' });
		await waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/configs/compare?app=lumen&env=staging')
		);
	});

	it('keeps the live app / env on every tab href', () => {
		page.url = new URL('http://localhost/configs/compare?app=lumen&env=staging');
		const { container } = render(Fixture);

		expect(tabs(container).map((a) => a.getAttribute('href'))).toEqual([
			'/configs?app=lumen&env=staging',
			'/configs/vault?app=lumen&env=staging',
			'/configs/compare?app=lumen&env=staging'
		]);
	});

	it('carries the loaded default path from Values into the Compare tab', () => {
		page.url = new URL('http://localhost/configs/vault');
		const { container } = render(Fixture);

		expect(tabs(container)[2].getAttribute('href')).toBe(
			'/configs/compare?app=lumen&env=production'
		);
	});

	it('writes an app selection into the current surface URL', async () => {
		page.url = new URL('http://localhost/configs/vault');
		const { container } = render(Fixture);

		const appTrigger = within(crumb(container) as HTMLElement).getAllByRole('combobox')[0];
		await fireEvent.click(appTrigger);
		const option = await waitFor(() =>
			within(document.body).getByRole('option', { name: 'earendil' })
		);
		await fireEvent.pointerDown(option, { pointerType: 'mouse' });
		await fireEvent.pointerUp(option, { pointerType: 'mouse' });

		await waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/configs/vault?app=earendil&env=production')
		);
	});

	it('writes an env selection into the current surface URL', async () => {
		page.url = new URL('http://localhost/configs/vault');
		const { container } = render(Fixture);

		const envTrigger = within(crumb(container) as HTMLElement).getAllByRole('combobox')[1];
		await fireEvent.click(envTrigger);
		const option = await waitFor(() =>
			within(document.body).getByRole('option', { name: 'staging' })
		);
		await fireEvent.pointerDown(option, { pointerType: 'mouse' });
		await fireEvent.pointerUp(option, { pointerType: 'mouse' });

		await waitFor(() => expect(goto).toHaveBeenCalledWith('/configs/vault?app=lumen&env=staging'));
	});

	it('keeps Browse free of the path crumb but keeps its app filter', () => {
		page.url = new URL('http://localhost/configs');
		const { container, getByLabelText } = render(Fixture);

		expect(crumb(container)).toBeNull();
		expect(getByLabelText('Filter apps')).toBeTruthy();
	});

	it.each(ROUTES)('lights only $tab on $path', ({ path, tab }) => {
		page.url = new URL(`http://localhost${path}`);
		const { container } = render(Fixture);

		const links = tabs(container);
		const active = links.filter((a) => a.getAttribute('aria-current') === 'page');
		expect(active).toHaveLength(1);
		expect(active[0].textContent?.trim()).toBe(tab);
		expect(active[0].className).toContain('after:bg-foreground');
		for (const idle of links.filter((a) => a !== active[0])) {
			expect(idle.className).toContain('after:bg-transparent');
		}
	});

	it.each(ROUTES)('renders the $path page directly under the shared shell', ({ path, heading }) => {
		page.url = new URL(`http://localhost${path}`);
		const { container, getByRole } = render(Fixture);

		// one shared surface header, then the page's own descriptive heading.
		// Values and Compare start their header at app/env (the topbar owns
		// `Vault`); Browse carries no in-page path. The tab nav names the surface.
		expect(container.querySelector('nav[aria-label="Vault sections"]')).toBeTruthy();
		if (path === '/configs') {
			expect(crumb(container)).toBeNull();
		} else {
			expect(crumb(container)?.textContent).toContain('lumen');
		}
		expect(getByRole('heading', { level: 1, name: heading })).toBeTruthy();
	});

	it('keeps the Compare direct route full: crumb, pair and diff table', () => {
		page.url = new URL('http://localhost/configs/compare');
		const { container, getByRole } = render(Fixture);

		expect(crumb(container)).toBeTruthy();
		expect(getByRole('combobox', { name: 'From version' }).textContent).toContain('v13');
		expect(getByRole('combobox', { name: 'To version' }).textContent).toContain('v14');
		expect(getByRole('button', { name: 'Swap versions' })).toBeTruthy();
		expect(container.querySelector('table')).toBeTruthy();
	});

	it('keeps Values and Compare active on their descendants (prefix match)', () => {
		for (const [path, tab] of [
			['/configs/vault/', 'Values'],
			['/configs/vault/history', 'Values'],
			['/configs/compare/v14', 'Compare']
		] as const) {
			page.url = new URL(`http://localhost${path}`);
			const { container } = render(Fixture);
			const active = tabs(container).filter((a) => a.getAttribute('aria-current') === 'page');
			expect(active.map((a) => a.textContent?.trim())).toEqual([tab]);
		}
	});

	it('never marks Browse active on a sibling route (exact match)', () => {
		page.url = new URL('http://localhost/configs/unknown');
		const { container } = render(Fixture);

		expect(tabs(container).some((a) => a.getAttribute('aria-current') === 'page')).toBe(false);
		// the strip is a nav landmark with a stable name, so the inactive
		// state still tells a keyboard user where they are.
		expect(container.querySelector('nav[aria-label="Vault sections"]')).toBeTruthy();
	});

	it('keeps every Vault tab a live door inside the surface', () => {
		page.url = new URL('http://localhost/configs');
		const { container } = render(Fixture);
		const hrefs = tabs(container).map((a) => a.getAttribute('href'));

		// the palette's three Vault destinations are exactly the tabs — a tab
		// can never point at a route the rest of the shell does not know.
		const paletteHrefs = DESTINATION_GROUPS.flatMap((group) => group.items)
			.map((item) => item.href)
			.filter((href) => href.startsWith('/configs'));
		expect(new Set(hrefs)).toEqual(new Set(paletteHrefs));
	});
});
