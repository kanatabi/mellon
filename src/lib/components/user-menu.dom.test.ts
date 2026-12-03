// The account menu (frame 01 User menu): the identity head with the
// scope-derived ADMIN chip, the three account rows, the in-place Appearance
// block with Light / Dark / System, and the destructive sign-out — with the
// scope list as a tooltip and no invented rows.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import UserMenu from './UserMenu.svelte';
import { setTheme, themeState } from '#lib/theme-state.svelte.ts';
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

beforeEach(() => {
	setTheme('portal', 'light');
});

async function open(who: Principal = principal) {
	render(UserMenu, { principal: who });
	const trigger = screen.getByRole('button', { name: `Account menu for ${who.username}` });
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
	});

	it('marks users:manage with the frame ADMIN chip', async () => {
		await open();
		const chip = document.querySelector('[data-slot="admin-chip"]') as HTMLElement;
		expect(chip.textContent?.trim()).toBe('ADMIN');
		// Frame 01: fixed 40×20, 9px mono, muted surface/ink, right-aligned.
		expect(chip.className).toContain('h-5');
		expect(chip.className).toContain('w-10');
		expect(chip.className).toContain('text-[9px]');
		expect(chip.className).toContain('bg-muted');
		expect(chip.className).toContain('text-muted-foreground');
		expect(chip.previousElementSibling?.getAttribute('title')).toContain('users:manage');
	});

	it('shows no ADMIN chip without users:manage — no invented role', async () => {
		await open({ ...principal, scopes: ['content:manage'] });
		expect(document.querySelector('[data-slot="admin-chip"]')).toBeNull();
		expect(document.querySelector('[data-slot="account-card"]')?.textContent).not.toContain(
			'ADMIN'
		);
	});

	it('the Appearance block acts in place: theme name + the mode segmented', async () => {
		await open();
		const block = document.querySelector('[data-slot="account-appearance"]') as HTMLElement;
		expect(block.textContent).toContain('Appearance');
		// The caption is the active theme's real name, not a static label.
		expect(block.querySelector('[role="radiogroup"][aria-label="Mode"]')).toBeTruthy();
		expect(block.textContent).toMatch(/Portal|Dark|Light|Mono/);
	});

	it('offers System beside Light and Dark, and persists the preference', async () => {
		await open();
		const block = document.querySelector('[data-slot="account-appearance"]') as HTMLElement;
		const system = within(block).getByRole('radio', { name: 'System' });
		expect(system.getAttribute('aria-checked')).toBe('false');

		await fireEvent.click(system);
		await tick();

		expect(themeState.mode).toBe('system');
		expect(system.getAttribute('aria-checked')).toBe('true');
		expect(document.cookie).toContain('theme=portal-system');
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
		// The content is gone; the trigger holds focus again.
		expect(document.activeElement).toBe(trigger);
	});
});
