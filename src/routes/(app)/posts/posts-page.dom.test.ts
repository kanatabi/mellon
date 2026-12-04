// The posts desk's contract, mounted: the frame's page header and toolbar, the
// shared DataTable grammar (title → metadata → status, sortable headers, 44px
// rows), the URL-driven filters (status chips/select, tags, dates), the
// pagination strip, and the share card on published rows only.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import Fixture from './posts-page-fixture.svelte';

const goto = vi.hoisted(() => vi.fn());
const invalidateAll = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	return { ...actual, goto, invalidateAll };
});

const api = vi.hoisted(() => ({
	getPost: vi.fn(),
	unpublishPost: vi.fn(),
	deletePost: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		status: number;
		constructor(status: number, message: string) {
			super(message);
			this.status = status;
		}
	}
	return {
		ApiError,
		errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
		client: api
	};
});

const detail = (over: Record<string, unknown> = {}) => ({
	slug: 'on-keeping-a-private-ledger',
	title: 'On keeping a private ledger',
	subtitle: 'A note on running the estate from one console.',
	preview: 'A note on running the estate from one console, and why the ledger stays private.',
	date: '2026-11-22',
	tags: ['estate', 'infra'],
	content: '# On keeping a private ledger',
	thumbnail: null,
	status: 'published',
	readTime: 4,
	rev: 7,
	createdAt: '2026-11-22T09:00:00Z',
	publishedAt: '2026-11-29T14:02:00Z',
	updatedAt: '2026-11-29T14:02:00Z',
	...over
});

const renderWith = (data: Record<string, unknown> = {}) => render(Fixture, { data });

const peek = () => screen.findByRole('complementary', { name: 'Post preview' });

afterEach(() => {
	page.url = new URL('http://localhost/');
	goto.mockReset();
	invalidateAll.mockReset();
	Object.values(api).forEach((fn) => fn.mockReset());
});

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

	it('the title keeps link semantics while previewing on activation', async () => {
		api.getPost.mockResolvedValue(
			detail({
				slug: 'reading-the-unseal-drill',
				title: 'Reading the unseal drill',
				status: 'unpublished'
			})
		);
		renderWith();
		const title = screen.getByRole('link', { name: 'Reading the unseal drill' });
		// copy-link / open-in-new-tab get the real read view
		expect(title.getAttribute('href')).toBe('/posts/reading-the-unseal-drill/view');
		expect(title.closest('[role=row]')!.className).toContain('relative');
		// aria-controls appears only while the peek it controls exists
		expect(title.hasAttribute('aria-controls')).toBe(false);
		expect(title.getAttribute('aria-expanded')).toBe('false');

		await fireEvent.click(title);
		expect(await peek()).toBeTruthy();
		expect(title.getAttribute('aria-controls')).toBe('post-peek');
		expect(title.getAttribute('aria-expanded')).toBe('true');
		// the open row carries the wash
		expect(title.closest('[role=row]')!.className).toContain('bg-accent');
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

describe('the peek (post-detail frame)', () => {
	const openLedger = async () => {
		api.getPost.mockResolvedValue(detail());
		renderWith();
		await fireEvent.click(screen.getByRole('link', { name: 'On keeping a private ledger' }));
		return peek();
	};

	it('opens from the title with the client detail read — no route change', async () => {
		const panel = await openLedger();

		expect(api.getPost).toHaveBeenCalledWith('on-keeping-a-private-ledger');
		expect(
			within(panel).getByRole('heading', { name: 'On keeping a private ledger' })
		).toBeTruthy();
		// status + tags
		expect(within(panel).getAllByText('Published').length).toBeGreaterThan(0);
		expect(within(panel).getByText('estate')).toBeTruthy();
		expect(within(panel).getByText('infra')).toBeTruthy();
		// metadata: published / slug / read / rev
		expect(within(panel).getAllByText('Nov 29, 2026').length).toBeGreaterThan(0);
		expect(within(panel).getByText('on-keeping-a-private-ledger')).toBeTruthy();
		expect(within(panel).getByText('4 min')).toBeTruthy();
		expect(within(panel).getAllByText('rev 7').length).toBeGreaterThan(0);
		// dek, emptied thumbnail, timeline
		expect(within(panel).getByText(/why the ledger stays private/)).toBeTruthy();
		expect(within(panel).getByLabelText('No cover image')).toBeTruthy();
		expect(within(panel).getByText('timeline')).toBeTruthy();
		expect(within(panel).getByText('Created')).toBeTruthy();
		// the verb opens the real editor route
		expect(within(panel).getByRole('link', { name: 'Open editor' }).getAttribute('href')).toBe(
			'/posts/on-keeping-a-private-ledger'
		);
		expect(goto).not.toHaveBeenCalled();
	});

	it('opens from a plain row click too', async () => {
		api.getPost.mockResolvedValue(
			detail({
				slug: 'reading-the-unseal-drill',
				title: 'Reading the unseal drill',
				status: 'unpublished',
				publishedAt: '2026-10-30T09:00:00Z'
			})
		);
		renderWith();
		const row = screen
			.getByRole('link', { name: 'Reading the unseal drill' })
			.closest('[role=row]')!;
		await fireEvent.click(within(row as HTMLElement).getAllByRole('cell')[1]!);

		const panel = await peek();
		expect(api.getPost).toHaveBeenCalledWith('reading-the-unseal-drill');
		expect(within(panel).getByRole('heading', { name: 'Reading the unseal drill' })).toBeTruthy();
	});

	it('closes on Escape and hands focus back to the row title', async () => {
		const panel = await openLedger();
		expect(panel).toBeTruthy();
		const title = screen.getByRole('link', { name: 'On keeping a private ledger' });
		expect(title.getAttribute('aria-expanded')).toBe('true');

		await fireEvent.keyDown(window, { key: 'Escape' });

		await waitFor(() =>
			expect(screen.queryByRole('complementary', { name: 'Post preview' })).toBeNull()
		);
		expect(title.getAttribute('aria-expanded')).toBe('false');
		await waitFor(() => expect(document.activeElement).toBe(title));
	});

	it('leaves Esc to a layered popover/listbox instead of stealing it', async () => {
		await openLedger();
		// a select/popover/palette layer over the peek owns its own dismissal
		const layer = document.createElement('div');
		layer.setAttribute('role', 'listbox');
		document.body.append(layer);

		await fireEvent.keyDown(layer, { key: 'Escape' });
		expect(screen.getByRole('complementary', { name: 'Post preview' })).toBeTruthy();

		layer.remove();
	});

	it('unpublishes through the wire and repaints its badge', async () => {
		const panel = await openLedger();
		api.unpublishPost.mockResolvedValue(detail({ status: 'unpublished' }));

		await fireEvent.click(within(panel).getByRole('button', { name: 'Unpublish' }));

		await waitFor(() =>
			expect(api.unpublishPost).toHaveBeenCalledWith('on-keeping-a-private-ledger')
		);
		expect(await within(panel).findByText('Unpublished')).toBeTruthy();
		expect(invalidateAll).toHaveBeenCalled();
		// unpublished posts are not shareable: the header door goes away
		expect(within(panel).queryByRole('button', { name: 'Share post' })).toBeNull();
		// the Unpublish verb unmounted; focus lands on the still-open panel
		await waitFor(() => expect(document.activeElement).toBe(panel));
	});

	it('deletes through the retype-to-confirm dialog and lands focus on the next row', async () => {
		const panel = await openLedger();
		api.deletePost.mockResolvedValue(undefined);
		const nextTitle = screen.getByRole('link', { name: 'The semicolon as a pen word' });

		await fireEvent.click(within(panel).getByRole('button', { name: 'Delete' }));

		const dialog = await screen.findByRole('alertdialog');
		expect(within(dialog).getByText(/Delete .On keeping a private ledger./)).toBeTruthy();
		await fireEvent.input(within(dialog).getByLabelText('confirm slug'), {
			target: { value: 'on-keeping-a-private-ledger' }
		});
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete this post' }));

		await waitFor(() => expect(api.deletePost).toHaveBeenCalledWith('on-keeping-a-private-ledger'));
		await waitFor(() =>
			expect(screen.queryByRole('complementary', { name: 'Post preview' })).toBeNull()
		);
		expect(invalidateAll).toHaveBeenCalled();
		// the deleted row is gone; focus moves to its neighbour instead of <body>
		await waitFor(() => expect(document.activeElement).toBe(nextTitle));
	});

	it('carries the same share card for a published post', async () => {
		const panel = await openLedger();
		await fireEvent.click(within(panel).getByRole('button', { name: 'Share post' }));
		expect(await screen.findByText('Share post')).toBeTruthy();
		expect(screen.getByText('gofar.id/posts/on-keeping-a-private-ledger')).toBeTruthy();
	});
});

describe('engine search focus (the keystroke remount)', () => {
	it('keeps the caret in the field and commits with reset:false', async () => {
		renderWith();
		const input = screen.getByRole('textbox', { name: 'Search posts' }) as HTMLInputElement;
		input.focus();

		await fireEvent.input(input, { target: { value: 'ledger' } });

		// the field is the SAME node and still focused (no remount mid-word)
		expect(document.activeElement).toBe(input);
		await waitFor(() => expect(goto).toHaveBeenCalled(), { timeout: 1500 });
		// SvelteKit 3's GotoOptions: `reset: false` keeps focus + scroll,
		// `replace` keeps one history entry. keepFocus/noScroll throw in dev.
		expect(goto).toHaveBeenCalledWith('/posts?q=ledger', { replace: true, reset: false });
		const opts = goto.mock.calls.at(-1)![1] as Record<string, unknown>;
		expect(opts).not.toHaveProperty('keepFocus');
		expect(opts).not.toHaveProperty('noScroll');
		expect(opts).not.toHaveProperty('replaceState');
		expect(input.value).toBe('ledger');
		expect(document.activeElement).toBe(input);
	});

	it('carries the live filters and sort into the search URL', async () => {
		page.url = new URL('http://localhost/posts?status=draft&tag=estate&sort=title&dir=asc');
		renderWith({ statusFilter: 'draft', tag: ['estate'], sort: 'title', dir: 'asc' });
		const input = screen.getByRole('textbox', { name: 'Search posts' }) as HTMLInputElement;

		await fireEvent.input(input, { target: { value: '  ledger  ' } });

		await waitFor(() => expect(goto).toHaveBeenCalled(), { timeout: 1500 });
		expect(goto.mock.calls[0]![0]).toBe(
			'/posts?status=draft&tag=estate&sort=title&dir=asc&q=ledger'
		);
	});
});
