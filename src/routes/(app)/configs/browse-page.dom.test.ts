// Browse: the estate matrix, the app filter and the onboard door. The
// desktop matrix and the phone card stack render from the same rows, so the
// assertions scope to the visible desktop table where both exist.
import { render, within } from '@testing-library/svelte';
import { fireEvent } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './browse-page-fixture.svelte';

const desktop = (container: HTMLElement) => {
	const table = container.querySelector('[role="table"]');
	expect(table, 'the desktop matrix').toBeTruthy();
	return within(table as HTMLElement);
};

describe('Browse — the estate matrix', () => {
	it('names the page for assistive tech and prints the env columns in rank order', () => {
		const { container, getByRole } = render(Fixture);
		expect(getByRole('heading', { level: 1, name: 'Secrets summary' })).toBeTruthy();

		const headers = [...container.querySelectorAll('[role="columnheader"]')].map((h) =>
			h.textContent?.trim()
		);
		expect(headers).toEqual(['App', 'shared', 'dev', 'staging', 'production']);
	});

	it('renders a row per app and deep-links every version cell to Values', () => {
		const { container } = render(Fixture);
		const table = desktop(container);

		expect(table.getByRole('link', { name: 'lumen' })).toBeTruthy();
		expect(table.getByRole('link', { name: 'mellon' })).toBeTruthy();
		const cells = [
			...(container.querySelector('[role="table"]') as HTMLElement).querySelectorAll('a')
		]
			.map((a) => a.getAttribute('href'))
			.filter((href): href is string => !!href && href.includes('/configs/vault?'));
		expect(cells).toContain('/configs/vault?app=lumen&env=production');
		expect(cells).toContain('/configs/vault?app=mellon&env=staging');
	});

	it('tells the pin lock, the drift and the empty-key counts in the row', () => {
		const { container, getAllByText, getByText } = render(Fixture);
		desktop(container);

		// lumen production is pinned below head: the pin chip and the cell hue
		expect(getAllByText(/pinned v13/).length).toBeGreaterThan(0);
		expect(getAllByText('trails').length).toBeGreaterThan(0);
		expect(getAllByText(/○ 2 empty/).length).toBeGreaterThan(0);
		expect(getByText(/pin vN = write lock/)).toBeTruthy();
	});

	it('filters the matrix by app name and owns an explicit no-match state', async () => {
		const { container, getByLabelText, queryByText, getAllByText } = render(Fixture);
		const filter = getByLabelText('Filter apps');

		await fireEvent.input(filter, { target: { value: 'lum' } });
		expect(desktop(container).getByRole('link', { name: 'lumen' })).toBeTruthy();
		expect(queryByText('earendil')).toBeNull();

		await fireEvent.input(filter, { target: { value: 'zzz' } });
		expect(getAllByText('No app matches').length).toBeGreaterThan(0);
	});

	it('seats the filter in the toolbar, anchored beside the + App door (never centered)', () => {
		const { container, getByLabelText, getByRole } = render(Fixture);
		const filter = getByLabelText('Filter apps');
		const seat = filter.closest('[data-slot="app-filter"]') as HTMLElement;
		const toolbar = container.querySelector('[data-slot="browse-toolbar"]') as HTMLElement;

		expect(toolbar).toBeTruthy();
		expect(seat).toBeTruthy();
		const seatClasses = (seat.getAttribute('class') ?? '').split(/\s+/);
		// the frame anchors the filter + verb as a right-edge pair: no grow (the
		// old grow+ml-auto split the free space and produced a centered island)
		expect(seatClasses).toContain('sm:ml-auto');
		expect(seatClasses).toContain('sm:w-72');
		expect(seatClasses).not.toContain('grow');
		expect(toolbar.lastElementChild).toBe(getByRole('button', { name: 'App' }));
	});

	it('keeps the + App door and opens the onboard dialog', async () => {
		const { getByRole, getByLabelText } = render(Fixture);
		await fireEvent.click(getByRole('button', { name: 'App' }));
		expect(getByRole('dialog', { name: 'Onboard app namespace' })).toBeTruthy();
		expect(getByLabelText('app name')).toBeTruthy();
	});
});
