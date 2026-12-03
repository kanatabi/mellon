// The settings directory (`/settings`): grouped rows over the ONE section
// list — the phone Settings frame. Scope-gated rows never render as dead
// doors, and every row carries its honest subtitle + destination.
import { render } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Index from './+page.svelte';

function setScopes(scopes: string[] | null) {
	page.url = new URL('http://localhost/settings');
	(page as unknown as { data: unknown }).data = scopes ? { principal: { scopes } } : {};
}

const rows = (container: HTMLElement) =>
	[...container.querySelectorAll('a')] as HTMLAnchorElement[];

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown }).data = {};
});

describe('the settings directory', () => {
	it('renders the grouped rows in the frame order', () => {
		setScopes(['content:manage', 'users:manage']);
		const { container, getByText } = render(Index);

		expect(getByText('Account')).toBeTruthy();
		expect(getByText('Access')).toBeTruthy();
		expect(rows(container).map((a) => a.getAttribute('href'))).toEqual([
			'/settings/profile',
			'/settings/appearance',
			'/settings/editor',
			'/settings/security',
			'/settings/scopes',
			'/admin/users'
		]);
	});

	it('names what each section holds', () => {
		setScopes(['users:manage']);
		const { getByText } = render(Index);

		expect(getByText('Name, email, access')).toBeTruthy();
		expect(getByText('Theme, light and dark')).toBeTruthy();
		expect(getByText('Writing mode and Vim')).toBeTruthy();
		expect(getByText('Password, passkeys')).toBeTruthy();
		expect(getByText('The assignable scope catalog')).toBeTruthy();
		expect(getByText('Members and roles')).toBeTruthy();
	});

	it('hides the scoped rows without users:manage', () => {
		setScopes(['content:manage']);
		const { container, queryByText } = render(Index);

		expect(rows(container).map((a) => a.getAttribute('href'))).toEqual([
			'/settings/profile',
			'/settings/appearance',
			'/settings/editor',
			'/settings/security'
		]);
		expect(queryByText('Scopes')).toBeNull();
		expect(queryByText('Users')).toBeNull();
	});
});
