// The page-owned FAB contract at the real seam (PLAN §5.7): the Posts list
// registers New post through the shell's per-render registry, and only
// content:manage brings it. The header duplicate stays desktop-only.
import { render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-posts-fixture.svelte';

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('the Posts mobile FAB', () => {
	it('renders the New post link when content:manage is held', () => {
		render(Fixture, { scopes: ['content:manage'] });

		const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
		const fab = within(nav).getByRole('link', { name: 'New post' });
		expect(fab.getAttribute('href')).toBe('/posts/new');
		expect(fab.hasAttribute('data-dock-fab')).toBe(true);
	});

	it('paints no FAB without content:manage', () => {
		render(Fixture, { scopes: ['tasks:manage'] });

		const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
		expect(within(nav).queryByRole('link', { name: 'New post' })).toBeNull();
		expect(nav.querySelector('[data-dock-fab]')).toBeNull();
	});

	it('keeps the header New Post door on desktop only', () => {
		const { container } = render(Fixture, { scopes: ['content:manage'] });
		// The content box, not the rail's Compose plus: the list's own primary
		// action is desktop-only now that the dock carries it on phones.
		const box = container.querySelector('[data-slot="sidebar-inset"]') as HTMLElement;
		const headerDoor = box.querySelector('a[href="/posts/new"]') as HTMLAnchorElement;
		expect(headerDoor).toBeTruthy();
		expect(headerDoor.className).toContain('max-lg:hidden');
	});
});
