// The tags desk, mounted: the frame's PageHeader (Tags + N tags · the
// vocabulary lumen curates.), the ink New tag door, the search + Sort · most
// used toolbar, and the four-column kit table (Tag / Posts / Last used /
// Manage, 44px rows with the stacked phone read). The create and manage
// dialogs are exercised against the real client seam.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import Fixture from './tags-page-fixture.svelte';

const api = vi.hoisted(() => ({
	createTag: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	listPosts: vi.fn()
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
		client: api
	};
});

const tag = (name: string, over: Record<string, unknown> = {}) => ({
	name,
	posts: 3,
	featured: false,
	createdAt: '2026-11-01T09:00:00Z',
	updatedAt: '2026-11-29T09:00:00Z',
	...over
});

const reset = () => {
	api.createTag.mockReset();
	api.updateTag.mockReset();
	api.deleteTag.mockReset();
	api.listPosts.mockReset();
	api.listPosts.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 25 });
};

const renderPage = (props: Record<string, unknown> = {}) => render(Fixture, { props });

describe('the tags page mounts and carries the frame header', () => {
	it('renders the title, the live vocabulary count and the New tag door', () => {
		reset();
		renderPage();
		expect(screen.getByRole('heading', { name: 'Tags' })).toBeTruthy();
		expect(screen.getByText('3 tags · the vocabulary lumen curates.')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'New tag' })).toBeTruthy();
	});

	it('names the frame columns and keeps the real row data', () => {
		reset();
		renderPage();
		const table = screen.getByRole('table', { name: 'Tags' });
		const headers = within(table).getAllByRole('columnheader');
		expect(headers.map((h) => h.textContent?.trim())).toEqual([
			'Tag',
			'Posts',
			'Last used',
			'Manage'
		]);

		expect(within(table).getByText('estate')).toBeTruthy();
		expect(within(table).getByText('14')).toBeTruthy();
		expect(within(table).getByText('Nov 29, 2026')).toBeTruthy();
		expect(within(table).getByText('Nov 09, 2026')).toBeTruthy();
		expect(within(table).getByRole('button', { name: 'Manage estate' })).toBeTruthy();
		// the phone read carries the same two facts under the tag name
		expect(within(table).getByText('14 posts · Nov 29, 2026')).toBeTruthy();
	});

	it('renders an explicit empty vocabulary, never invented rows', () => {
		reset();
		renderPage({ tags: [] });
		expect(screen.getByText('The vocabulary is empty')).toBeTruthy();
		expect(screen.queryByText('estate')).toBeNull();
	});
});

describe('the tags toolbar', () => {
	it('seeds the engine search from the URL and names the order', () => {
		reset();
		renderPage({ q: 'est', search: { items: [tag('estate')], total: 1 } });
		const search = screen.getByRole('textbox', { name: 'Search tags' }) as HTMLInputElement;
		expect(search.value).toBe('est');
		expect(search.placeholder).toBe('Search tags');
		expect(screen.getByRole('status').textContent).toContain('order is relevance');
		// relevance owns the order while q lives; the sort pick must rest
		const sort = screen.getByRole('combobox', { name: 'Sort tags' });
		expect(sort.hasAttribute('disabled')).toBe(true);
		expect(sort.getAttribute('title')).toBe('relevance order while searching');
	});

	it('shows the frame’s Sort · most used control in browse mode', () => {
		reset();
		renderPage();
		const sort = screen.getByRole('combobox', { name: 'Sort tags' });
		expect(sort.hasAttribute('disabled')).toBe(false);
		expect(sort.textContent).toContain('most used');
	});

	it('names the newest order when the URL carries it', () => {
		reset();
		renderPage({ sort: 'newest' });
		expect(screen.getByRole('combobox', { name: 'Sort tags' }).textContent).toContain('newest');
	});
});

describe('the create door', () => {
	it('posts the name through the client seam and closes on success', async () => {
		reset();
		api.createTag.mockResolvedValue(tag('observability'));
		renderPage();

		await fireEvent.click(screen.getByRole('button', { name: 'New tag' }));
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('New tag')).toBeTruthy();

		await fireEvent.input(within(dialog).getByLabelText('Name'), {
			target: { value: 'observability' }
		});
		await fireEvent.click(within(dialog).getByRole('button', { name: /Create tag/ }));

		await waitFor(() => expect(api.createTag).toHaveBeenCalledWith('observability'));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(screen.getByRole('status').textContent).toContain('created observability');
	});

	it('keeps lumen’s refusal verbatim and leaves the door open', async () => {
		reset();
		api.createTag.mockRejectedValue(new ApiError(409, 'tag exists: estate'));
		renderPage();

		await fireEvent.click(screen.getByRole('button', { name: 'New tag' }));
		const dialog = await screen.findByRole('dialog');
		await fireEvent.input(within(dialog).getByLabelText('Name'), {
			target: { value: 'estate' }
		});
		await fireEvent.click(within(dialog).getByRole('button', { name: /Create tag/ }));

		await waitFor(() =>
			expect(within(dialog).getByRole('alert').textContent).toBe('tag exists: estate')
		);
		expect(screen.getByRole('dialog')).toBeTruthy();
	});
});

describe('the manage dialog', () => {
	it('opens from the frame’s ellipsis with the tag’s settings', async () => {
		reset();
		renderPage();

		await fireEvent.click(screen.getByRole('button', { name: 'Manage estate' }));
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByRole('heading', { name: 'estate' })).toBeTruthy();
		const name = within(dialog).getByLabelText('Name') as HTMLInputElement;
		expect(name.value).toBe('estate');
		expect(within(dialog).getByRole('button', { name: 'Toggle featured' })).toBeTruthy();
		expect(await within(dialog).findByText('Used by 0 posts')).toBeTruthy();
	});

	it('renames through the client seam', async () => {
		reset();
		api.updateTag.mockResolvedValue(tag('estate-2'));
		renderPage();

		await fireEvent.click(screen.getByRole('button', { name: 'Manage estate' }));
		const dialog = await screen.findByRole('dialog');
		await fireEvent.input(within(dialog).getByLabelText('Name'), {
			target: { value: 'estate-2' }
		});
		await fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(api.updateTag).toHaveBeenCalledWith('estate', { name: 'estate-2' }));
	});
});
