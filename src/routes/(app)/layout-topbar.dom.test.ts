// The desktop topbar search field against the frames (shell polish round):
// wider field, magnifier icon, `Search or jump to…` copy, ⌘K keycap, 40px
// height, 8px radius. Rendered through the REAL layout, so the field and its
// click-to-open wiring are tested where they ship.
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-toggle-fixture.svelte';

beforeAll(() => {
	// Same quiet no-op as layout-nav: Svelte transitions cancel on unmount and
	// happy-dom rejects their own finished promise. These tests assert DOM.
	Element.prototype.animate = () =>
		({
			cancel() {},
			onfinish: null,
			playState: 'finished',
			currentTime: 0,
			effect: null
		}) as unknown as Animation;
});

function searchField(container: HTMLElement): HTMLButtonElement {
	const el = container.querySelector<HTMLButtonElement>(
		'button[aria-label="Open command palette"]'
	);
	expect(el, 'the desktop palette field').toBeTruthy();
	return el as HTMLButtonElement;
}

function classTokens(el: Element): string[] {
	return el.className.split(/\s+/);
}

function crumbParts(container: HTMLElement): Array<string | null> {
	return [...container.querySelectorAll('[data-slot="topbar-crumb-part"]')].map(
		(el) => el.textContent?.trim() || null
	);
}

afterEach(() => {
	page.url = new URL('http://localhost/');
	delete (page as unknown as { data?: unknown }).data;
});

describe('the topbar search field', () => {
	it('carries the frame copy, magnifier and keycap', () => {
		const { container } = render(Fixture);
		const field = searchField(container);

		expect(field.textContent).toContain('Search or jump to…');
		expect(field.querySelector('kbd')?.textContent?.trim()).toBe('⌘K');
		// the old command glyph and placeholder copy are gone
		expect(field.textContent).not.toContain('search posts, commands');

		const icon = field.querySelector('svg');
		expect(icon).toBeTruthy();
		expect(icon?.classList.contains('lucide-search')).toBe(true);
		expect(icon?.classList.contains('lucide-command')).toBe(false);
	});

	it('wears the 40px / 8px field geometry, wider than the old pill', () => {
		const { container } = render(Fixture);
		const tokens = classTokens(searchField(container));

		expect(tokens).toContain('h-10');
		expect(tokens).toContain('rounded-lg');
		expect(tokens).toContain('w-96');
		expect(tokens).not.toContain('rounded-full');
		expect(tokens).not.toContain('w-80');
	});

	it('still opens the one palette on click', async () => {
		const { container, getByRole } = render(Fixture);
		searchField(container).click();
		await tick();

		expect(getByRole('dialog', { name: 'Command palette' })).toBeTruthy();
	});

	it('keeps the separate mobile search door', () => {
		const { container } = render(Fixture);
		const mobile = container.querySelector<HTMLElement>('button[aria-label="Search"]');

		expect(mobile).toBeTruthy();
		expect(mobile?.querySelector('svg')?.classList.contains('lucide-search')).toBe(true);
	});
});

// The desktop page-context crumb (owner QA call 2026-12-03): the frames'
// `Content / Photos` / `Tasks / Family` trail in the topbar's left zone,
// while phones keep the brand mark. Rendered through the REAL layout.
describe('the topbar page context', () => {
	it('shows the frame trail on desktop and keeps the mobile brand', () => {
		page.url = new URL('http://localhost/photos');
		const { container } = render(Fixture);

		expect(crumbParts(container)).toEqual(['Content', 'Photos']);
		const crumb = container.querySelector('[data-slot="topbar-crumb"]');
		expect(crumb).toBeTruthy();
		expect(classTokens(crumb as Element)).toContain('hidden');
		expect(classTokens(crumb as Element)).toContain('lg:flex');
		expect(crumb?.getAttribute('aria-label')).toBe('Page context');

		// the last segment is the current page; the section stays quiet context
		expect(crumb?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('Photos');

		// mobile still leads with the brand mark
		const brand = container.querySelector('[data-slot="topbar-brand"]');
		expect(brand).toBeTruthy();
		expect(classTokens(brand as Element)).toContain('lg:hidden');
	});

	it('names the dashboard without a section slug', () => {
		const { container } = render(Fixture);
		expect(crumbParts(container)).toEqual(['Dashboard']);
	});

	it('appends the page-owned child the page publishes (Tasks project)', async () => {
		page.url = new URL('http://localhost/tasks');
		const { container } = render(Fixture, { child: ['Family'] });
		await tick();

		expect(crumbParts(container)).toEqual(['Tools', 'Tasks', 'Family']);
		expect(
			container
				.querySelector('[data-slot="topbar-crumb"] [aria-current="page"]')
				?.textContent?.trim()
		).toBe('Family');
	});

	it('reads the Vault app/env from the page load, not a second call', () => {
		page.url = new URL('http://localhost/configs/vault');
		(page as unknown as { data: unknown }).data = { app: 'lumen', env: 'production' };
		const { container } = render(Fixture);

		expect(crumbParts(container)).toEqual(['Control plane', 'Vault', 'lumen', 'production']);
	});
});
