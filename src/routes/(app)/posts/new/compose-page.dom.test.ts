// The compose page shell (DESIGN-PORTAL §14.5): the 390 phone, 768 tablet and
// 1440 desktop anatomy built around the merged compose core. These tests pin
// the page-level regions the frames name — the head, the pane bars, the
// Write/Split/Preview band, the compose bar, and the one settings sheet — not
// the save/publish behavior (post-editor.dom.test.ts owns that net).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import PostEditor from '#lib/components/PostEditor.svelte';
import { isMobileDockHidden } from '#lib/mobile-dock.ts';
import type { PostDetailAdmin } from '#lib/api/types.ts';

const api = vi.hoisted(() => ({
	updatePost: vi.fn(),
	publishPost: vi.fn(),
	unpublishPost: vi.fn(),
	createPost: vi.fn(),
	deletePost: vi.fn(),
	createTag: vi.fn()
}));

vi.mock('#lib/api/client.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/api/client.ts')>();
	return {
		...original,
		ApiError: original.ApiError,
		client: api,
		preview: vi.fn(async () => ({ html: '<p>preview ok</p>', toc: [] }))
	};
});

const seed = (over: Partial<PostDetailAdmin> = {}): PostDetailAdmin => ({
	slug: 'a-post',
	title: 'A post',
	subtitle: 'sub',
	preview: '',
	date: '2026-12-01',
	tags: ['estate', 'infra'],
	content: '# A post\n\nbody',
	thumbnail: null,
	status: 'draft',
	readTime: 4,
	rev: 7,
	createdAt: '2026-11-22T10:00:00Z',
	publishedAt: null,
	updatedAt: '2026-11-29T14:02:00Z',
	...over
});

async function mount(over: Partial<PostDetailAdmin> = {}) {
	const result = render(PostEditor, {
		props: { post: seed(over), tags: [], photos: [], vim: false, autosaveSeconds: 60 }
	});
	await waitFor(() => expect(document.querySelector('.cm-content')).toBeTruthy());
	await tick();
	return result;
}

beforeEach(() => {
	localStorage.clear();
	for (const fn of Object.values(api)) fn.mockReset();
	api.updatePost.mockImplementation(async (_s: string, draft: PostDetailAdmin, rev: number) => ({
		...seed(),
		...draft,
		rev: rev + 1
	}));
	api.publishPost.mockImplementation(async () => seed({ status: 'published', rev: 8 }));
	api.unpublishPost.mockImplementation(async () => seed({ status: 'unpublished', rev: 9 }));
	api.createPost.mockImplementation(async (draft: PostDetailAdmin) => ({ ...seed(), ...draft }));
	api.createTag.mockImplementation(async (name: string) => ({
		name,
		posts: 0,
		featured: false,
		createdAt: '2026-12-03T10:00:00Z',
		updatedAt: '2026-12-03T10:00:00Z'
	}));
	api.deletePost.mockImplementation(async () => {});
});

afterEach(() => {
	vi.useRealTimers();
});

beforeAll(() => {
	const stub = () => ({
		finished: Promise.resolve(),
		cancel: () => {},
		onfinish: null
	});
	(HTMLElement.prototype as unknown as { animate: unknown }).animate = stub;
});

describe('the desktop shell (1440)', () => {
	it('renders the back door, the inline head, the status and the action band', async () => {
		const { container } = await mount();
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		expect(header).toBeTruthy();

		const back = within(header).getByRole('link', { name: 'Back to posts' });
		expect(back.getAttribute('href')).toBe('/posts');

		const title = within(header).getByRole('textbox', { name: 'Title' }) as HTMLInputElement;
		expect(title.value).toBe('A post');
		expect(title.className).toContain('font-brand');
		expect(within(header).getByText('Draft')).toBeTruthy();
		expect(header.textContent).toMatch(/a-post\s+·\s+4 min\s+·\s+rev 7/);

		// the wide-layout switch and the review tastes
		const layout = within(header).getByRole('toolbar', { name: 'Editor layout' });
		expect(within(layout).getByRole('button', { name: 'Write' })).toBeTruthy();
		expect(within(layout).getByRole('button', { name: 'Split' }).getAttribute('aria-pressed')).toBe(
			'true'
		);
		expect(within(layout).getByRole('button', { name: 'Preview' })).toBeTruthy();
		expect(within(header).getByRole('button', { name: 'Sync' })).toBeTruthy();
		expect(within(header).getByRole('button', { name: 'Wrap' })).toBeTruthy();
		expect(within(header).getByRole('button', { name: 'Publish' })).toBeTruthy();
	});

	it('puts the editor and preview bars on the split grid and reads the preview as the article', async () => {
		const { container } = await mount();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.getAttribute('data-pane-mode')).toBe('split');
		expect(panes.className).toContain('@min-[43rem]/editor:grid');
		expect(panes.className).toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');

		const editorBar = container.querySelector('[data-region="editor-bar"]') as HTMLElement;
		expect(editorBar.textContent).toContain('a-post.md');
		expect(editorBar.textContent).toContain('Markdown');
		expect(editorBar.textContent).toContain('words');

		const previewBar = container.querySelector('[data-region="preview-bar"]') as HTMLElement;
		expect(previewBar.textContent).toContain('preview · gofar.id');
		expect(previewBar.textContent).toContain('4 min read');

		const preview = container.querySelector('#pane-preview') as HTMLElement;
		expect(preview.textContent).toContain('A post');
		expect(preview.textContent).toContain('sub');
		expect(preview.textContent).toContain('1 Dec 2026');
		expect(preview.textContent).toContain('estate');
		expect(preview.textContent).toContain('infra');
	});

	it('the Write / Split / Preview switch collapses a pane without unmounting it', async () => {
		const { container } = await mount();
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		const layout = within(header).getByRole('toolbar', { name: 'Editor layout' });

		await fireEvent.click(within(layout).getByRole('button', { name: 'Preview' }));
		await tick();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.getAttribute('data-pane-mode')).toBe('preview');
		expect(panes.className).toContain('grid-cols-1');
		expect((container.querySelector('#pane-write') as HTMLElement).className).toContain(
			'@min-[43rem]/editor:hidden'
		);
		// both panes are still in the document; the return trip never remounts
		expect(container.querySelector('#pane-write')).toBeTruthy();
		expect(container.querySelector('#pane-preview')).toBeTruthy();

		await fireEvent.click(within(layout).getByRole('button', { name: 'Write' }));
		await tick();
		expect(panes.getAttribute('data-pane-mode')).toBe('write');
		expect((container.querySelector('#pane-preview') as HTMLElement).className).toContain(
			'@min-[43rem]/editor:hidden'
		);
	});
});

describe('the phone shell (390)', () => {
	it('keeps the 56px compose bar with tabs, word count, settings and the primary verb', async () => {
		const { container } = await mount();
		const bar = container.querySelector('[data-region="compose-bar"]') as HTMLElement;
		expect(bar).toBeTruthy();
		// the bar is the phone band; the split takes over from 43rem
		expect(bar.className).toContain('@min-[43rem]/editor:hidden');

		const tabs = within(bar).getByRole('tablist', { name: 'Editor pane' });
		expect(within(tabs).getByRole('tab', { name: 'Write' }).getAttribute('aria-selected')).toBe(
			'true'
		);
		expect(within(tabs).getByRole('tab', { name: 'Preview' })).toBeTruthy();
		await waitFor(() => expect(bar.textContent).toContain('words'));
		expect(within(bar).getByRole('button', { name: 'Open post settings' })).toBeTruthy();
		expect(within(bar).getByRole('button', { name: 'Publish' })).toBeTruthy();

		// the focus screen contract: the dock stays away on this route
		expect(isMobileDockHidden('/posts/new')).toBe(true);
	});

	it('opens the one settings sheet with the status, metadata and actions', async () => {
		const { container } = await mount();
		const bar = container.querySelector('[data-region="compose-bar"]') as HTMLElement;
		await fireEvent.click(within(bar).getByRole('button', { name: 'Open post settings' }));
		await tick();

		const dialog = await waitFor(() => {
			const el = screen.getByRole('dialog') as HTMLElement;
			expect(el).toBeTruthy();
			return el;
		});
		expect(within(dialog).getByText('Post settings')).toBeTruthy();
		expect(within(dialog).getByRole('button', { name: 'Save draft' })).toBeTruthy();
		expect(within(dialog).getByRole('button', { name: 'Publish' })).toBeTruthy();
		expect(dialog.textContent).toContain('slug');
		const slug = within(dialog).getByRole('textbox', {
			name: /slug/i
		}) as HTMLInputElement;
		expect(slug.value).toBe('a-post');
		expect(dialog.textContent).toContain('tags');
		expect(dialog.textContent).toContain('export');
	});
});

describe('the tablet shell (768)', () => {
	it('uses the two-pane split and the header action band, not the phone compose bar', async () => {
		const { container } = await mount();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.className).toContain('@min-[43rem]/editor:grid');
		expect(panes.className).toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');

		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		expect(within(header).getByRole('button', { name: 'Publish' })).toBeTruthy();
		expect(within(header).getByRole('button', { name: 'Open post settings' })).toBeTruthy();

		// the rail is the wide settings home; it is not painted at tablet width
		const rail = container.querySelector('[aria-label="Post actions and settings"]') as HTMLElement;
		expect(rail.closest('div')?.className).toContain('xl:block');
		const bar = container.querySelector('[data-region="compose-bar"]') as HTMLElement;
		expect(bar.className).toContain('@min-[43rem]/editor:hidden');
	});
});

describe('published state', () => {
	it('names the state and swaps the primary verb to Save Post', async () => {
		const { container } = await mount({
			status: 'published',
			publishedAt: '2026-11-29T14:02:00Z'
		});
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		expect(within(header).getByText('Published')).toBeTruthy();
		expect(within(header).getByRole('button', { name: 'Save Post' })).toBeTruthy();
	});
});
