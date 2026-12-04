// The compose page shell (DESIGN-PORTAL §14.5): the 390 phone, 768 tablet and
// 1440 desktop anatomy built around the merged compose core. These tests pin
// the page-level regions the frames name — the head, the pane bars, the
// Write/Split/Preview band, the compose bar, and the one settings sheet — not
// the save/publish behavior (post-editor.dom.test.ts owns that net).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import PostEditor from '#lib/components/PostEditor.svelte';
import { preview } from '#lib/api/client.ts';
import { isMobileDockHidden } from '#lib/mobile-dock.ts';
import type { PostDetailAdmin } from '#lib/api/types.ts';

const previewMock = vi.mocked(preview);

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

async function retitle(value: string) {
	const title = document.querySelector('input[aria-label="Title"]') as HTMLInputElement;
	title.value = value;
	title.dispatchEvent(new Event('input', { bubbles: true }));
	await tick();
}

beforeEach(() => {
	localStorage.clear();
	for (const fn of Object.values(api)) fn.mockReset();
	previewMock.mockReset();
	previewMock.mockImplementation(async () => ({ html: '<p>preview ok</p>', toc: [] }));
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
	vi.restoreAllMocks();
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
		// the rail owns the verb at 1440 (the head band ends at the switch)
		const rail = container.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;
		expect(within(rail).getByRole('button', { name: 'Publish' })).toBeTruthy();
	});

	it('puts the editor and preview bars on the split grid and reads the preview as the article', async () => {
		const { container } = await mount();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.getAttribute('data-pane-mode')).toBe('split');
		expect(
			(container.querySelector('#pane-write') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');
		expect(
			(container.querySelector('#pane-preview') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');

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
		// calendar date, not UTC midnight (the TZ blocker): 1 Dec stays 1 Dec
		expect(preview.textContent).toContain('1 Dec 2026');
		expect(preview.textContent).toContain('estate');
		expect(preview.textContent).toContain('infra');
	});

	it('connects the preview header to the preview body as ONE card (owner QA 2026-12-03)', async () => {
		const { container } = await mount();
		const pane = container.querySelector('#pane-preview') as HTMLElement;
		const bar = pane.querySelector('[data-region="preview-bar"]') as HTMLElement;
		const body = pane.querySelector('.preview') as HTMLElement;

		// the pane is the card: one rounded, bordered surface around bar + body
		expect(pane.className).toContain('@min-[43rem]/editor:rounded-lg');
		expect(pane.className).toContain('@min-[43rem]/editor:border');
		expect(pane.className).toContain('@min-[43rem]/editor:bg-card');
		// both bands are direct children of that one card
		expect(bar.parentElement).toBe(pane);
		expect(body.parentElement).toBe(pane);
		// the header keeps its bottom hairline; the body's top is square
		expect(bar.className).toContain('border-b');
		expect(body.className).not.toContain('rounded-lg');
		expect(body.className).not.toContain('editor:border');
	});

	it('gives the settings rail the frame card treatment (owner QA 2026-12-03)', async () => {
		const { container } = await mount();
		const rail = container.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;
		expect(rail.className).toContain('rounded-lg');
		expect(rail.className).toContain('border border-border');
		expect(rail.className).toContain('bg-card');
	});

	it('renders the title inline and the subtitle as a rail field', async () => {
		const { container } = await mount();
		const title = container.querySelector('input[aria-label="Title"]') as HTMLInputElement;
		// the head keeps the single-line underline grammar: no rounded box,
		// no full border
		expect(title.className).toContain('border-0');
		expect(title.className).toContain('border-b');
		expect(title.className).toContain('rounded-none');
		expect(title.className).not.toContain('rounded-md');
		expect(title.className).not.toContain('border border-transparent');
		// the dek is a rail field now, not a second header input
		const rail = container.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;
		const subtitle = rail.querySelector('input[aria-label="Subtitle"]') as HTMLInputElement;
		expect(subtitle).toBeTruthy();
		expect(subtitle.className).toContain('rounded-md');
		expect(subtitle.className).toContain('bg-muted/40');
		expect(container.querySelector('[data-region="compose-header"]')!.contains(subtitle)).toBe(
			false
		);
	});

	it('keeps the title field and Draft badge on ONE non-wrapping row (owner QA 2026-12-03)', async () => {
		const { container } = await mount();
		const title = container.querySelector('input[aria-label="Title"]') as HTMLInputElement;
		const row = title.parentElement as HTMLElement;
		const badge = within(row).getByText('Draft');
		// the field flexes to the row's free space; the badge never shrinks.
		// No estimate-based fixed width (the 390 wrap regression came from it).
		expect(row.className).toContain('flex-nowrap');
		expect(row.className).not.toContain('flex-wrap');
		expect(title.className).toContain('flex-1');
		expect(title.className).toContain('min-w-0');
		expect(title.style.width).toBe('');
		expect(badge.parentElement).toBe(row);
		expect(badge.getAttribute('data-slot')).toBe('status-badge');
		expect(badge.className).toContain('shrink-0');
	});

	it('keeps a 42-char title shrinkable and the badge in the row at 768/1440', async () => {
		// owner QA round 2: `field-sizing: content` let a long title consume
		// the row and push Draft into the action band (41px at 768, 52px at
		// 1440). The class contract must keep BOTH the field shrinkable and
		// the badge outside the actions. happy-dom computes no layout; the
		// row/badge geometry is measured in Chromium (see the round report).
		const { container } = await mount();
		await retitle('On keeping a private ledger while it grows');
		const title = container.querySelector('input[aria-label="Title"]') as HTMLInputElement;
		const row = title.parentElement as HTMLElement;
		const badge = within(row).getByText('Draft');
		const actions = container.querySelector('[data-region="compose-actions"]') as HTMLElement;

		expect(title.value).toHaveLength(42);
		// shrinkable at EVERY width: the flex-1 basis + min-w-0, and none of
		// the content-sizing pair that made long titles unshrinkable
		expect(title.className).toContain('flex-1');
		expect(title.className).toContain('min-w-0');
		expect(title.className).not.toContain('field-sizing');
		expect(title.className).not.toContain('flex-none');
		// the badge is in the title row, never inside the action band
		expect(badge.parentElement).toBe(row);
		expect(badge.className).toContain('shrink-0');
		expect(actions.contains(badge)).toBe(false);
		expect(row.className).toContain('flex-nowrap');
	});

	it('the Write / Split / Preview switch collapses a pane to 0fr without unmounting it', async () => {
		const { container } = await mount();
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		const layout = within(header).getByRole('toolbar', { name: 'Editor layout' });

		await fireEvent.click(within(layout).getByRole('button', { name: 'Preview' }));
		await tick();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.getAttribute('data-pane-mode')).toBe('preview');
		// the invariant is a 0fr track + a state marker, never display:none
		expect(panes.className).toContain('grid-cols-[minmax(0,0fr)_minmax(0,1fr)]');
		expect(
			(container.querySelector('#pane-write') as HTMLElement).getAttribute('data-collapsed')
		).toBe('true');
		// both panes are still in the document; the return trip never remounts
		expect(container.querySelector('#pane-write')).toBeTruthy();
		expect(container.querySelector('#pane-preview')).toBeTruthy();
		expect(
			(container.querySelector('#pane-preview') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');

		await fireEvent.click(within(layout).getByRole('button', { name: 'Write' }));
		await tick();
		expect(panes.getAttribute('data-pane-mode')).toBe('write');
		expect(
			(container.querySelector('#pane-preview') as HTMLElement).getAttribute('data-collapsed')
		).toBe('true');
		expect(
			(container.querySelector('#pane-write') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');
		expect(container.querySelector('#pane-write')).toBeTruthy();
		expect(container.querySelector('#pane-preview')).toBeTruthy();
	});

	it('publishes from the rail primary on desktop through the same gate', async () => {
		const { container } = await mount();
		await retitle('Rail publish');
		const rail = container.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;

		await fireEvent.click(within(rail).getByRole('button', { name: 'Publish' }));
		await tick();
		const dialog = screen.getByRole('alertdialog');
		expect(dialog.textContent).toContain('Publish changes?');

		await fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
		await waitFor(() => expect(api.publishPost).toHaveBeenCalledWith('a-post'));
	});

	it('exports the article body only, with one title, in every pane mode', async () => {
		previewMock.mockImplementation(async () => ({
			html: '<h1>A post</h1><p>body</p>',
			toc: []
		}));
		const { container } = await mount();
		await waitFor(() =>
			expect(container.querySelector('#pane-preview .prose')?.textContent).toContain('body')
		);

		const write = vi.fn();
		const open = vi.spyOn(window, 'open').mockReturnValue({
			document: { write, close: vi.fn() },
			focus: vi.fn(),
			print: vi.fn()
		} as unknown as Window);

		const exportBtn = screen.getByRole('button', { name: 'Save as PDF' });
		await fireEvent.click(exportBtn);
		await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
		const liveHtml = write.mock.calls[0][0] as string;
		expect(liveHtml.match(/<h1/g) ?? []).toHaveLength(1);
		expect(liveHtml).toContain('<p>body</p>');
		expect(liveHtml).not.toContain('preview-article');
		expect(liveHtml).not.toContain('1 Dec 2026');

		// Write-only exports the same body from the wire — no pane shell leaks
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		await fireEvent.click(
			within(within(header).getByRole('toolbar', { name: 'Editor layout' })).getByRole('button', {
				name: 'Write'
			})
		);
		await fireEvent.click(exportBtn);
		await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
		const wireHtml = write.mock.calls[1][0] as string;
		expect(wireHtml.match(/<h1/g) ?? []).toHaveLength(1);
		expect(wireHtml).toContain('<p>body</p>');
		expect(wireHtml).not.toContain('preview-article');
		open.mockRestore();
	});
});

describe('the phone shell (390)', () => {
	it('keeps the compose bar with tabs, word count, settings and the primary verb', async () => {
		const { container } = await mount();
		const bar = container.querySelector('[data-region="compose-bar"]') as HTMLElement;
		expect(bar).toBeTruthy();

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

	it('publishes from the phone bar primary through the confirm gate', async () => {
		const { container } = await mount();
		await retitle('Phone publish');
		const bar = container.querySelector('[data-region="compose-bar"]') as HTMLElement;

		await fireEvent.click(within(bar).getByRole('button', { name: 'Publish' }));
		await tick();
		const dialog = screen.getByRole('alertdialog');
		expect(dialog.textContent).toContain('Publish changes?');

		await fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
		await waitFor(() => expect(api.publishPost).toHaveBeenCalledWith('a-post'));
		expect(api.updatePost).toHaveBeenCalledWith(
			'a-post',
			expect.objectContaining({ title: 'Phone publish' }),
			7
		);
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
	it('uses the two-pane split, the header verb and kebab, and no layout switch', async () => {
		const { container } = await mount();
		const panes = container.querySelector('[data-region="compose-panes"]') as HTMLElement;
		expect(panes.getAttribute('data-pane-mode')).toBe('split');
		expect(
			(container.querySelector('#pane-write') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');
		expect(
			(container.querySelector('#pane-preview') as HTMLElement).getAttribute('data-collapsed')
		).toBe('false');

		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		const publish = within(header).getByRole('button', { name: 'Publish' });
		expect(publish.className).toContain('h-9'); // 36px visible, per the frame
		expect(publish.className).toContain('touch-target'); // 44px hit
		expect(within(header).getByRole('button', { name: 'Open post settings' })).toBeTruthy();

		// the tablet frame has no Write/Split/Preview switch; the rail arrives at lg
		const layout = within(header).getByRole('toolbar', { name: 'Editor layout' });
		expect(layout.className).toContain('hidden');
		expect(layout.className).toContain('lg:flex');
		const rail = container.querySelector('[aria-label="Post actions and settings"]') as HTMLElement;
		expect(rail.closest('div')?.className).toContain('lg:block');
	});
});

describe('published state', () => {
	it('names the state and swaps the rail verb to Save Post', async () => {
		const { container } = await mount({
			status: 'published',
			publishedAt: '2026-11-29T14:02:00Z'
		});
		const header = container.querySelector('[data-region="compose-header"]') as HTMLElement;
		expect(within(header).getByText('Published')).toBeTruthy();
		const rail = container.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;
		expect(within(rail).getByRole('button', { name: 'Save Post' })).toBeTruthy();
	});
});
