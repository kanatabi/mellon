// The shell seam for the global mobile dock (PLAN §5.7): the REAL (app)
// layout renders one dock, the topbar loses its hamburger and keeps the
// brand, focus screens hide the dock and its content reserve, and the More
// button is the one navigation door below lg.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-toggle-fixture.svelte';

const inset = (container: HTMLElement) =>
	container.querySelector('[data-slot="sidebar-inset"]') as HTMLElement;

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('the shell dock wiring', () => {
	it('renders exactly one dock with the five doors', () => {
		const { container } = render(Fixture);
		const docks = container.querySelectorAll('[data-dock]');
		expect(docks).toHaveLength(1);

		const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
		expect(within(nav).getByRole('link', { name: 'Home' })).toBeTruthy();
		expect(within(nav).getByRole('link', { name: 'Posts' })).toBeTruthy();
		expect(within(nav).getByRole('link', { name: 'Finance' })).toBeTruthy();
		expect(within(nav).getByRole('link', { name: 'Tasks' })).toBeTruthy();
		expect(within(nav).getByRole('button', { name: 'More' })).toBeTruthy();
	});

	it.each<[string[], string[]]>([
		[[], ['Home', 'More']],
		[['content:manage'], ['Home', 'Posts', 'More']],
		[['finance:read'], ['Home', 'Finance', 'More']],
		[['tasks:manage'], ['Home', 'Tasks', 'More']]
	])('paints only the doors the principal can open (%j)', (scopes, doors) => {
		render(Fixture, { scopes });

		const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
		expect(
			[...nav.querySelectorAll('[data-dock-slot]')].map((el) => el.textContent?.trim())
		).toEqual(doors);
	});

	it('drops the hamburger and leads the phone topbar with the brand mark', () => {
		const { container, getByRole } = render(Fixture);
		expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull();

		const header = container.querySelector('header') as HTMLElement;
		const brand = within(header).getByRole('link', { name: 'mellon dashboard' });
		expect(brand.getAttribute('href')).toBe('/');
		expect(brand.className).toContain('font-brand');
		expect(brand.className).toContain('lg:hidden');
		expect(getByRole('button', { name: 'Search' })).toBeTruthy();
	});

	it('More opens the sheet guard from the dock (the layout passes no burger)', async () => {
		render(Fixture);
		const more = screen.getByRole('button', { name: 'More' });
		expect(more.getAttribute('aria-expanded')).toBe('false');

		await fireEvent.click(more);
		expect(more.getAttribute('aria-expanded')).toBe('true');
	});

	it('reserves the dock band in the scroll area and keeps the safe area', () => {
		const { container } = render(Fixture);
		const box = inset(container);
		expect(box.className).toContain('max-lg:pb-[calc(6rem+env(safe-area-inset-bottom))]');
	});

	it.each(['/posts/new', '/posts/one', '/posts/one/diff'])(
		'hides the dock and its reserve on %s',
		(path) => {
			page.url = new URL(`http://localhost${path}`);
			const { container } = render(Fixture);

			expect(container.querySelector('[data-dock]')).toBeNull();
			expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).toBeNull();
			expect(inset(container).className).not.toContain('max-lg:pb-[calc(6rem');
		}
	);
});
