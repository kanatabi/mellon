// The posts desk's contract, mounted: the frame's page header and toolbar, the
// shared DataTable grammar (title → metadata → status, sortable headers, 44px
// rows), the URL-driven filters (status chips/select, tags, dates), the
// pagination strip, and the share card on published rows only.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Fixture from './posts-page-fixture.svelte';

const renderWith = (data: Record<string, unknown> = {}) => render(Fixture, { data });

describe('the posts page mounts (the hydration-500 round)', () => {
	it('renders the desk without throwing', () => {
		renderWith();
		expect(screen.getByRole('heading', { name: 'Posts' })).toBeTruthy();
		expect(screen.getByRole('textbox', { name: 'Search posts' })).toBeTruthy();
	});
});

describe('the page header (§14.4)', () => {
	it('carries the title, subtitle and the page actions', () => {
		renderWith();
		expect(screen.getByRole('heading', { name: 'Posts' })).toBeTruthy();
		expect(screen.getByText('Write, publish, and tend the blog.')).toBeTruthy();
		expect(screen.getByRole('button', { name: /Import/ })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'New post' }).getAttribute('href')).toBe('/posts/new');
	});

	it('keeps the markdown import input wired', () => {
		renderWith();
		const input = screen.getByLabelText('Import a markdown file') as HTMLInputElement;
		expect(input.type).toBe('file');
		expect(input.accept).toBe('.md,.markdown,.txt');
	});
});

describe('the toolbar (§14.4)', () => {
	it('leads with the engine search', () => {
		renderWith({ q: 'ledger' });
		const search = screen.getByRole('textbox', { name: 'Search posts' }) as HTMLInputElement;
		expect(search.placeholder).toBe('Search posts: title, body, tags');
		expect(search.value).toBe('ledger');
		// the engine names its own order + full match set
		expect(screen.getByRole('status').textContent).toContain('order is relevance');
	});

	it('offers the compact status and sort selects plus Filters on desktop', () => {
		renderWith();
		expect(screen.getByRole('combobox', { name: 'Filter by status' })).toBeTruthy();
		expect(screen.getByRole('combobox', { name: 'Sort posts' })).toBeTruthy();
		expect(screen.getByRole('button', { name: /^Filters/ })).toBeTruthy();
	});

	it('renders the phone status chips as URL links (no wrap, scrollable row)', () => {
		renderWith({ statusFilter: 'draft' });
		const group = screen.getByRole('group', { name: 'Filter by status' });
		const links = within(group).getAllByRole('link');
		expect(links.map((a) => a.textContent?.trim())).toEqual([
			'All',
			'Published',
			'Draft',
			'Unpublished'
		]);
		expect(links[0]!.getAttribute('href')).toBe('/posts');
		expect(links[1]!.getAttribute('href')).toBe('/posts?status=published');
		// the active segment is marked for assistive tech, not colour alone
		const draft = links.find((a) => a.textContent?.trim() === 'Draft')!;
		expect(draft.getAttribute('aria-current')).toBe('true');
		expect(group.className).toContain('overflow-x-auto');
	});

	it('reserves Sort for the browse door and rests it under engine search', () => {
		const browse = renderWith();
		const sort = screen.getByRole('combobox', { name: 'Sort posts' });
		expect(sort.hasAttribute('disabled')).toBe(false);
		browse.unmount();

		// with ?q= lumen orders by relevance and drops sort: the select and the
		// header sort buttons both rest instead of pretending a pick applies
		renderWith({ q: 'ledger' });
		const resting = screen.getByRole('combobox', { name: 'Sort posts' });
		expect(resting.hasAttribute('disabled')).toBe(true);
		expect(resting.getAttribute('title')).toBe('relevance order while searching');
		expect(screen.queryByRole('button', { name: 'Updated' })).toBeNull();
	});
});

describe('the table (§14.4/§14.3)', () => {
	it('names its columns and keeps title before metadata before status', () => {
		renderWith();
		const table = screen.getByRole('table', { name: 'Posts' });
		const headers = within(table).getAllByRole('columnheader');
		expect(headers.map((h) => h.textContent?.trim())).toEqual([
			'Title',
			'Created',
			'Updated',
			'Published',
			'Status'
		]);
		// the default order is updated-desc; its header exposes aria-sort
		const updated = headers.find((h) => h.textContent?.trim().startsWith('Updated'))!;
		expect(updated.getAttribute('aria-sort')).toBe('descending');
	});

	it('renders every row with its meta, real dates, and Not published', () => {
		renderWith();
		const row = screen
			.getByRole('link', { name: 'On keeping a private ledger' })
			.closest('[role=row]')!;
		const cells = within(row as HTMLElement).getAllByRole('cell');
		expect(cells[0]!.textContent).toContain('Nov 29 · rev 7');
		expect(cells[1]!.textContent?.trim()).toBe('Nov 22, 2026');
		expect(cells[2]!.textContent?.trim()).toBe('Nov 29, 2026');
		expect(cells[3]!.textContent?.trim()).toBe('Nov 29, 2026');
		expect(cells[4]!.textContent).toContain('Published');

		const draftRow = screen
			.getByRole('link', { name: 'The semicolon as a pen word' })
			.closest('[role=row]')!;
		const draftCells = within(draftRow as HTMLElement).getAllByRole('cell');
		expect(draftCells[3]!.textContent?.trim()).toBe('Not published');
		expect(draftCells[4]!.textContent).toContain('Draft');
	});

	it('row links still open the editor route', () => {
		renderWith();
		const link = screen.getByRole('link', { name: 'Reading the unseal drill' });
		expect(link.getAttribute('href')).toBe('/posts/reading-the-unseal-drill');
		expect(link.closest('[role=row]')!.className).toContain('relative');
	});

	it('the status cell carries the read-only view door for every status', () => {
		renderWith();
		const cases = [
			['On keeping a private ledger', 'on-keeping-a-private-ledger'],
			['The semicolon as a pen word', 'the-semicolon-as-a-pen-word'],
			['Reading the unseal drill', 'reading-the-unseal-drill']
		] as const;
		for (const [title, slug] of cases) {
			const view = screen.getByRole('link', { name: `View ${title}` });
			expect(view.getAttribute('href')).toBe(`/posts/${slug}/view`);
			expect(view.getAttribute('title')).toBe('View post');
		}
	});
});

describe('filters (§14.4)', () => {
	it('opens the Filters popover with tag links and the date range', async () => {
		renderWith({ tag: ['estate'], from: '2026-11-01', to: '2026-11-30' });
		await fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
		const tag = await screen.findByRole('link', { name: /^estate/ });
		// the chip is a URL link; the filter state rides the query string
		expect(tag.getAttribute('href')).toContain('tag=estate');
		expect(tag.getAttribute('aria-current')).toBe('true');
		expect(screen.getByText('Dates')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe('/posts');
	});

	it('counts the active tag/date filters on the trigger', () => {
		renderWith({ tag: ['estate'], from: '2026-11-01' });
		const trigger = screen.getByRole('button', { name: /^Filters/ });
		expect(trigger.textContent).toContain('2');
	});

	it('explains an empty result and offers the way back', () => {
		renderWith({ posts: [], total: 0, q: 'zzz' });
		expect(screen.getByText('Nothing matches “zzz”')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe('/posts');
	});

	it('an empty corpus points at the first post', () => {
		renderWith({ posts: [], total: 0, totalPages: 1 });
		expect(screen.getByText('No posts yet')).toBeTruthy();
		const newPosts = screen.getAllByRole('link', { name: 'New post' });
		expect(newPosts.map((a) => a.getAttribute('href'))).toEqual(['/posts/new', '/posts/new']);
	});
});

describe('pagination', () => {
	it('prints the page window and the prev/next doors', () => {
		renderWith();
		expect(screen.getByText('1–20 of 24')).toBeTruthy();
		const next = screen.getByRole('link', { name: 'next →' });
		expect(next.getAttribute('href')).toBe('/posts?page=2');
		// page one has no previous page: a quiet, non-focusable stand-in
		expect(screen.queryByRole('link', { name: '← prev' })).toBeNull();
		expect(screen.getByText('← prev').getAttribute('aria-disabled')).toBe('true');
	});

	it('a later page links back and to the next page window', () => {
		renderWith({ page: 2, totalPages: 2 });
		expect(screen.getByText('21–24 of 24')).toBeTruthy();
		expect(screen.getByRole('link', { name: '← prev' }).getAttribute('href')).toBe('/posts');
		expect(screen.queryByRole('link', { name: 'next →' })).toBeNull();
	});
});

describe('the share card (Posts · share)', () => {
	it('published rows carry the share door; drafts and unpublished rows do not', () => {
		renderWith();
		expect(screen.getByRole('button', { name: 'Share On keeping a private ledger' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Share The semicolon as a pen word' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Share Reading the unseal drill' })).toBeNull();
	});

	it('opens the card with the public URL and real share targets', async () => {
		renderWith();
		await fireEvent.click(
			screen.getByRole('button', { name: 'Share On keeping a private ledger' })
		);
		expect(await screen.findByText('Share post')).toBeTruthy();
		expect(screen.getByText('gofar.id/posts/on-keeping-a-private-ledger')).toBeTruthy();
		const whatsapp = screen.getByRole('link', { name: 'Share on WhatsApp' });
		expect(whatsapp.getAttribute('href')).toBe(
			`https://wa.me/?text=${encodeURIComponent('https://gofar.id/posts/on-keeping-a-private-ledger')}`
		);
		// the card's own close door closes it
		await fireEvent.click(screen.getByRole('button', { name: 'Close share' }));
		await vi.waitFor(() => expect(screen.queryByText('Share post')).toBeNull());
	});

	it('hidden entirely when the console has no public site origin', () => {
		renderWith({ publicSiteUrl: null });
		expect(screen.queryByRole('button', { name: /^Share / })).toBeNull();
	});
});
