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

const classes = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/);

describe('Compare — the key-status table', () => {
	it('keeps one compact control row, not the old field grid', () => {
		const { getByRole, queryByText } = render(Fixture);

		// the closed pair reads the frame's `v13` ⇄ `v14`, with the swap
		// squircle between; the view segment and display switch share the row
		expect(getByRole('combobox', { name: 'From version' }).textContent?.trim()).toBe('v13');
		expect(getByRole('combobox', { name: 'To version' }).textContent?.trim()).toBe('v14');
		expect(getByRole('button', { name: 'Swap versions' })).toBeTruthy();
		expect(getByRole('group', { name: 'Presentation' })).toBeTruthy();
		expect(getByRole('button', { name: 'Show values' })).toBeTruthy();

		// the from/to/view field labels are gone; the aria names carry them
		expect(queryByText(/^from$/i)).toBeNull();
		expect(queryByText(/^to$/i)).toBeNull();
		expect(queryByText(/^view$/i)).toBeNull();

		// the path crumb is the shared Vault header's job, not the page's
		expect(document.querySelector('[data-slot="vault-path"]')).toBeNull();
	});

	it('heads the two version columns, the status column and names every key once', () => {
		const { getByRole } = render(Fixture);
		expect(getByRole('heading', { level: 1, name: 'Compare versions' })).toBeTruthy();

		const heads = [...document.querySelectorAll('th')].map((th) => th.textContent?.trim());
		expect(heads).toEqual(['Key', 'v13', 'v14', 'status']);
		expect(table().getByText('SMTP_PORT')).toBeTruthy();
		expect(table().getByText('LEGACY_TOKEN')).toBeTruthy();
	});

	it('prints absent for a missing side and fills added/removed key and value cells', () => {
		render(Fixture);
		expect(table().getAllByText('absent')).toHaveLength(2);

		const added = table().getByText('SMTP_PORT').closest('tr') as HTMLElement;
		const removed = table().getByText('LEGACY_TOKEN').closest('tr') as HTMLElement;
		const changed = table().getByText('JWT_SECRET').closest('tr') as HTMLElement;

		// the frame's solid fill lives on the data cells; the status column keeps
		// its own surface so the chip stays readable
		const addedCells = within(added).getAllByRole('cell');
		expect(addedCells.slice(0, 3).every((cell) => classes(cell).includes('bg-diff-add'))).toBe(
			true
		);
		expect(classes(addedCells[3]!)).not.toContain('bg-diff-add');

		const removedCells = within(removed).getAllByRole('cell');
		expect(removedCells.slice(0, 3).every((cell) => classes(cell).includes('bg-diff-del'))).toBe(
			true
		);
		expect(classes(removedCells[3]!)).not.toContain('bg-diff-del');

		expect(classes(changed)).toContain('bg-accent-amber/10');
	});

	it('states each key’s status in the status column', () => {
		render(Fixture);
		const rowStatus = (key: string) =>
			within(table().getByText(key).closest('tr') as HTMLElement)
				.getAllByRole('cell')[3]!
				.textContent?.trim();

		expect(rowStatus('SMTP_PORT')).toBe('added');
		expect(rowStatus('LEGACY_TOKEN')).toBe('removed');
		expect(rowStatus('JWT_SECRET')).toBe('changed');
		expect(rowStatus('DATABASE_URL')).toBe('same');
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
