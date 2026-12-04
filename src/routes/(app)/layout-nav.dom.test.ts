// The E navigation model at the shell seam (PLAN §5.2): the REAL layout
// renders the rail from the destination table's rail slice and the palette
// from the full table. These are the regressions the data change can cause —
// a palette-only door leaking onto the rail, Vault losing its rail target,
// or New post offered without content:manage.
import { fireEvent, render, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-toggle-fixture.svelte';

beforeAll(() => {
	// happy-dom's Animation.cancel() rejects its own finished promise; Svelte
	// transitions cancel on unmount, so every palette left an unhandled
	// rejection after the test passed. A quiet no-op animation keeps the
	// transition lifecycle deterministic — the tests assert DOM, not motion.
	Element.prototype.animate = () =>
		({
			cancel() {},
			onfinish: null,
			playState: 'finished',
			currentTime: 0,
			effect: null
		}) as unknown as Animation;
});

const FULL_SCOPES = [
	'content:manage',
	'tasks:create',
	'finance:plan.read',
	'secrets:admin',
	'users:manage'
];

const railLinks = (container: HTMLElement) =>
	[...container.querySelectorAll('a[data-slot="tooltip-trigger"]')] as HTMLAnchorElement[];

async function openPalette(button: HTMLElement) {
	button.click();
	await tick();
}

afterEach(() => {
	page.url = new URL('http://localhost/');
});

describe('the shell rail and palette (one destination table)', () => {
	it('rail E renders exactly its doors, with Vault pointing at the combined surface', () => {
		const { container } = render(Fixture, { scopes: FULL_SCOPES });
		const links = railLinks(container);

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
		expect(links.map((a) => a.getAttribute('aria-label'))).toEqual([
			'Home',
			'Posts',
			'Photos',
			'Tags',
			'Tasks',
			'Finance',
			'Vault',
			'Users'
		]);
		// the palette-only Vault internals never reach the rail
		expect(links.some((a) => a.getAttribute('href') === '/configs/vault')).toBe(false);
		expect(links.some((a) => a.getAttribute('href') === '/configs/compare')).toBe(false);
	});

	it.each(['/configs', '/configs/vault', '/configs/compare'])(
		'keeps the Vault rail door active on %s',
		(path) => {
			page.url = new URL(`http://localhost${path}`);
			const { container } = render(Fixture, { scopes: FULL_SCOPES });
			const vault = container.querySelector('a[data-slot="tooltip-trigger"][href="/configs"]');
			expect(vault?.getAttribute('aria-current')).toBe('page');
		}
	);

	it('keeps Configs, Vault and Compare searchable in the palette', async () => {
		const { getByRole } = render(Fixture, { scopes: FULL_SCOPES });
		await openPalette(getByRole('button', { name: 'Open command palette' }));

		const dialog = getByRole('dialog', { name: 'Command palette' });
		expect(within(dialog).getByRole('button', { name: /Configs/ })).toBeTruthy();
		expect(within(dialog).getByRole('button', { name: /Vault · edit values/ })).toBeTruthy();
		expect(within(dialog).getByRole('button', { name: /Compare versions/ })).toBeTruthy();
	});

	it('offers New post only to principals with content:manage', async () => {
		const composer = render(Fixture, { scopes: ['content:manage'] });
		await openPalette(composer.getByRole('button', { name: 'Open command palette' }));
		expect(
			within(composer.getByRole('dialog', { name: 'Command palette' })).getByRole('button', {
				name: /New post/
			})
		).toBeTruthy();
	});

	it('hides New post when content:manage is absent', async () => {
		const reader = render(Fixture, { scopes: ['tasks:manage'] });
		await openPalette(reader.getByRole('button', { name: 'Open command palette' }));
		expect(
			within(reader.getByRole('dialog', { name: 'Command palette' })).queryByRole('button', {
				name: /New post/
			})
		).toBeNull();
	});

	// The palette's pages state is the directory too: it takes the SAME
	// scope-filtered table, so a principal never sees a door that 403s.
	it('lists only scope-held destinations in the pages state', async () => {
		const { getByRole } = render(Fixture, { scopes: ['content:manage'] });
		await openPalette(getByRole('button', { name: 'Open command palette' }));

		const dialog = getByRole('dialog', { name: 'Command palette' });
		const input = within(dialog).getByRole('textbox') as HTMLInputElement;
		for (const ch of '# ') {
			await fireEvent.input(input, { target: { value: input.value + ch } });
			await tick();
		}

		expect(dialog.getAttribute('data-palette-mode')).toBe('pages');
		const rows = within(dialog)
			.getAllByRole('option')
			.map((row) => row.textContent?.replace(/\s+/g, ' ').trim() ?? '');
		expect(rows).toContain('Dashboard g d');
		expect(rows).toContain('Posts g p');
		expect(rows.some((row) => row.includes('Configs'))).toBe(false);
		expect(rows.some((row) => row.includes('Vault'))).toBe(false);
		expect(rows.some((row) => row.includes('Users'))).toBe(false);
	});

	// The rail seam, not just the palette: `canCompose` travels layout →
	// AppSidebar and the plus must disappear for a principal without
	// content:manage (review round 2, LOW).
	it('renders the rail Compose plus only with content:manage', () => {
		const { container } = render(Fixture, { scopes: ['content:manage'] });
		const compose = within(container).getByRole('link', { name: 'New post' });

		expect(compose.getAttribute('href')).toBe('/posts/new');
	});

	it('hides the rail Compose plus without content:manage', () => {
		const { container } = render(Fixture, { scopes: ['tasks:manage'] });

		expect(within(container).queryByRole('link', { name: 'New post' })).toBeNull();
	});
});
