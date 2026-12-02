import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './data-table-fixture.svelte';

const table = (name: string) => screen.getByRole('table', { name });

const dataRows = (name: string) =>
	within(table(name))
		.getAllByRole('row')
		.filter((row) => !row.querySelector('[role="columnheader"]'));

const headerRow = (name: string) =>
	within(table(name))
		.getAllByRole('row')
		.find((row) => row.querySelector('[role="columnheader"]'))!;

const rowOf = (name: string, text: string) =>
	within(table(name))
		.getAllByRole('row')
		.find((row) => row.textContent?.includes(text))!;

const classes = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/);

describe('the content data table', () => {
	it('renders one header row with the column labels in order', () => {
		render(Fixture);
		const heads = within(table('Posts')).getAllByRole('columnheader');
		expect(heads.map((head) => head.textContent)).toEqual([
			'Title',
			'Updated',
			'Published',
			'Status'
		]);
	});

	it('renders one row per entry, each cell keyed to its column', () => {
		render(Fixture);
		const rows = dataRows('Posts');
		expect(rows).toHaveLength(2);
		const first = rowOf('Posts', 'On keeping a private ledger');
		expect(within(first).getAllByRole('cell')).toHaveLength(4);
		expect(within(first).getByText('Nov 29, 2026')).toBeTruthy();
		expect(within(first).getByText('Nov 24, 2026')).toBeTruthy();
		expect(within(first).getByText('published')).toBeTruthy();
		expect(within(rowOf('Posts', 'The semicolon as a pen word')).getByText('No date')).toBeTruthy();
	});

	it('keeps the keyboard path in the cell, not the row', () => {
		render(Fixture);
		const link = rowOf('Posts', 'The semicolon as a pen word').querySelector('a');
		expect(link?.getAttribute('href')).toBe('/posts/semicolon');
	});

	it('gives every row the 44px hit floor and the desktop grid', () => {
		render(Fixture);
		for (const row of dataRows('Posts')) {
			expect(classes(row)).toContain('min-h-11');
			expect(classes(row)).toContain('lg:grid');
			expect(classes(row)).toContain('lg:grid-cols-[var(--cols)]');
		}
		const template = table('Posts').getAttribute('style') ?? '';
		expect(template).toContain('--cols: minmax(0,1fr) 110px 110px 96px');
	});

	it('hides the header and the mobile-dropped column below lg', () => {
		render(Fixture);
		const header = headerRow('Posts');
		expect(classes(header)).toContain('hidden');
		expect(classes(header)).toContain('lg:grid');

		const first = rowOf('Posts', 'On keeping a private ledger');
		const cells = within(first).getAllByRole('cell');
		expect(classes(cells[0]!)).toContain('max-lg:grow');
		expect(classes(cells[2]!)).toContain('max-lg:hidden');
		expect(classes(cells[1]!)).not.toContain('max-lg:hidden');
	});

	it('sticks the header only when the page asks for it', () => {
		render(Fixture);
		expect(classes(headerRow('Posts'))).toContain('lg:sticky');
		expect(classes(headerRow('Quiet posts'))).not.toContain('lg:sticky');
	});

	it("fires the row click and paints the page's rowClass wash", async () => {
		render(Fixture);
		const row = rowOf('Posts', 'On keeping a private ledger');
		expect(classes(row)).toContain('cursor-pointer');
		expect(classes(row)).not.toContain('bg-accent');
		await fireEvent.click(row);
		expect(classes(row)).toContain('bg-accent');
		expect(classes(rowOf('Posts', 'The semicolon as a pen word'))).not.toContain('bg-accent');
	});

	it('keeps plain rows non-interactive', () => {
		render(Fixture);
		const row = rowOf('Quiet posts', 'On keeping a private ledger');
		expect(classes(row)).not.toContain('cursor-pointer');
		expect(classes(row)).not.toContain('hover:bg-accent/40');
	});

	it('renders the empty snippet in place of the list', () => {
		render(Fixture);
		const empty = within(table('Empty posts'));
		expect(empty.getByText('No posts match these filters')).toBeTruthy();
		expect(empty.queryAllByRole('row')).toHaveLength(0);
		expect(empty.getByText('Clear filters').getAttribute('href')).toBe('/posts');
		expect(empty.getByText('New post').getAttribute('href')).toBe('/posts/new');
		expect(table('Empty posts').querySelector('svg')).toBeTruthy();
	});

	it('falls back to a quiet default when no empty snippet is passed', () => {
		render(Fixture);
		expect(within(table('Bare posts')).getByText('Nothing here yet')).toBeTruthy();
	});

	it('replaces rows with the loading snippet while lumen answers', () => {
		render(Fixture);
		const loading = within(table('Loading posts'));
		expect(loading.getByText('Reading the corpus…')).toBeTruthy();
		expect(loading.queryByText('On keeping a private ledger')).toBeNull();
		expect(loading.getByText('Cancel')).toBeTruthy();
	});

	it('counts a loading action click', async () => {
		render(Fixture);
		expect(screen.getByText('retries: 0, cancelled: 0')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(screen.getByText('retries: 0, cancelled: 1')).toBeTruthy();
	});

	it('renders the error snippet with its verbatim detail', () => {
		render(Fixture);
		const error = within(table('Error posts'));
		expect(error.getByText("Couldn't reach lumen")).toBeTruthy();
		expect(error.getByText(/503 for \/admin-api\/posts/)).toBeTruthy();
		expect(error.getByText('503 · x-request-id 9f3c21 · retried 2× · 14:02:11')).toBeTruthy();
		expect(error.getByRole('button', { name: 'Try again' })).toBeTruthy();
	});

	it('retries from the error state', async () => {
		render(Fixture);
		await fireEvent.click(within(table('Error posts')).getByRole('button', { name: 'Try again' }));
		expect(screen.getByText('retries: 1, cancelled: 0')).toBeTruthy();
	});

	it('lets the error state win over the loading state', () => {
		render(Fixture);
		const both = within(table('Both states'));
		expect(both.getByText("Couldn't reach lumen")).toBeTruthy();
		expect(both.queryByText('Reading the corpus…')).toBeNull();
	});

	it('renders the footer strip inside the card', () => {
		render(Fixture);
		expect(within(table('Posts')).getByText('2 of 2')).toBeTruthy();
		expect(within(table('Quiet posts')).queryByText('2 of 2')).toBeNull();
	});
});
