// Rail E (DESIGN-PORTAL §4.1/§4.2, PLAN §5.5): the rail's anatomy, active
// map, hidden palette-only doors, Compose gate and the collapsed/expanded
// label contract. Rendered against the REAL AppSidebar and the REAL rail
// slice of the destination table — a table change that leaks Configs/Compare
// or reorders the doors fails here, not in a screenshot.
import { render } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import { SIDEBAR_WIDTH, SIDEBAR_WIDTH_ICON } from '#lib/components/ui/sidebar/constants.js';
import Fixture from './app-sidebar-fixture.svelte';

const railAnchors = (container: HTMLElement) =>
	[...container.querySelectorAll('a[data-slot="tooltip-trigger"]')] as HTMLAnchorElement[];

const row = (container: HTMLElement, label: string) =>
	railAnchors(container).find((a) => a.getAttribute('aria-label') === label);

const groupLabels = (container: HTMLElement) =>
	[...container.querySelectorAll('[data-slot="sidebar-group-label"]')].map(
		(el) => el.textContent?.trim() ?? ''
	);

const state = (container: HTMLElement) =>
	container.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state');

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('rail E anatomy', () => {
	it('uses the design widths: 56px collapsed, 240px expanded', () => {
		expect(SIDEBAR_WIDTH_ICON).toBe('3.5rem');
		expect(SIDEBAR_WIDTH).toBe('15rem');
	});

	it('renders the eight doors in order, Vault behind its combined surface', () => {
		const { container } = render(Fixture, { open: true });
		const links = railAnchors(container);

		expect(links.map((a) => a.getAttribute('href'))).toEqual([
			'/',
			'/posts',
			'/photos',
			'/tags',
			'/tasks',
			'/finance',
			'/configs',
			'/admin/users'
		]);
		expect(row(container, 'Vault')?.getAttribute('href')).toBe('/configs');
	});

	it('never renders Configs or Compare as rail doors', () => {
		const { container } = render(Fixture, { open: true });
		const labels = railAnchors(container).map((a) => a.getAttribute('aria-label'));
		const hrefs = railAnchors(container).map((a) => a.getAttribute('href'));

		expect(labels).not.toContain('Configs');
		expect(labels).not.toContain('Compare');
		expect(hrefs).not.toContain('/configs/vault');
		expect(hrefs).not.toContain('/configs/compare');
	});

	it('renders Home as an unlabeled row and the four real group labels without HOME', () => {
		const { container } = render(Fixture, { open: true });

		expect(row(container, 'Home')).toBeTruthy();
		expect(groupLabels(container)).toEqual(['Content', 'Tools', 'Control plane', 'Admin']);
		expect(groupLabels(container)).not.toContain('Home');
	});
});

describe('rail E active map (§4.2)', () => {
	it.each([
		['/', 'Home'],
		['/posts', 'Posts'],
		['/posts/one', 'Posts'],
		['/photos', 'Photos'],
		['/photos/one', 'Photos'],
		['/tags', 'Tags'],
		['/tags/one', 'Tags'],
		['/tasks', 'Tasks'],
		['/tasks/one', 'Tasks'],
		['/finance', 'Finance'],
		['/finance/overview', 'Finance'],
		['/configs', 'Vault'],
		['/configs/vault', 'Vault'],
		['/configs/compare', 'Vault'],
		['/admin/users', 'Users'],
		['/admin/users/probe', 'Users']
	])('%s lights %s and nothing else', (path, label) => {
		page.url = new URL(`http://localhost${path}`);
		const { container } = render(Fixture, { open: true });

		const lit = railAnchors(container).filter((a) => a.getAttribute('aria-current') === 'page');
		expect(lit).toHaveLength(1);
		expect(lit[0].getAttribute('aria-label')).toBe(label);
		expect(row(container, label)?.getAttribute('aria-current')).toBe('page');
	});

	it('leaves the rail neutral on Settings and other non-destination screens', () => {
		page.url = new URL('http://localhost/settings/profile');
		const { container } = render(Fixture, { open: true });

		expect(railAnchors(container).some((a) => a.hasAttribute('aria-current'))).toBe(false);
	});

	it('keeps the neutral active skin: accent wash, no hue stripe or hue icon', () => {
		page.url = new URL('http://localhost/posts');
		const { container } = render(Fixture, { open: true });
		const active = row(container, 'Posts');
		const icon = active?.querySelector('svg');

		expect(active?.className).toContain('data-active:bg-accent');
		expect(active?.getAttribute('style')).toBeNull();
		expect(icon?.getAttribute('style')).toBeNull();
	});

	it('mutes inactive rows and lifts the active one to ink', () => {
		page.url = new URL('http://localhost/posts');
		const { container } = render(Fixture, { open: true });

		// The active wash carries the foreground token; an inactive row must
		// NOT inherit it (review round 2: both painted rgb(23,21,33)).
		expect(row(container, 'Photos')?.className).toContain('text-muted-foreground');
		expect(row(container, 'Posts')?.className).toContain('data-active:text-foreground');
	});
});

describe('rail E compose', () => {
	it('offers the plus when content:manage is held, linking to /posts/new', () => {
		const { getByRole } = render(Fixture, { canCompose: true });
		const compose = getByRole('link', { name: 'New post' });

		expect(compose.getAttribute('href')).toBe('/posts/new');
		// 8px rail slot radius, purple primary fill
		expect(compose.className).toContain('rounded-lg');
		expect(compose.className).toContain('bg-brand');
	});

	it('hides the plus without content:manage', () => {
		const { queryByRole } = render(Fixture, { canCompose: false });
		expect(queryByRole('link', { name: 'New post' })).toBeNull();
	});
});

describe('rail E collapsed and expanded', () => {
	it('collapsed is 56px of block state with icon-only rows and hidden labels', () => {
		const { container, getByRole } = render(Fixture, { open: false });

		expect(state(container)).toBe('collapsed');

		// The labels stay in the DOM for the expanded width, but every text
		// run owns the group-data rule that display:none-s it in icon mode:
		// group labels, row labels and the Compose label all vanish together.
		for (const label of groupLabels(container)) {
			const el = [...container.querySelectorAll('[data-slot="sidebar-group-label"]')].find(
				(candidate) => candidate.textContent?.trim() === label
			);
			expect(el?.className).toContain('group-data-[collapsible=icon]:hidden');
		}
		for (const link of railAnchors(container)) {
			expect(link.querySelector('span')?.className).toContain(
				'group-data-[collapsible=icon]:hidden'
			);
		}
		expect(getByRole('link', { name: 'New post' }).querySelector('span')?.className).toContain(
			'group-data-[collapsible=icon]:hidden'
		);

		// The footer offers the way back out, named without the hidden text.
		expect(getByRole('button', { name: 'Expand sidebar' })).toBeTruthy();
	});

	it('expanded shows the four group labels and the Collapse control', () => {
		const { container, getByRole } = render(Fixture, { open: true });

		expect(state(container)).toBe('expanded');
		expect(groupLabels(container)).toEqual(['Content', 'Tools', 'Control plane', 'Admin']);

		const collapse = getByRole('button', { name: 'Collapse' });
		expect(collapse.textContent).toContain('Collapse');
	});

	it('collapsed content scrolls vertically (short 1024×560 windows keep Vault/Users reachable)', () => {
		const { container } = render(Fixture, { open: false });
		const content = container.querySelector('[data-slot="sidebar-content"]');

		// The block shipped `overflow-hidden` in icon mode, clipping the last
		// doors on a short window; only the x-axis is locked now.
		expect(content?.className).toContain('group-data-[collapsible=icon]:overflow-y-auto');
		expect(content?.className).not.toContain('group-data-[collapsible=icon]:overflow-hidden');
	});

	it('carries the pre-paint script that stamps the stored expanded state before hydration', () => {
		const { container } = render(Fixture, { open: false });
		const script = container.querySelector('script');

		expect(script?.textContent).toContain('mellon.rail.nav');
		expect(script?.textContent).toContain('data-collapsible');
		expect(script?.textContent).toContain('data-state');
		expect(script?.textContent).toContain('data-rail-toggle');
		expect(script?.textContent).toContain('Collapse');
	});

	it('pre-paint renames the expanded footer toggle so the first-paint name matches the action', () => {
		// happy-dom cannot replay the parser/SSR first paint, so exercise the
		// script's own body against the same collapsed DOM the server ships:
		// the footer says "Expand sidebar" (SSR action) while the script has
		// just widened the rail. The script must also set the visible action
		// name "Collapse" before paint (review round 3, M4).
		const { container, getByRole } = render(Fixture, { open: false });
		const script = container.querySelector('script');
		const toggle = getByRole('button', { name: 'Expand sidebar' });
		const root = container.querySelector('[data-slot="sidebar"]');

		expect(toggle.hasAttribute('data-rail-toggle')).toBe(true);
		expect(toggle.getAttribute('aria-label')).toBe('Expand sidebar');

		localStorage.setItem('mellon.rail.nav', '0');
		Object.defineProperty(document, 'currentScript', { configurable: true, value: script });
		try {
			// Runs the shipped inline script body against the collapsed DOM.
			(0, eval)(script?.textContent ?? '');
		} finally {
			Reflect.deleteProperty(document, 'currentScript');
			localStorage.removeItem('mellon.rail.nav');
		}

		expect(root?.getAttribute('data-state')).toBe('expanded');
		expect(root?.getAttribute('data-collapsible')).toBe('');
		expect(toggle.getAttribute('aria-label')).toBe('Collapse');
		expect(toggle.textContent).toContain('Collapse');
	});
});
