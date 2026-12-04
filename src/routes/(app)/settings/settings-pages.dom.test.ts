// The settings pages' key behavior: the profile writes through its action,
// security keeps the password + passkey surfaces, the scope catalog keeps the
// add/delete forms, and the editor autosaves instead of offering a Save button.
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import ProfilePage from './profile/+page.svelte';
import EditorPage from './editor/+page.svelte';
import SecurityPage from './security/+page.svelte';
import ScopesPage from './scopes/+page.svelte';

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown }).data = {};
});

const profile = {
	id: 'u1',
	username: 'gofar',
	name: 'Gofar',
	email: 'gofar@gofar.id',
	scopes: ['content:manage', 'users:manage', 'finance:plan.read'],
	mustChange: false,
	disabled: false,
	createdAt: '24 Nov 2026'
};

const asData = (data: unknown) => data as never;

const catalog = [
	{ scope: 'content:manage', description: 'content desks' },
	{ scope: 'users:manage', description: 'members and roles' }
];

describe('profile', () => {
	it('renders the identity, the editable fields and the access roster', () => {
		const { getByLabelText, getByText, getByRole } = render(ProfilePage, {
			props: {
				data: asData({ profile, catalog }),
				form: null
			}
		});

		expect((getByLabelText(/Display name/) as HTMLInputElement).value).toBe('Gofar');
		expect((getByLabelText(/Email/) as HTMLInputElement).value).toBe('gofar@gofar.id');
		expect((getByLabelText(/Username/) as HTMLInputElement).value).toBe('gofar');
		expect((getByLabelText(/Username/) as HTMLInputElement).disabled).toBe(true);
		expect(getByText('content desks')).toBeTruthy();
		// the DOM enhance stub runs the submit callback at mount, so the label
		// may already be the in-flight one
		expect(getByRole('button', { name: /Save profile|Saving…/ })).toBeTruthy();
		expect(getByText('Administrator')).toBeTruthy();
	});

	it('posts the profile through its named action', () => {
		const { container } = render(ProfilePage, {
			props: { data: asData({ profile, catalog }), form: null }
		});

		expect(container.querySelector('form[action="?/profile"]')).toBeTruthy();
	});

	it('holds the frame 700:380 column split from 1024 up', () => {
		const { container } = render(ProfilePage, {
			props: { data: asData({ profile, catalog }), form: null }
		});
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');

		expect(columns!.className).toContain('lg:grid-cols-[minmax(0,1.84fr)_minmax(0,1fr)]');
	});
});

describe('security', () => {
	it('keeps the password form and every passkey action', () => {
		const { getByLabelText, getByRole, getByText } = render(SecurityPage, {
			props: {
				data: asData({
					account: { username: 'gofar' },
					passkeys: [
						{
							id: 'pk1',
							label: 'MacBook Pro',
							createdAt: '26 Nov 2026',
							lastUsedAt: '30 Nov 2026'
						}
					]
				}),
				form: null
			}
		});

		expect(getByLabelText('Current password')).toBeTruthy();
		expect(getByLabelText('New password')).toBeTruthy();
		expect(getByLabelText('Confirm')).toBeTruthy();
		expect(getByText('MacBook Pro')).toBeTruthy();
		expect(getByRole('button', { name: 'Delete MacBook Pro' })).toBeTruthy();
		expect(getByRole('button', { name: 'Add' })).toBeTruthy();
		expect(getByText('1 passkey')).toBeTruthy();
	});

	it('holds the frame 620:456 column split from 1024 up', () => {
		const { container } = render(SecurityPage, {
			props: {
				data: asData({ account: { username: 'gofar' }, passkeys: [] }),
				form: null
			}
		});
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');

		expect(columns!.className).toContain('lg:grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)]');
	});
});

describe('scopes', () => {
	it('lists the catalog and keeps the add + delete actions', () => {
		const { getByLabelText, getByRole, getByText } = render(ScopesPage, {
			props: {
				data: asData({
					catalog: [
						{ scope: 'tasks:create', description: 'tasks and checklists' },
						{ scope: 'secrets:admin', description: 'vault values' }
					]
				}),
				form: null
			}
		});

		expect(getByText('tasks:create')).toBeTruthy();
		expect(getByText('tasks and checklists')).toBeTruthy();
		expect(getByRole('button', { name: 'Delete the tasks:create scope' })).toBeTruthy();
		expect(getByLabelText('Scope')).toBeTruthy();
		expect(getByLabelText('Description')).toBeTruthy();
		expect(getByRole('button', { name: 'Add scope' })).toBeTruthy();
		expect(getByText('2 scopes')).toBeTruthy();
	});

	it('holds the frame 2:1 split from 1024 up', () => {
		const { container } = render(ScopesPage, {
			props: { data: asData({ catalog: [] }), form: null }
		});
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');

		expect(columns!.className).toContain('lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]');
	});
});

describe('editor', () => {
	it('has no Save button and shows the current prefs at a glance', () => {
		const { getByRole, getByText, queryByRole } = render(EditorPage, {
			props: {
				data: asData({ editorMode: 'live', editorCenter: false, vim: true })
			}
		});

		expect(queryByRole('button', { name: /Save/ })).toBeNull();
		expect(getByRole('radio', { name: /Live preview/ })).toBeTruthy();
		expect(getByText('All changes saved')).toBeTruthy();
		expect(getByText('Editor at a glance')).toBeTruthy();
	});

	it('autosaves a toggle through its form', async () => {
		const submit = vi
			.spyOn(HTMLFormElement.prototype, 'requestSubmit')
			.mockImplementation(() => {});
		const { getByLabelText, getByText } = render(EditorPage, {
			props: { data: asData({ editorMode: 'source', editorCenter: true, vim: false }) }
		});

		await fireEvent.click(getByLabelText(/Vim keybindings/));

		expect(submit).toHaveBeenCalledTimes(1);
		expect(getByText('Saving…')).toBeTruthy();

		submit.mockRestore();
	});

	it('holds the frame 760:320 split from 1024 up', () => {
		const { container } = render(EditorPage, {
			props: { data: asData({ editorMode: 'live', editorCenter: false, vim: true }) }
		});
		const columns = container.querySelector<HTMLElement>('[data-slot="settings-columns"]');

		expect(columns!.className).toContain('lg:grid-cols-[minmax(0,2.375fr)_minmax(0,1fr)]');
	});
});
