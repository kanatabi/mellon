// The account menu (frame 01 User menu): the identity head, the three
// account rows, the in-place Appearance block, and the destructive
// sign-out — with the scope list as a tooltip and no invented rows.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import UserMenu from './UserMenu.svelte';
import type { Principal } from '#lib/api/types.ts';

const principal: Principal = {
	username: 'gofar',
	id: 'u1',
	scopes: ['content:manage', 'users:manage'],
	mustChange: false,
	disabled: false,
	name: 'Gofar',
	email: 'gofar@example.id'
};

async function open() {
	render(UserMenu, { principal });
	const trigger = screen.getByRole('button', { name: 'Account menu for gofar' });
	await fireEvent.click(trigger);
	await waitFor(() =>
		expect(document.querySelector('[data-slot="dropdown-menu-content"]')).toBeTruthy()
	);
	return trigger;
}

describe('the account menu', () => {
	it('carries the frame rows with their real doors', async () => {
		await open();
		expect(
			(screen.getByRole('menuitem', { name: 'Profile' }) as HTMLAnchorElement).getAttribute('href')
		).toBe('/settings/profile');
		expect(
			(screen.getByRole('menuitem', { name: 'Settings' }) as HTMLAnchorElement).getAttribute('href')
		).toBe('/settings');
		expect(
			(screen.getByRole('menuitem', { name: 'Security' }) as HTMLAnchorElement).getAttribute('href')
		).toBe('/settings/security');
	});

	it('the identity head names the principal; the scopes stay a tooltip', async () => {
		await open();
		const menu = document.querySelector('[data-slot="dropdown-menu-content"]') as HTMLElement;
		expect(menu.textContent).toContain('Gofar');
		expect(menu.textContent).toContain('@gofar');
		const card = menu.querySelector('[data-slot="account-card"]') as HTMLElement;
		// The scope list is a tooltip on the name block inside the head.
		expect(card.querySelector('[title]')?.getAttribute('title')).toContain('content:manage');
		// No invented role chip: the wire has scopes, not a role.
		expect(menu.textContent).not.toContain('ADMIN');
	});

	it('the Appearance block acts in place: theme name + the mode segmented', async () => {
		await open();
		const block = document.querySelector('[data-slot="account-appearance"]') as HTMLElement;
		expect(block.textContent).toContain('Appearance');
		// The caption is the active theme's real name, not a static label.
		expect(block.querySelector('[role="radiogroup"][aria-label="Mode"]')).toBeTruthy();
		expect(block.textContent).toMatch(/Portal|Dark|Light|Mono/);
	});

	it('sign out is the destructive row on the real logout form', async () => {
		await open();
		const form = document.querySelector('form[action="/logout"]') as HTMLFormElement;
		expect(form.getAttribute('method')).toBe('POST');
		const verb = form.querySelector('button[type="submit"]') as HTMLElement;
		expect(verb.textContent).toContain('Sign out');
		expect(verb.className).toContain('destructive');
	});

	it('the menu closes on its trigger and returns focus', async () => {
		const trigger = await open();
		await fireEvent.click(trigger);
		await waitFor(() =>
			expect(document.querySelector('[data-slot="dropdown-menu-content"]')).toBeNull()
		);
		expect(document.activeElement).toBe(trigger);
	});
});
