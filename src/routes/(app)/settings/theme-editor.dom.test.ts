// The theme editor header: the name is the title, a new draft is labelled,
// the live preview is a visible toggle, and Save is the one primary verb.
// The panes name their halves and carry the editing state.
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import ThemeEditor from './themes/edit/[id]/+page.svelte';

beforeEach(() => {
	localStorage.clear();
	page.url = new URL('http://localhost/settings/themes/edit/new');
	(page as unknown as { data: unknown }).data = {
		principal: { scopes: ['content:manage'] }
	};
	(page as unknown as { params: unknown }).params = { id: 'new' };
});

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown; params?: unknown }).data = {};
	(page as unknown as { params?: unknown }).params = undefined;
});

describe('the theme editor', () => {
	it('labels a new draft and keeps the one primary verb', () => {
		const { getByText, getByRole, getByPlaceholderText } = render(ThemeEditor);

		expect(getByPlaceholderText('name this theme')).toBeTruthy();
		expect(getByText('Draft')).toBeTruthy();
		expect(getByRole('button', { name: 'Save theme' })).toBeTruthy();
		expect(getByRole('link', { name: 'Back to appearance' })).toBeTruthy();
	});

	it('exposes the live preview as a pressed toggle, not a hidden menu row', async () => {
		const { getByRole } = render(ThemeEditor);
		const live = getByRole('button', { name: /Live preview/ });

		expect(live.getAttribute('aria-pressed')).toBe('true');
		await fireEvent.click(live);
		expect(live.getAttribute('aria-pressed')).toBe('false');
	});

	it('names both preview halves and which one is being edited', () => {
		const { getByRole, getByText } = render(ThemeEditor);

		expect(getByRole('button', { name: 'Edit the light half' })).toBeTruthy();
		expect(getByRole('button', { name: 'Edit the dark half' })).toBeTruthy();
		expect(getByText('editing')).toBeTruthy();
		expect(getByText('click to edit')).toBeTruthy();
	});

	it('refuses an unnamed save with a visible issue', async () => {
		const { getByRole, getByText } = render(ThemeEditor);

		await fireEvent.click(getByRole('button', { name: 'Save theme' }));

		expect(getByText('a name is required')).toBeTruthy();
	});
});
