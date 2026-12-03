// The users page's 500 was a RENDER crash: the header's Dialog.Trigger sat
// OUTSIDE its Dialog.Root's context (the Root opened further down the page)
// — the data endpoint answered 200 while the page died (the console error:
// Context "Dialog.Root | AlertDialog.Root" not found, at Dialog_trigger).
// This file pins the containment behaviourally, then walks the roster, the
// manage drawer, the create dialog and the one-time password reveal.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fixture from './users-page-fixture.svelte';
import type { AdminUserRow } from '#lib/api/types.ts';

const usersTable = () => screen.getByRole('table', { name: 'Users' });

const rowOf = (text: string) =>
	within(usersTable())
		.getAllByRole('row')
		.find((row) => row.textContent?.includes(text))!;

const classes = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/);

const focusAfter = async (element: Element) => {
	await waitFor(() => expect(document.activeElement).toBe(element));
};

const disabledUser: AdminUserRow = {
	id: 'u-off',
	username: 'off',
	name: 'Off',
	email: '',
	scopes: ['content:read'],
	mustChange: false,
	disabled: true,
	createdAt: '2025-01-02T09:00:00Z'
};

afterEach(() => {
	vi.restoreAllMocks();
});

describe('the users roster', () => {
	it('renders the header, the account count and the scope-catalog door', () => {
		render(Fixture);
		expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeTruthy();
		expect(screen.getByText('4 accounts · scopes are checked on every request.')).toBeTruthy();
		expect(
			screen.getByText("Scopes are lumen's truth; the portal renders them as affordances.")
		).toBeTruthy();
		expect(screen.getByRole('link', { name: /Open the scope catalog/ }).getAttribute('href')).toBe(
			'/settings/scopes'
		);
	});

	it('renders the frame columns and one real row per user', () => {
		render(Fixture);
		const heads = within(usersTable()).getAllByRole('columnheader');
		expect(heads.map((head) => head.textContent)).toEqual([
			'Username',
			'Scopes',
			'State',
			'Since',
			'Manage'
		]);

		const rows = within(usersTable())
			.getAllByRole('row')
			.filter((row) => !row.querySelector('[role="columnheader"]'));
		expect(rows).toHaveLength(4);
		expect(rows.every((row) => classes(row).includes('min-h-11'))).toBe(true);

		const faiz = rowOf('faiz');
		const faizCells = within(faiz).getAllByRole('cell');
		expect(faizCells[1]?.textContent?.trim()).toBe('4 scopes');
		expect(within(faiz).getByText('Active')).toBeTruthy();
		expect(within(faiz).getByText('Mar 4, 2024')).toBeTruthy();
		expect(within(faiz).getByText('faiz@family.local')).toBeTruthy();
	});

	it('rounds the card corners and gives every roster row the same two-line height', () => {
		render(Fixture);
		const table = usersTable();
		const card = table.closest('[data-slot="data-table"]') as HTMLElement;
		const clip = card.parentElement as HTMLElement;

		// the local wrapper clips the shared header band to the card radius
		expect(classes(clip)).toContain('overflow-hidden');
		expect(classes(clip)).toContain('rounded-lg');

		const rows = within(table)
			.getAllByRole('row')
			.filter((row) => !row.querySelector('[role="columnheader"]'));
		expect(rows).toHaveLength(4);
		expect(rows.every((row) => classes(row).includes('lg:h-14'))).toBe(true);

		// the username cell is exactly two lines: the handle plus ONE secondary
		// (name · email), so no row outgrows its neighbours
		for (const name of ['gofar', 'faiz', 'nadia', 'rifqi']) {
			const cell = within(rowOf(name)).getAllByRole('cell')[0]!;
			const stack = cell.querySelector('.flex-col') as HTMLElement;
			expect(stack.children).toHaveLength(2);
		}
		expect(within(rowOf('faiz')).getByText('faiz@family.local')).toBeTruthy();
	});

	it('keeps the selected row wash on top of the uniform height', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		await screen.findByRole('dialog');

		const faiz = rowOf('faiz');
		expect(classes(faiz)).toContain('lg:h-14');
		expect(classes(faiz)).toContain('bg-accent');
	});

	it('keeps exactly one separator in the secondary line at both breakpoints', () => {
		render(Fixture);
		const secondaryLine = (username: string) => {
			const cell = within(rowOf(username)).getAllByRole('cell')[0]!;
			return (cell.querySelector('.flex-col') as HTMLElement).children[1] as HTMLElement;
		};
		// Tailwind does not run in happy-dom, so read the breakpoint contract:
		// drop what the breakpoint hides, then compare the remaining text.
		const visibleText = (line: HTMLElement, mode: 'lg' | 'max-lg') => {
			const clone = line.cloneNode(true) as HTMLElement;
			// lg hides `lg:hidden`; <=lg hides `max-lg:hidden` — one token each
			const hiddenTokens = mode === 'lg' ? ['lg:hidden'] : ['max-lg:hidden'];
			for (const el of [...clone.querySelectorAll('*')]) {
				const tokens = (el.getAttribute('class') ?? '').split(/\s+/);
				if (tokens.some((token) => hiddenTokens.includes(token))) el.remove();
			}
			return clone.textContent?.replace(/\s+/g, ' ').trim() ?? '';
		};
		const dots = (text: string) => (text.match(/·/g) ?? []).length;

		// lg keeps name · email; the scope count lives in its own column there
		expect(visibleText(secondaryLine('faiz'), 'lg')).toBe('Faiz · faiz@family.local');
		expect(visibleText(secondaryLine('gofar'), 'lg')).toBe('Gofar · gofar@gofar.id');
		expect(visibleText(secondaryLine('nadia'), 'lg')).toBe('Nadia');

		// <=lg folds the scope count in and hides the email WITH its dot, so the
		// line never doubles the separator (`Faiz · · 4 scopes`)
		expect(visibleText(secondaryLine('faiz'), 'max-lg')).toBe('Faiz · 4 scopes');
		expect(visibleText(secondaryLine('gofar'), 'max-lg')).toBe('Gofar · 3 scopes');
		expect(visibleText(secondaryLine('nadia'), 'max-lg')).toBe('Nadia · 2 scopes');
		expect(visibleText(secondaryLine('rifqi'), 'max-lg')).toBe('1 scope');

		for (const name of ['faiz', 'gofar', 'nadia', 'rifqi']) {
			const line = secondaryLine(name);
			for (const mode of ['lg', 'max-lg'] as const) {
				expect(dots(visibleText(line, mode))).toBeLessThanOrEqual(1);
			}
		}
	});

	it('reads the real account states: active, temp password, disabled', () => {
		const { unmount } = render(Fixture);
		expect(within(rowOf('rifqi')).getByText('Temp password')).toBeTruthy();
		unmount();

		render(Fixture, { props: { users: [disabledUser] } });
		expect(within(usersTable()).getByText('Disabled')).toBeTruthy();
	});

	it('states the no-users case and offers the create door', () => {
		render(Fixture, { props: { users: [] } });
		expect(screen.getByText('No users yet')).toBeTruthy();
		expect(screen.getAllByRole('button', { name: 'New user' })).toHaveLength(2);
	});
});

describe('the manage drawer', () => {
	it('opens from the row and reads the exact grant', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));

		const drawer = await screen.findByRole('dialog');
		expect(within(drawer).getByText('faiz')).toBeTruthy();
		expect(drawer.textContent).toContain('joined Mar 4, 2024');
		expect(within(drawer).getByText('Scopes: the exact grant')).toBeTruthy();
		expect(
			within(drawer).getByText(
				'changes apply on the next request; lumen enforces, the portal renders.'
			)
		).toBeTruthy();

		expect(
			(within(drawer).getByRole('checkbox', { name: 'content:manage' }) as HTMLInputElement).checked
		).toBe(true);
		expect(
			(within(drawer).getByRole('checkbox', { name: 'secrets:admin' }) as HTMLInputElement).checked
		).toBe(false);
	});

	it('keeps every lifecycle verb reachable', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		const drawer = await screen.findByRole('dialog');

		for (const name of [
			'Reset password',
			'Revoke sessions',
			'Force change on next login',
			'Disable account',
			'Delete user',
			'Save scopes'
		]) {
			expect(within(drawer).getByRole('button', { name })).toBeTruthy();
		}
	});

	it('toggles a scope chip and reflects it in the form control', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		const drawer = await screen.findByRole('dialog');
		const secrets = within(drawer).getByRole('checkbox', {
			name: 'secrets:admin'
		}) as HTMLInputElement;

		await fireEvent.click(secrets);
		expect(secrets.checked).toBe(true);
		await fireEvent.click(secrets);
		expect(secrets.checked).toBe(false);
	});

	it('closes on the X and returns focus to the Manage control', async () => {
		render(Fixture);
		const manage = screen.getByRole('button', { name: 'Manage faiz' });
		await fireEvent.click(manage);
		const drawer = await screen.findByRole('dialog');

		await fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await focusAfter(manage);
	});

	it('reveals a reset temp password inside the drawer that issued it', async () => {
		render(Fixture, {
			props: { form: { resetFor: 'faiz', tempPassword: 'tmp_reset_1234' } as never }
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		const drawer = await screen.findByRole('dialog');
		expect(within(drawer).getByText('Temporary password')).toBeTruthy();
		expect(within(drawer).getByText('tmp_reset_1234')).toBeTruthy();
		expect(within(drawer).getByRole('button', { name: 'Copy' })).toBeTruthy();
	});
});

describe('the new-user dialog', () => {
	it('opens from the page door and focuses the username field', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'New user' }));
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('New user')).toBeTruthy();
		expect(within(dialog).getByText('A username and the scopes lumen will check.')).toBeTruthy();
		const username = within(dialog).getByRole('textbox');
		await focusAfter(username);
	});

	it('shows the real catalog and the default grant', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'New user' }));
		const dialog = await screen.findByRole('dialog');

		expect(
			(within(dialog).getByRole('checkbox', { name: /content:manage/ }) as HTMLInputElement).checked
		).toBe(true);
		expect(
			(within(dialog).getByRole('checkbox', { name: /tasks:update/ }) as HTMLInputElement).checked
		).toBe(false);
		expect(within(dialog).getByText('the picker is the exact grant')).toBeTruthy();
		expect(within(dialog).getByText('new accounts start active')).toBeTruthy();
	});

	it('cancels back to the trigger and keeps the root containment', async () => {
		render(Fixture);
		const door = screen.getByRole('button', { name: 'New user' });
		await fireEvent.click(door);
		const dialog = await screen.findByRole('dialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await focusAfter(door);
	});
});

describe('the one-time temp-password reveal', () => {
	const created: AdminUserRow & { tempPassword: string } = {
		id: 'u-rina',
		username: 'rina',
		name: 'Rina',
		email: 'rina@family.local',
		scopes: ['content:manage', 'finance:read'],
		mustChange: true,
		disabled: false,
		createdAt: '2025-12-03T09:00:00Z',
		tempPassword: 'tmp_9f2c71aa4d'
	};

	it('opens on create with the password shown exactly once', async () => {
		render(Fixture, { props: { users: [created], form: { created } as never } });
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('User created')).toBeTruthy();
		expect(within(dialog).getByText('rina · 2 scopes')).toBeTruthy();
		expect(within(dialog).getByText('tmp_9f2c71aa4d')).toBeTruthy();
		expect(within(dialog).getByText(/Copy it now\. It cannot be shown again\./)).toBeTruthy();
	});

	it('copies the password to the clipboard', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText },
			configurable: true
		});

		render(Fixture, { props: { users: [created], form: { created } as never } });
		const dialog = await screen.findByRole('dialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Copy' }));

		expect(writeText).toHaveBeenCalledWith('tmp_9f2c71aa4d');
		await waitFor(() =>
			expect(within(dialog).getByRole('button', { name: 'Copied' })).toBeTruthy()
		);
	});

	it('returns focus to the New user door on Done', async () => {
		render(Fixture, { props: { users: [created], form: { created } as never } });
		const dialog = await screen.findByRole('dialog');
		const door = screen.getByRole('button', { name: 'New user' });
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await focusAfter(door);
	});

	it('Open users hands off to the manage drawer for the created account', async () => {
		render(Fixture, { props: { users: [created], form: { created } as never } });
		const dialog = await screen.findByRole('dialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Open users' }));

		await waitFor(() => {
			const drawer = screen.getByRole('dialog');
			expect(within(drawer).getByText('rina')).toBeTruthy();
			expect(within(drawer).getByText('Scopes: the exact grant')).toBeTruthy();
		});
	});
});

describe('the create scope picker', () => {
	it('names the fieldset and keeps the grant text unclipped', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'New user' }));
		const dialog = await screen.findByRole('dialog');

		const group = within(dialog).getByRole('group', { name: /Scopes/ });
		expect(group.tagName).toBe('FIELDSET');

		const longRead = within(dialog).getByRole('checkbox', {
			name: /finance:contribution\.read/
		}) as HTMLInputElement;
		const row = longRead.closest('label')!;
		expect(classes(row)).toContain('min-h-11');
		expect(classes(row)).toContain('touch-target');
		expect(group.textContent).toContain('finance:contribution.read');
		expect(group.textContent).toContain('finance:contribution.write');
		expect(group.textContent).toContain('finance: savings links and contribution history');
		expect(within(dialog).getByTitle('finance:contribution.read')).toBeTruthy();
	});
});

describe('delete lifecycle', () => {
	it('clears the target, closes the drawer and restores focus', async () => {
		const { client } = await import('#lib/api/client.ts');
		const remove = vi.spyOn(client, 'deleteUser').mockResolvedValue(undefined);
		render(Fixture);

		const manage = screen.getByRole('button', { name: 'Manage faiz' });
		await fireEvent.click(manage);
		const drawer = await screen.findByRole('dialog');
		await fireEvent.click(within(drawer).getByRole('button', { name: 'Delete user' }));

		const confirm = await screen.findByRole('alertdialog');
		await fireEvent.input(within(confirm).getByRole('textbox'), { target: { value: 'faiz' } });
		await fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));

		await waitFor(() => expect(remove).toHaveBeenCalledWith('faiz'));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await focusAfter(manage);
	});
});

describe('stale dialog state', () => {
	it('does not leak a create error into the manage drawer', async () => {
		render(Fixture, { props: { form: { error: 'could not create the user' } as never } });

		await fireEvent.click(screen.getByRole('button', { name: 'New user' }));
		expect(screen.queryByText('could not create the user')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		const drawer = await screen.findByRole('dialog');
		expect(within(drawer).queryByText('could not create the user')).toBeNull();
	});

	it('consumes a reset reveal when the drawer closes', async () => {
		render(Fixture, {
			props: { form: { resetFor: 'faiz', tempPassword: 'tmp_reset_1234' } as never }
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		let drawer = await screen.findByRole('dialog');
		expect(within(drawer).getByText('tmp_reset_1234')).toBeTruthy();

		await fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		await fireEvent.click(screen.getByRole('button', { name: 'Manage faiz' }));
		drawer = await screen.findByRole('dialog');
		expect(within(drawer).queryByText('Temporary password')).toBeNull();
	});

	it('returns focus to the empty-state door that opened the dialog', async () => {
		render(Fixture, { props: { users: [] } });
		const doors = screen.getAllByRole('button', { name: 'New user' });
		const emptyDoor = doors[doors.length - 1]!;

		await fireEvent.click(emptyDoor);
		const dialog = await screen.findByRole('dialog');
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await focusAfter(emptyDoor);
	});
});
