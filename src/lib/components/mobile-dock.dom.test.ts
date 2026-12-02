// The global mobile dock (PLAN §5.7, DESIGN-PORTAL §5.1): five labeled
// slots, the active map, the More door into the existing sidebar sheet and
// the route-owned context FAB. Rendered under the REAL sidebar provider and
// the REAL registry, so the wiring is what ships.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import Fixture from './mobile-dock-fixture.svelte';
import LifecycleFixture from './dock-fab-lifecycle-fixture.svelte';

function dock(): HTMLElement {
	return screen.getByRole('navigation', { name: 'Mobile navigation' });
}

function slot(id: string): HTMLElement {
	const el = dock().querySelector<HTMLElement>(`[data-dock-slot="${id}"]`);
	expect(el, `dock slot ${id}`).toBeTruthy();
	return el as HTMLElement;
}

function labels(): string[] {
	return [...dock().querySelectorAll('[data-dock-slot]')].map((el) => el.textContent?.trim() ?? '');
}

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('the mobile dock anatomy', () => {
	it('renders the five doors in order with visible labels', () => {
		render(Fixture);
		expect(labels()).toEqual(['Home', 'Posts', 'Finance', 'Tasks', 'More']);

		expect(within(dock()).getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/');
		expect(within(dock()).getByRole('link', { name: 'Posts' }).getAttribute('href')).toBe('/posts');
		expect(within(dock()).getByRole('link', { name: 'Finance' }).getAttribute('href')).toBe(
			'/finance'
		);
		expect(within(dock()).getByRole('link', { name: 'Tasks' }).getAttribute('href')).toBe('/tasks');
		expect(within(dock()).getByRole('button', { name: 'More' })).toBeTruthy();
	});

	it('uses the designed floating shape: 16px dock, hairline, 44px slots, 9px labels', () => {
		render(Fixture);
		const bar = dock();

		expect(bar.className).toContain('rounded-2xl');
		expect(bar.className).toContain('border-border');
		expect(bar.className).toContain('bg-card');
		expect(bar.className).toContain('h-14');
		expect(bar.className).toContain('shadow-lg');

		for (const id of ['home', 'posts', 'finance', 'tasks', 'more']) {
			const el = slot(id);
			expect(el.className).toContain('h-11');
			expect(el.className).toContain('w-11');
			expect(el.className).toContain('touch-target');
			expect(el.querySelector('span')?.className).toContain('text-[9px]');
		}
	});

	it('sits above the safe-area inset and only exists below lg', () => {
		render(Fixture);
		const frame = dock().closest('[data-dock-frame]') as HTMLElement;
		expect(frame).toBeTruthy();
		expect(frame.className).toContain('lg:hidden');
		expect(frame.className).toContain('env(safe-area-inset-bottom)');
	});
});

describe('the dock scope gates', () => {
	// The dock takes the destination table's scope gate, so a principal
	// without a door never sees it (no redirect/403 slot). Home and More are
	// the fixed ends; the middle three follow the rail.
	const matrix: Array<[string[], string[]]> = [
		[
			['content:manage', 'tasks:manage', 'finance:read', 'secrets:admin', 'users:manage'],
			['Home', 'Posts', 'Finance', 'Tasks', 'More']
		],
		[[], ['Home', 'More']],
		[['content:manage'], ['Home', 'Posts', 'More']],
		[['finance:read'], ['Home', 'Finance', 'More']],
		[['tasks:update'], ['Home', 'Tasks', 'More']]
	];

	it.each(matrix)('renders only the doors the principal can open (%j)', (scopes, doors) => {
		render(Fixture, { scopes });

		expect(labels()).toEqual(doors);
		// No dead slots: the rendered ids are exactly the visible doors.
		expect(
			[...dock().querySelectorAll('[data-dock-slot]')].map((el) =>
				el.getAttribute('data-dock-slot')
			)
		).toEqual(doors.map((door) => door.toLowerCase()));

		for (const label of ['Home', 'Posts', 'Finance', 'Tasks']) {
			const link = within(dock()).queryByRole('link', { name: label });
			if (doors.includes(label)) {
				expect(link, `${label} door`).toBeTruthy();
			} else {
				expect(link, `${label} door`).toBeNull();
			}
		}
		expect(within(dock()).getByRole('button', { name: 'More' })).toBeTruthy();
	});

	it('leaves the dock neutral when the active route has no visible door', () => {
		page.url = new URL('http://localhost/finance');
		render(Fixture, { scopes: ['content:manage'] });

		expect(dock().querySelector('[data-dock-slot="finance"]')).toBeNull();
		expect(dock().querySelector('[aria-current="page"]')).toBeNull();
	});
});

describe('the dock active map', () => {
	it.each([
		['/', 'home'],
		['/posts', 'posts'],
		['/posts/one', 'posts'],
		['/finance', 'finance'],
		['/finance/overview', 'finance'],
		['/tasks', 'tasks'],
		['/tasks/one', 'tasks'],
		['/photos', 'more'],
		['/tags', 'more'],
		['/configs/vault', 'more'],
		['/admin/users', 'more'],
		['/settings/profile', 'more']
	])('%s lights only %s', (path, active) => {
		page.url = new URL(`http://localhost${path}`);
		render(Fixture);

		const lit = ['home', 'posts', 'finance', 'tasks', 'more'].filter(
			(id) => slot(id).getAttribute('aria-current') === 'page'
		);
		expect(lit).toEqual([active]);
		expect(slot(active).className).toContain('bg-accent-subtle');
		expect(slot(active).className).toContain('text-brand');
	});

	it('leaves every slot neutral on a route with no dock door', () => {
		page.url = new URL('http://localhost/login');
		render(Fixture);

		for (const id of ['home', 'posts', 'finance', 'tasks', 'more']) {
			expect(slot(id).getAttribute('aria-current')).toBeNull();
			expect(slot(id).className).toContain('text-muted-foreground');
		}
	});
});

describe('the More door', () => {
	it('opens the More sheet through the sidebar context', async () => {
		render(Fixture);
		const more = slot('more');

		expect(more.getAttribute('aria-haspopup')).toBe('dialog');
		expect(more.getAttribute('aria-expanded')).toBe('false');
		expect(screen.getByTestId('sheet-open').textContent).toBe('false');

		await fireEvent.click(more);

		expect(more.getAttribute('aria-expanded')).toBe('true');
		expect(screen.getByTestId('sheet-open').textContent).toBe('true');
	});

	it('is the only mobile navigation door (no hamburger copy in the dock)', () => {
		render(Fixture);
		expect(screen.queryByRole('button', { name: /open navigation/i })).toBeNull();
		expect(dock().querySelectorAll('[data-dock-slot]')).toHaveLength(5);
	});
});

describe('the route-owned FAB', () => {
	it('renders a link FAB when the page registers a destination', () => {
		render(Fixture, { fab: { id: 'posts.new-post', label: 'New post', href: '/posts/new' } });

		const fab = screen.getByRole('link', { name: 'New post' });
		expect(fab.getAttribute('href')).toBe('/posts/new');
		expect(fab.hasAttribute('data-dock-fab')).toBe(true);
		expect(fab.className).toContain('size-[52px]');
		expect(fab.className).toContain('rounded-[14px]');
		expect(fab.className).toContain('bg-brand');
		// separate from the dock, one gap to its right, and outside the nav
		// landmark: navigation semantics belong to the five slots alone
		expect(fab.closest('[data-dock]')).toBeNull();
		expect(fab.closest('nav')).toBeNull();
		expect(fab.parentElement?.className).toContain('gap-3');
	});

	it('renders and runs an action FAB when the page registers an action', async () => {
		const onclick = vi.fn();
		render(Fixture, { fab: { id: 'finance.add-expense', label: 'Add expense', onclick } });

		await fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
		expect(onclick).toHaveBeenCalledTimes(1);
	});

	it('paints no FAB when the route registers none', () => {
		render(Fixture);
		expect(document.querySelector('[data-dock-fab]')).toBeNull();
		expect(screen.queryByRole('link', { name: 'New post' })).toBeNull();
	});

	it('clears the FAB when the registering page unmounts', async () => {
		const { rerender } = render(LifecycleFixture, { page: 'probe' });
		expect(screen.getByRole('button', { name: 'Probe action' })).toBeTruthy();

		await rerender({ page: 'plain' });
		expect(screen.queryByRole('button', { name: 'Probe action' })).toBeNull();
	});
});
