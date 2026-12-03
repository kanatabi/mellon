import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './data-table-fixture.svelte';

const table = (name: string) => screen.getByRole('table', { name });

const cards = () => [...document.body.querySelectorAll<HTMLElement>('[data-slot="data-table"]')];

const cardWhere = (predicate: (card: HTMLElement) => boolean) => cards().find(predicate)!;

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

const cardOf = (name: string) => table(name).closest<HTMLElement>('[data-slot="data-table"]')!;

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

	it('wears the 44px header band clipped to the card radius', () => {
		render(Fixture);
		const header = headerRow('Posts');
		// 40px read thin against the frames; the band is 44px now
		expect(classes(header)).toContain('h-11');
		expect(classes(header)).not.toContain('h-10');
		// a `headTone="subtle"` band must not square off the card's top corners
		expect(classes(header)).toContain('lg:rounded-t-lg');
		expect(classes(headerRow('Photos'))).toContain('lg:rounded-t-lg');
		expect(classes(headerRow('Photos'))).toContain('bg-muted');
		// non-sticky cards clip at the radius; sticky ones must not
		expect(classes(cardOf('Photos'))).toContain('overflow-hidden');
		expect(classes(cardOf('Quiet posts'))).toContain('overflow-hidden');
		expect(classes(cardOf('Posts'))).not.toContain('overflow-hidden');
	});

	it('rounds the first phone row and the last row only when it closes the card', () => {
		render(Fixture);
		// phones drop the header, so row zero is the top edge
		expect(classes(dataRows('Posts')[0]!)).toContain('max-lg:rounded-t-lg');
		expect(classes(dataRows('Posts')[1]!)).not.toContain('max-lg:rounded-t-lg');
		// without a footer the last row closes the card; with one, the footer does
		expect(classes(dataRows('Quiet posts').at(-1)!)).toContain('last:rounded-b-lg');
		expect(classes(dataRows('Posts').at(-1)!)).not.toContain('last:rounded-b-lg');
	});

	it('paints row separators with the border token, not currentColor', () => {
		render(Fixture);
		for (const row of [...dataRows('Posts'), ...dataRows('Quiet posts')]) {
			expect(classes(row)).toContain('border-b');
			// preflight defaults a bare border-b to currentColor; the token is
			// the difference between a hairline and an ink rule
			expect(classes(row)).toContain('border-border');
		}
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

	it('fires the row click and paints a wash that survives hover', async () => {
		render(Fixture);
		const row = rowOf('Posts', 'On keeping a private ledger');
		expect(classes(row)).toContain('cursor-pointer');
		expect(classes(row)).not.toContain('bg-accent');
		await fireEvent.click(row);
		expect(classes(row)).toContain('bg-accent');
		// the pinned wash replaces the kit's lighter hover and focus tints
		expect(classes(row)).toContain('hover:bg-accent');
		expect(classes(row)).toContain('focus-within:bg-accent');
		expect(classes(row)).not.toContain('hover:bg-accent/40');
		const other = rowOf('Posts', 'The semicolon as a pen word');
		expect(classes(other)).not.toContain('bg-accent');
		expect(classes(other)).toContain('hover:bg-accent/40');
	});

	it('keeps plain rows non-interactive', () => {
		render(Fixture);
		const row = rowOf('Quiet posts', 'On keeping a private ledger');
		expect(classes(row)).not.toContain('cursor-pointer');
		expect(classes(row)).not.toContain('hover:bg-accent/40');
	});

	it('closes the card edge on footer-less tables: no doubled bottom border', () => {
		render(Fixture);
		expect(classes(dataRows('Quiet posts').at(-1)!)).toContain('last:border-b-0');
		expect(classes(dataRows('Posts').at(-1)!)).not.toContain('last:border-b-0');
	});

	it('keeps the table role off the states and the footer', () => {
		render(Fixture);
		for (const card of cards()) {
			const isState = card.querySelector(
				'[data-slot="empty-state"], [data-slot="loading-state"], [data-slot="error-state"]'
			);
			if (isState) expect(card.querySelector('[role="table"]')).toBeNull();
		}
		const posts = table('Posts');
		expect(within(posts).getAllByRole('row')).toHaveLength(3);
		expect(within(posts).queryByText('2 of 2')).toBeNull();
		expect(within(cardOf('Posts')).getByText('2 of 2')).toBeTruthy();
	});

	it('renders the empty snippet in place of the list', () => {
		render(Fixture);
		const card = cardWhere((c) => c.textContent?.includes('No posts match these filters') ?? false);
		expect(within(card).getByText('No posts match these filters')).toBeTruthy();
		expect(within(card).queryAllByRole('row')).toHaveLength(0);
		expect(within(card).getByText('Clear filters').getAttribute('href')).toBe('/posts');
		expect(within(card).getByText('New post').getAttribute('href')).toBe('/posts/new');
		expect(card.querySelector('svg')).toBeTruthy();
	});

	it('falls back to a default empty that says why and what next', () => {
		render(Fixture);
		const card = cardWhere((c) => c.textContent?.includes('Nothing here yet') ?? false);
		expect(within(card).getByText(/Nothing matches this view/)).toBeTruthy();
		expect(within(card).getByText(/Clear any active filters/)).toBeTruthy();
	});

	it('replaces rows with the loading snippet while lumen answers', () => {
		render(Fixture);
		const card = cardWhere((c) => c.textContent?.includes('Reading the corpus…') ?? false);
		expect(within(card).getByText('Reading the corpus…')).toBeTruthy();
		expect(within(card).queryByText('On keeping a private ledger')).toBeNull();
		expect(within(card).getByText('Cancel')).toBeTruthy();
	});

	it('counts a loading action click', async () => {
		render(Fixture);
		expect(screen.getByText('retries: 0, cancelled: 0')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(screen.getByText('retries: 0, cancelled: 1')).toBeTruthy();
	});

	it('renders the error snippet with its verbatim detail', () => {
		render(Fixture);
		const card = cardWhere((c) => c.textContent?.includes('x-request-id') ?? false);
		expect(within(card).getByText("Couldn't reach lumen")).toBeTruthy();
		expect(within(card).getByText(/503 for \/admin-api\/posts/)).toBeTruthy();
		expect(
			within(card).getByText('503 · x-request-id 9f3c21 · retried 2× · 14:02:11')
		).toBeTruthy();
		expect(within(card).getByRole('button', { name: 'Try again' })).toBeTruthy();
	});

	it('retries from the error state', async () => {
		render(Fixture);
		const card = cardWhere((c) => c.textContent?.includes('x-request-id') ?? false);
		await fireEvent.click(within(card).getByRole('button', { name: 'Try again' }));
		expect(screen.getByText('retries: 1, cancelled: 0')).toBeTruthy();
	});

	it('lets the error state win over the loading state', () => {
		render(Fixture);
		const card = cardWhere(
			(c) =>
				(c.textContent?.includes("Couldn't reach lumen") ?? false) &&
				!(c.textContent?.includes('retried') ?? false)
		);
		expect(within(card).getByText("Couldn't reach lumen")).toBeTruthy();
		expect(within(card).queryByText('Reading the corpus…')).toBeNull();
	});

	it('renders the footer strip inside the card', () => {
		render(Fixture);
		expect(within(cardOf('Posts')).getByText('2 of 2')).toBeTruthy();
		expect(within(cardOf('Quiet posts')).queryByText('2 of 2')).toBeNull();
	});

	it('keeps the default header untouched without sort or head props', () => {
		render(Fixture);
		const posts = table('Posts');
		for (const head of within(posts).getAllByRole('columnheader')) {
			expect(head.querySelector('button')).toBeNull();
			expect(head.getAttribute('aria-sort')).toBeNull();
		}
		const label = within(posts).getByRole('columnheader', { name: 'Title' });
		expect(classes(label)).toContain('text-xs');
		expect(classes(label)).toContain('font-medium');
		expect(classes(label)).not.toContain('uppercase');
		expect(classes(headerRow('Posts'))).toContain('bg-card');
	});

	it('renders the default header sort buttons with aria-sort', async () => {
		render(Fixture);
		const sorted = table('Sorted posts');
		const updated = within(sorted).getByRole('columnheader', { name: /Updated/ });
		expect(updated.getAttribute('aria-sort')).toBe('descending');
		const updatedButton = within(updated).getByRole('button', { name: /Updated/ });
		// the 44px hit frame is the invisible overlay, not a taller button
		expect(classes(updatedButton)).toContain('touch-target');
		const title = within(sorted).getByRole('columnheader', { name: 'Title' });
		expect(title.getAttribute('aria-sort')).toBe('none');
		const status = within(sorted).getByRole('columnheader', { name: 'Status' });
		expect(status.getAttribute('aria-sort')).toBeNull();
		await fireEvent.click(within(title).getByRole('button', { name: /Title/ }));
		expect(title.getAttribute('aria-sort')).toBe('descending');
		expect(updated.getAttribute('aria-sort')).toBe('none');
	});

	it('renders a custom head from the columns array inside the kit band', async () => {
		render(Fixture);
		const photos = table('Photos');
		const head = headerRow('Photos');
		// the band chrome stays the kit's; only the cells are the page's
		expect(classes(head)).toContain('hidden');
		expect(classes(head)).toContain('lg:grid');
		expect(classes(head)).toContain('lg:grid-cols-[var(--cols)]');
		// the subtle band (headTone="subtle")
		expect(classes(head)).toContain('bg-muted');
		expect(classes(head)).not.toContain('bg-card');
		// labels and alignment arrive from the columns the snippet receives,
		// so the header cannot drift off the grid
		expect(within(photos).getAllByRole('columnheader')).toHaveLength(3);
		const file = within(photos).getByRole('columnheader', { name: 'File' });
		expect(classes(file)).toContain('uppercase');
		const size = within(photos).getByRole('columnheader', { name: 'Size' });
		expect(classes(size)).toContain('text-right');
		const created = within(photos).getByRole('columnheader', { name: /Created/ });
		expect(created.getAttribute('aria-sort')).toBe('descending');
		expect(classes(within(created).getByRole('button', { name: /Created/ }))).toContain(
			'touch-target'
		);
		await fireEvent.click(within(created).getByRole('button', { name: /Created/ }));
		expect(created.getAttribute('aria-sort')).toBe('ascending');
	});

	it('tints and slims the footer band on tone and compact', () => {
		render(Fixture);
		const photosFooter = within(cardOf('Photos')).getByText('2 images · 4.2 MB').closest('div')!;
		expect(classes(photosFooter)).toContain('bg-muted');
		expect(classes(photosFooter)).toContain('min-h-8');
		expect(classes(photosFooter)).not.toContain('min-h-11');
		const postsFooter = within(cardOf('Posts')).getByText('2 of 2').closest('div')!;
		expect(classes(postsFooter)).not.toContain('bg-muted');
		expect(classes(postsFooter)).toContain('min-h-11');
	});
});
