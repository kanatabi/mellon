// The one Vault surface (PLAN §5.4): Browse / Values / Compare are real
// links under one layout, active by pathname, and every direct route still
// renders its own page. The fixture mounts the REAL layout around the REAL
// page for the current `$app/state` URL — the seam the tab logic lives on.
import { render } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import { DESTINATION_GROUPS } from '#lib/destinations.ts';
import Fixture from './vault-layout-fixture.svelte';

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

afterEach(() => {
	page.url = new URL('http://localhost/');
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

		// one shared surface label, then the page's own descriptive heading
		expect(container.querySelector('header')?.textContent).toContain('Vault');
		expect(getByRole('heading', { level: 1, name: heading })).toBeTruthy();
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
