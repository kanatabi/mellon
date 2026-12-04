// The settings shell (fidelity round): the ONE directory drives the desktop
// section nav and the phone index; scope gates drop dead doors instead of
// painting them, and the index/theme editor never show the nav beside them.
import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Layout from './+layout.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>section slot</p>' }));

const admin = ['content:manage', 'users:manage'];

function setPage(path: string, scopes: string[] | null = admin) {
	page.url = new URL(`http://localhost${path}`);
	(page as unknown as { data: unknown }).data = scopes ? { principal: { scopes } } : {};
}

const navRows = (container: HTMLElement) =>
	[...container.querySelectorAll('nav[aria-label="Settings sections"] a')] as HTMLAnchorElement[];

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown }).data = {};
});

describe('the settings shell nav', () => {
	it('groups ACCOUNT and ACCESS and ends with the Users door', () => {
		setPage('/settings/profile');
		const { container } = render(Layout, { props: { children } });
		const nav = container.querySelector('nav[aria-label="Settings sections"]')!;
		const labels = [...nav.querySelectorAll('p')].map((p) => p.textContent?.trim());

		expect(labels).toEqual(['Account', 'Access']);
		expect(navRows(container).map((a) => a.textContent?.trim())).toEqual([
			'Profile',
			'Appearance',
			'Editor',
			'Security',
			'Scopes',
			'Users'
		]);
		expect(navRows(container).at(-1)?.getAttribute('href')).toBe('/admin/users');
	});

	it('drops the scoped doors for a principal who cannot open them', () => {
		setPage('/settings/profile', ['content:manage']);
		const { container } = render(Layout, { props: { children } });

		expect(navRows(container).map((a) => a.textContent?.trim())).toEqual([
			'Profile',
			'Appearance',
			'Editor',
			'Security'
		]);
	});

	it('marks the active section and only the active section', () => {
		setPage('/settings/security');
		const { container } = render(Layout, { props: { children } });

		const current = navRows(container).filter((a) => a.getAttribute('aria-current') === 'page');
		expect(current.map((a) => a.textContent?.trim())).toEqual(['Security']);
	});

	it('gives a phone sub-page a back row to the directory', () => {
		setPage('/settings/editor');
		const { container } = render(Layout, { props: { children } });
		const back = [...container.querySelectorAll('a')].find(
			(a) => a.getAttribute('href') === '/settings'
		);

		expect(back?.textContent).toContain('Settings');
	});

	it('sizes the nav and content measure to the frames', () => {
		setPage('/settings/profile');
		const { container } = render(Layout, { props: { children } });
		const nav = container.querySelector('nav[aria-label="Settings sections"]')!;
		const content = container.querySelector('[data-slot="settings-content"]')!;

		expect(nav.className).toContain('lg:w-52');
		expect(nav.className).not.toContain('lg:w-56');
		expect(content.className).toContain('lg:max-w-[69rem]');
	});

	it('lets plain routes keep their own canvas width', () => {
		setPage('/settings');
		const { container } = render(Layout, { props: { children } });
		const content = container.querySelector('[data-slot="settings-content"]')!;

		expect(content.className).not.toContain('lg:max-w-[69rem]');
	});

	it('renders no nav on the directory itself, and no back row either', () => {
		setPage('/settings');
		const { container, getByText } = render(Layout, { props: { children } });

		expect(container.querySelector('nav[aria-label="Settings sections"]')).toBeNull();
		expect(getByText('section slot')).toBeTruthy();
	});

	it('gives the theme editor the full canvas (no section nav)', () => {
		setPage('/settings/themes/edit/new');
		const { container } = render(Layout, { props: { children } });

		expect(container.querySelector('nav[aria-label="Settings sections"]')).toBeNull();
	});
});

describe('the settings shell centring', () => {
	it('centres the nav + content group once the viewport grows past the measure', () => {
		setPage('/settings/profile');
		const { container } = render(Layout, { props: { children } });
		const shell = container.querySelector('[data-slot="settings-shell"]') as HTMLElement;
		expect(shell).toBeTruthy();
		expect(shell.className).toContain('mx-auto');
		expect(shell.className).toContain('max-w-[83.5rem]');
	});

	it('leaves the plain index/theme-editor canvas uncentred', () => {
		setPage('/settings');
		const { container } = render(Layout, { props: { children } });
		const shell = container.querySelector('[data-slot="settings-shell"]') as HTMLElement;
		expect(shell.className).not.toContain('mx-auto');
		expect(shell.className).not.toContain('max-w-[83.5rem]');
	});
});
