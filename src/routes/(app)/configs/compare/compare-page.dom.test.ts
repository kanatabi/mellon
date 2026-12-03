// Compare: the Vault diff frame's table grammar — one row per key, the
// added/removed rows filled, the changed row washed amber, the footer count,
// and the display switch that unmasks values without touching the wire.
import { render, within, fireEvent } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import Fixture from './compare-page-fixture.svelte';

afterEach(() => localStorage.clear());

const table = () => {
	const el = document.querySelector('table');
	expect(el, 'the diff table').toBeTruthy();
	return within(el as HTMLTableElement);
};

describe('Compare — the key-status table', () => {
	it('heads the two version columns and names every key once', () => {
		const { getByRole } = render(Fixture);
		expect(getByRole('heading', { level: 1, name: 'Compare versions' })).toBeTruthy();

		const heads = [...document.querySelectorAll('th')].map((th) => th.textContent?.trim());
		expect(heads).toEqual(['Key', 'v13', 'v14']);
		expect(table().getByText('SMTP_PORT')).toBeTruthy();
		expect(table().getByText('LEGACY_TOKEN')).toBeTruthy();
	});

	it('prints absent for a missing side and fills added/removed rows', () => {
		render(Fixture);
		expect(table().getAllByText('absent')).toHaveLength(2);

		const added = table().getByText('SMTP_PORT').closest('tr') as HTMLElement;
		const removed = table().getByText('LEGACY_TOKEN').closest('tr') as HTMLElement;
		const changed = table().getByText('JWT_SECRET').closest('tr') as HTMLElement;
		expect(added.className).toContain('bg-diff-add');
		expect(removed.className).toContain('bg-diff-del');
		expect(changed.className).toContain('bg-accent-amber/10');
	});

	it('counts the three states under the table', () => {
		const { getByText } = render(Fixture);
		expect(getByText(/1 added · 1 changed · 1 removed · v13 → v14/)).toBeTruthy();
	});

	it('masks by default and unmasks on the display switch only', async () => {
		const { getByRole } = render(Fixture);
		expect(table().queryByText('rerotated')).toBeNull();
		// short values are displayable by doctrine (a 3-char port is not a secret)
		expect(table().getByText('587')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Show values' }));
		expect(table().getByText('rerotated')).toBeTruthy();
		expect(table().getByText('587')).toBeTruthy();
	});

	it('keeps the table and split presentations a real switch', async () => {
		const { getByRole, getByText } = render(Fixture);
		await fireEvent.click(getByRole('button', { name: 'split' }));
		expect(getByText('v13 · from')).toBeTruthy();
		expect(getByText('v14 · to')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'table' }));
		expect(table().getByText('SMTP_PORT')).toBeTruthy();
	});
});
