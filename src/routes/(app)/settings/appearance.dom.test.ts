// The appearance section: the current theme's specimen beside the grouped
// library, with the mode control in the header. Mechanics (one setTheme write
// path, custom themes in localStorage) stay behind the same controls.
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import AppearancePage from './appearance/+page.svelte';

beforeEach(() => {
	localStorage.clear();
	page.url = new URL('http://localhost/settings/appearance');
	(page as unknown as { data: unknown }).data = {
		principal: { scopes: ['content:manage', 'users:manage'] }
	};
});

afterEach(() => {
	page.url = new URL('http://localhost/');
	(page as unknown as { data?: unknown }).data = {};
});

describe('appearance', () => {
	it('shows the worn theme specimen beside the library', () => {
		const { getByRole, getByText } = render(AppearancePage);

		expect(getByRole('heading', { name: 'Appearance' })).toBeTruthy();
		expect(getByText('Current theme')).toBeTruthy();
		expect(getByText('Worn')).toBeTruthy();
		expect(getByText('Theme library')).toBeTruthy();
		expect(getByText(/Your themes · 0/)).toBeTruthy();
		expect(getByText(/No custom themes yet/)).toBeTruthy();
	});

	it('groups the library by family and keeps the create/import doors', () => {
		const { getByText, getByRole } = render(AppearancePage);

		expect(getByText(/^Portal · 2 themes$/)).toBeTruthy();
		expect(getByText(/^Catppuccin · 1 theme$/)).toBeTruthy();
		expect(getByText(/^AnuPpuccin · 24 themes$/)).toBeTruthy();
		expect(getByRole('button', { name: /New theme/ })).toBeTruthy();
		expect(getByRole('button', { name: /Import/ })).toBeTruthy();
	});

	it('keeps the header mode control wired to the shared segmented', async () => {
		const { getByRole } = render(AppearancePage);
		const mode = getByRole('radiogroup', { name: 'Mode' });
		const dark = within(mode).getByRole('radio', { name: /Dark/ });

		await fireEvent.click(dark);

		expect(dark.getAttribute('aria-checked')).toBe('true');
	});
});
