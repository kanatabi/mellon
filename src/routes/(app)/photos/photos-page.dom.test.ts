// The photos list page MOUNTS — the v4.0.0 production 500 was a hydration
// throw (`bind:ref={undefined}` against Button's `ref = $bindable(null)`),
// invisible to every gate: SSR never runs bindings, build doesn't execute,
// and no test constructed the page. A route-mount smoke is the layer that
// catches this class. (users-page.dom.test.ts is the pattern.)
//
// The fidelity round adds the desk grammar: the gallery toolbar, the kit
// DataTable (subtle head, sortable CREATED, tinted compact footer) and the
// upload dialog. These tests render the REAL page against stubbed load data.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import Fixture from './photos-page-fixture.svelte';

interface FixturePhoto {
	id: string;
	src: string;
	alt: string;
	width: number;
	height: number;
	gallery: boolean;
	collection: string | null;
	createdAt: string;
}

const photo = (id: string, over: Partial<FixturePhoto> = {}): FixturePhoto => ({
	id,
	src: `/api/media/${id}.webp`,
	alt: `Photo ${id}`,
	width: 2400,
	height: 1600,
	gallery: false,
	collection: null,
	createdAt: '2026-11-29',
	...over
});

const photos = [
	photo('a', { alt: 'Earendil at dusk', gallery: true, collection: 'Vacation' }),
	photo('b', { alt: 'Unseal drill notes', gallery: true, collection: 'Estate' }),
	photo('c', { alt: 'The rack, lit' }),
	photo('d', { alt: 'Ledger scan' })
];

const collections = [
	{ name: 'Vacation', photos: 1 },
	{ name: 'Estate', photos: 1 }
];

const renderPage = (props: Record<string, unknown> = {}) =>
	render(Fixture, { props: { photos, collections, ...props } });

const tableOf = () => screen.getByRole('table', { name: 'Photos' });

beforeEach(() => localStorage.clear());

describe('the photos page mounts (the hydration-500 round)', () => {
	it('renders the darkroom without throwing', () => {
		const { getByRole } = render(Fixture);
		expect(getByRole('heading', { name: 'Photos' })).toBeTruthy();
		expect(getByRole('textbox')).toBeTruthy(); // the search field
	});
});

describe('the photos desk toolbar (§14.4)', () => {
	it('renders the search field, gallery chips and the result count', () => {
		renderPage();
		expect(screen.getByRole('textbox', { name: 'Search photos' })).toBeTruthy();

		const all = screen.getByRole('link', { name: 'All' });
		expect(all.getAttribute('href')).toBe('/photos');
		expect(all.getAttribute('aria-current')).toBe('true'); // no gallery filter

		expect(screen.getByRole('link', { name: /in gallery/ }).getAttribute('href')).toBe(
			'/photos?gallery=1'
		);
		expect(screen.getByRole('link', { name: /out/ }).getAttribute('href')).toBe(
			'/photos?gallery=0'
		);

		expect(screen.getByText('4 images')).toBeTruthy();
	});

	it('marks the active gallery axis and offers the clear-filter escape', () => {
		renderPage({ gallery: true });
		expect(screen.getByRole('link', { name: /in gallery/ }).getAttribute('aria-current')).toBe(
			'true'
		);
		expect(screen.getByRole('link', { name: /clear/ }).getAttribute('href')).toBe('/photos');
	});

	it('keeps Collection, Created and Sort in the toolbar and drops the desktop aside', () => {
		renderPage();
		// the old right rail is gone: no complementary landmark, no collapse verb
		expect(screen.queryByRole('complementary', { name: 'Photo filters' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Collapse filters' })).toBeNull();
		// the frame's one horizontal row carries all three compact controls
		expect(screen.getByRole('button', { name: 'Collection: All' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Created: Any time' })).toBeTruthy();
		expect(screen.getByRole('combobox', { name: 'Sort photos' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Select all' })).toBeTruthy();
		expect(screen.getByText('4 images')).toBeTruthy();
	});

	it('opens the Collection popover with the OR chips, URL-driven', async () => {
		renderPage();
		await fireEvent.click(screen.getByRole('button', { name: 'Collection: All' }));
		const vacation = await screen.findByRole('link', { name: /Vacation/ });
		expect(vacation.getAttribute('href')).toBe('/photos?collection=Vacation');
		expect(screen.getByRole('link', { name: /Uncategorized/ })).toBeTruthy();
	});

	it('drops the drag/keyboard reorder affordance from the phone filter sheet', async () => {
		renderPage();
		await fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
		const sheet = await screen.findByRole('dialog', { name: 'Photo filters' });
		const panes = sheet.querySelectorAll<HTMLElement>('article[data-pane]');
		expect(panes).toHaveLength(3);
		for (const pane of panes) {
			expect(pane.getAttribute('aria-label')).not.toContain('Alt+arrows');
			expect(pane.hasAttribute('tabindex')).toBe(false);
			expect(pane.getAttribute('draggable')).toBe('false');
		}
	});

	it('pauses the desktop Created window and Sort while engine search owns the order', () => {
		renderPage({ q: 'dusk' });
		const created = screen.getByRole('button', { name: 'Created: Any time' });
		const paused = created.closest<HTMLElement>('[inert]');
		expect(paused, `inert ancestor missing for ${created.outerHTML}`).toBeTruthy();
		expect(paused!.getAttribute('class'), 'opacity').toContain('opacity-40');
		const sort = screen.getByRole('combobox', { name: 'Sort photos' });
		expect(
			sort.hasAttribute('disabled') ||
				sort.hasAttribute('data-disabled') ||
				sort.getAttribute('aria-disabled') === 'true',
			`sort: ${sort.outerHTML}`
		).toBe(true);
	});

	it('keeps the date presets off the closed toolbar row (one All, one line)', () => {
		renderPage();
		expect(screen.queryByRole('button', { name: '7d' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
		// the gallery axis is the only "All" on the row
		expect(screen.getByRole('link', { name: 'All' })).toBeTruthy();
	});

	it('opens the Created popover on the first click and keeps its presets inside it', async () => {
		renderPage();
		await fireEvent.click(screen.getByRole('button', { name: 'Created: Any time' }));
		const week = await screen.findByRole('button', { name: '7d' });
		const panel = week.closest<HTMLElement>('[data-slot="popover-content"]');
		// H1: the presets must live INSIDE the popover, not above the trigger
		expect(panel).toBeTruthy();
		expect(within(panel!).getAllByRole('grid').length).toBeGreaterThan(0);
	});

	it('renders one tile per photo with its metadata line', () => {
		renderPage();
		// the image is the keyboard door to the detail view
		expect(
			screen
				.getByRole('link', { name: 'Open Earendil at dusk in detail view' })
				.getAttribute('href')
		).toBe('/photos/a');
		// dimensions and created date are the tile's metadata line
		expect(screen.getAllByText('2400×1600 · 29 Nov 2026')).toHaveLength(4);
		// the gallery eye is a pressed control, not decoration
		expect(
			screen.getByRole('button', { name: 'Remove Earendil at dusk from gallery' })
		).toBeTruthy();
	});

	it('select-all opens the bulk bar and counts the selection', async () => {
		renderPage();
		await fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
		const bar = screen.getByRole('toolbar', { name: 'Bulk curation' });
		expect(within(bar).getByText('4 selected')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Deselect all' })).toBeTruthy();
	});
});

describe('the photos table (§14.3)', () => {
	beforeEach(() => localStorage.setItem('mellon.view.photos', 'table'));

	it('renders the kit table with the subtle 10px uppercase head', () => {
		renderPage();
		const table = tableOf();
		const heads = within(table).getAllByRole('columnheader');
		expect(heads.map((head) => head.textContent?.trim())).toEqual([
			'Select',
			'Photo',
			'Alt',
			'Collection',
			'Gallery',
			'Dimensions',
			'Created'
		]);
		for (const head of heads) {
			const classes = head.getAttribute('class') ?? '';
			expect(classes).toContain('uppercase');
			expect(classes).toContain('text-[10px]');
		}
		// header + four rows, and the 44px row floor from the kit
		const rows = within(table).getAllByRole('row');
		expect(rows).toHaveLength(5);
		expect(rows[1]!.getAttribute('class')).toContain('min-h-11');
	});

	it('sorts CREATED with aria-sort on the columnheader', () => {
		renderPage();
		const created = within(tableOf()).getByRole('columnheader', { name: /Created/ });
		expect(created.getAttribute('aria-sort')).toBe('descending');
		expect(within(created).getByRole('button', { name: /Created/ })).toBeTruthy();
	});

	it('reports ascending when the URL says oldest first', () => {
		renderPage({ dir: 'asc' });
		const created = within(tableOf()).getByRole('columnheader', { name: /Created/ });
		expect(created.getAttribute('aria-sort')).toBe('ascending');
	});

	it('keeps CREATED neutral while another column sorts', () => {
		renderPage({ sort: 'title', dir: 'asc' });
		const created = within(tableOf()).getByRole('columnheader', { name: /Created/ });
		expect(created.getAttribute('aria-sort')).toBe('none');
	});

	it('renders the tinted compact footer with the counts and the order', () => {
		renderPage();
		const card = tableOf().closest<HTMLElement>('[data-slot="data-table"]')!;
		const count = within(card).getByText(/4 images · 2 in gallery · 2 out/);
		const band = count.closest('div')!;
		expect(band.getAttribute('class')).toContain('bg-muted');
		expect(band.getAttribute('class')).toContain('min-h-8');
		expect(within(card).getByText('created · newest first')).toBeTruthy();
	});

	it('lists each photo as a row with its file and metadata', () => {
		renderPage();
		const row = within(tableOf())
			.getAllByRole('row')
			.find((candidate) => candidate.textContent?.includes('Earendil at dusk'))!;
		expect(within(row).getByText('a.webp')).toBeTruthy();
		expect(within(row).getByText('2400×1600')).toBeTruthy();
		expect(within(row).getByText('29 Nov 2026')).toBeTruthy();
	});
});

describe('the photos empty state', () => {
	it('says why the library is empty and offers the upload door', () => {
		renderPage({ photos: [], total: 0 });
		expect(screen.getByText('The darkroom is empty')).toBeTruthy();
		expect(screen.getByRole('button', { name: /Upload an image/ })).toBeTruthy();
	});

	it('names the search term when nothing matches', () => {
		renderPage({ photos: [], total: 0, q: 'dusk' });
		expect(screen.getByText('Nothing matches “dusk”')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe(
			'/photos'
		);
	});
});

describe('the upload door', () => {
	it('offers the page action that opens the one upload path', () => {
		renderPage();
		expect(screen.getByRole('button', { name: /Upload/ })).toBeTruthy();
	});
});
