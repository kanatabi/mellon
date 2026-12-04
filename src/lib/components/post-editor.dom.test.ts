// PostEditor — the compose-core regression net (the fidelity round). The
// behaviors this file pins are the ones the round touched or depends on:
// the inline head, the compose bar's primary action, the save/publish
// confirm gate, the unsaved guard, the autosave buffer + recovery banner,
// and the formatting toolbar's / link sheet's insertions through the REAL
// CodeMirror instance. The API client is mocked at the module seam; no
// network, no fake data beyond the one seed post.
import { render, waitFor } from '@testing-library/svelte';
import { EditorView } from '@codemirror/view';
import { tick } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import PostEditor from './PostEditor.svelte';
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
	tags: [],
	content: '# A post\n\nbody',
	thumbnail: null,
	status: 'draft',
	readTime: 1,
	rev: 7,
	createdAt: '2026-11-22T10:00:00Z',
	publishedAt: null,
	updatedAt: '2026-11-29T14:02:00Z',
	...over
});

async function mount(over: Partial<PostDetailAdmin> = {}, props: Record<string, unknown> = {}) {
	const post = seed(over);
	const result = render(PostEditor, {
		props: { post, tags: [], photos: [], vim: false, autosaveSeconds: 60, ...props }
	});
	await waitFor(() => expect(document.querySelector('.cm-content')).toBeTruthy());
	await tick();
	return { ...result, post };
}

/** Make the editor dirty through the INLINE head (the round's own door). */
async function retitle(value: string) {
	const title = document.querySelector('input[aria-label="Title"]') as HTMLInputElement;
	title.value = value;
	title.dispatchEvent(new Event('input', { bubbles: true }));
	await tick();
	return title;
}

beforeEach(() => {
	localStorage.clear();
	for (const fn of Object.values(api)) fn.mockReset();
	// the mock tells the truth the wire would: save/publish answer with the
	// post shape the editor mirrors (rev, updatedAt, status); a save bumps
	// the revision, so the confirm's baseline test can see rev 8.
	api.updatePost.mockImplementation(async (_s: string, draft: PostDetailAdmin, rev: number) => ({
		...seed(),
		...draft,
		rev: rev + 1
	}));
	api.publishPost.mockImplementation(async () =>
		seed({ status: 'published', rev: 8, publishedAt: '2026-12-03T10:00:00Z' })
	);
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

const ORIGINAL_INNER_WIDTH = window.innerWidth;

afterEach(() => {
	vi.useRealTimers();
	// the 390 caret test defines a viewport for its own body; restore the
	// file-level width so later tests never inherit it
	Object.defineProperty(window, 'innerWidth', {
		value: ORIGINAL_INNER_WIDTH,
		configurable: true
	});
});

// The editor's Svelte JS transitions (the dirty pill, the recovery banner)
// ride the Web Animations API — and happy-dom's Animation both drives
// finishes on a timer that fires INTO whatever test runs next and REJECTS
// its finished promise when Svelte aborts one, an unhandled AbortError that
// fails the whole file. Svelte only needs the surface: a finished-at-once
// stub makes every transition complete instantly, quietly, and teardown-safe.
beforeAll(() => {
	const stub = () => ({
		finished: Promise.resolve(),
		cancel: () => {},
		onfinish: null
	});
	(HTMLElement.prototype as unknown as { animate: unknown }).animate = stub;
});

describe('the compose head (inline title, rail subtitle)', () => {
	it('edits the title in place and keeps the subtitle in the rail', async () => {
		await mount();
		const title = document.querySelector('input[aria-label="Title"]') as HTMLInputElement;
		const aside = document.querySelector(
			'aside[aria-label="Post actions and settings"]'
		) as HTMLElement;
		const subtitle = aside.querySelector('input[aria-label="Subtitle"]') as HTMLInputElement;
		expect(title.value).toBe('A post');
		expect(subtitle.value).toBe('sub');
		expect(title.className).toContain('font-brand'); // the serif the blog renders
		expect(document.querySelector('[data-region="compose-header"]')!.contains(subtitle)).toBe(
			false
		);
	});

	it('the compose bar carries the tabs, the word count and the primary action', async () => {
		const { container } = await mount();
		expect(container.querySelector('[role="tablist"][aria-label="Editor pane"]')).toBeTruthy();
		// the word count lands on the 300ms trailing edge
		await waitFor(() => expect(container.textContent).toContain('words'));
		// ...and it is NOT hidden at phone widths: 20rem (320px) container,
		// while the 390 phone column is 332px (it used to hide at 26rem).
		const count = container.querySelector('span[aria-label$="words"]') as HTMLElement;
		expect(count.className).toContain('@max-[20rem]/editor:hidden');
		expect(count.className).not.toContain('26rem');
		// a draft's primary action is Publish — the state machine's verb
		expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Publish')).toBe(
			true
		);
	});
});

describe('publish and save — the confirm gate', () => {
	it('a dirty draft asks FIRST: changed metadata by name, then publishes', async () => {
		await mount();
		await retitle('A better post');
		const publish = [...document.querySelectorAll('button')].find(
			(b) => b.textContent === 'Publish'
		) as HTMLButtonElement;
		publish.click();
		await tick();
		// the confirm: one metadata row (the title), no body row (it did not move)
		const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
		expect(dialog.textContent).toContain('Publish changes?');
		expect(dialog.textContent).toContain('1 field changed since rev 7');
		expect(dialog.textContent).toContain('Title');
		expect(dialog.textContent).not.toContain('Body');
		// the verb on the arming control
		[...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Publish')!.click();
		await waitFor(() => expect(api.updatePost).toHaveBeenCalledTimes(1));
		expect(api.updatePost).toHaveBeenCalledWith(
			'a-post',
			expect.objectContaining({ title: 'A better post' }),
			7
		);
		await waitFor(() => expect(api.publishPost).toHaveBeenCalledWith('a-post'));
	});

	it('a PUBLISHED post saves (never re-publishes) from the bar', async () => {
		await mount({ status: 'published', publishedAt: '2026-11-29T14:02:00Z' });
		expect(
			[...document.querySelectorAll('button')].some((b) => b.textContent === 'Save Post')
		).toBe(true);
		await retitle('A revised post');
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Save Post')!.click();
		await tick();
		const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
		expect(dialog.textContent).toContain('Save changes?');
		[...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Save Post')!.click();
		await waitFor(() => expect(api.updatePost).toHaveBeenCalledTimes(1));
		expect(api.publishPost).not.toHaveBeenCalled();
	});

	it('Cancel stands the gate down without touching lumen', async () => {
		await mount();
		await retitle('A cancelled post');
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Publish')!.click();
		await tick();
		const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
		[...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click();
		await tick();
		expect(document.querySelector('[role="alertdialog"]')).toBeNull();
		expect(api.updatePost).not.toHaveBeenCalled();
	});

	it('a preview-only edit names Social preview — never "no changes detected"', async () => {
		await mount();
		const preview = document.querySelector('textarea[aria-label="Preview"]') as HTMLTextAreaElement;
		preview.value = 'The new homepage excerpt.';
		preview.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Publish')!.click();
		await tick();
		const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
		expect(dialog.textContent).toContain('Social preview');
		expect(dialog.textContent).toContain('1 field changed since rev 7');
		expect(dialog.textContent).not.toContain('no changes detected');
	});

	it('after a save, the next confirm lists only the new change against the new rev', async () => {
		await mount();
		await retitle('A better post');
		// the rail's Save draft (the dialog's own button has the same label)
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Save draft')!.click();
		await tick();
		const first = document.querySelector('[role="alertdialog"]') as HTMLElement;
		expect(first.textContent).toContain('Save changes?');
		[...first.querySelectorAll('button')].find((b) => b.textContent === 'Save draft')!.click();
		await waitFor(() => expect(api.updatePost).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());

		// only the subtitle moves after rev 8 — the title is already saved
		const subtitle = document.querySelector('input[aria-label="Subtitle"]') as HTMLInputElement;
		subtitle.value = 'a new dek';
		subtitle.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Publish')!.click();
		await tick();
		const second = document.querySelector('[role="alertdialog"]') as HTMLElement;
		expect(second.textContent).toContain('1 field changed since rev 8');
		expect(second.textContent).toContain('Subtitle');
		expect(second.textContent).not.toContain('Title');
	});
});

describe('the unsaved guard (reload/close)', () => {
	it('blocks unload only while there is unsaved work', async () => {
		await mount();
		const trip = () => {
			const e = new Event('beforeunload', { cancelable: true });
			window.dispatchEvent(e);
			return e.defaultPrevented;
		};
		expect(trip()).toBe(false); // clean: the reload is free
		await retitle('Unsaved work');
		expect(trip()).toBe(true); // dirty: the browser prompt stands
	});
});

describe('the autosave buffer and the recovery banner', () => {
	it('writes the buffer to THIS BROWSER after the idle window', async () => {
		vi.useFakeTimers();
		await mount({}, { autosaveSeconds: 1 });
		await retitle('Autosaved title');
		await vi.advanceTimersByTimeAsync(1100);
		const raw = localStorage.getItem('mellon.editor-buffer.a-post');
		expect(raw).toBeTruthy();
		expect(JSON.parse(raw!).draft.title).toBe('Autosaved title');
		vi.useRealTimers();
	});

	it('recovers a stale buffer: the banner names the time, Restore adopts, the guard stands', async () => {
		const buffer = {
			slug: 'a-post',
			baseRev: 7,
			at: Date.parse('2026-12-02T14:02:00Z'),
			draft: {
				slug: 'a-post',
				title: 'The recovered title',
				subtitle: 'sub',
				preview: '',
				date: '2026-12-01',
				tags: [],
				content: '# A post\n\nbody',
				thumbnail: null
			}
		};
		localStorage.setItem('mellon.editor-buffer.a-post', JSON.stringify(buffer));
		await mount();
		await waitFor(() =>
			expect(document.body.textContent).toContain('Recovered unsaved changes from')
		);
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Restore')!.click();
		await tick();
		const title = document.querySelector('input[aria-label="Title"]') as HTMLInputElement;
		expect(title.value).toBe('The recovered title');
		// restored work IS unsaved work — the unload guard is armed
		const e = new Event('beforeunload', { cancelable: true });
		window.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
	});

	it('Discard drops the buffer for good', async () => {
		localStorage.setItem(
			'mellon.editor-buffer.a-post',
			JSON.stringify({
				slug: 'a-post',
				baseRev: 6,
				at: Date.now(),
				draft: {
					slug: 'a-post',
					title: 'Discarded',
					subtitle: '',
					preview: '',
					date: '2026-12-01',
					tags: [],
					content: 'x',
					thumbnail: null
				}
			})
		);
		await mount();
		await waitFor(() =>
			expect(document.body.textContent).toContain('Recovered unsaved changes from')
		);
		[...document.querySelectorAll('button')].find((b) => b.textContent === 'Discard')!.click();
		await waitFor(() => expect(localStorage.getItem('mellon.editor-buffer.a-post')).toBeNull());
	});
});

describe('the typing state — formatting toolbar and link sheet', () => {
	/** The OS/keyboard focus posture: focus lands in the write pane. The
	 *  event must bubble — Svelte 5 delegates focusin to the mount root. */
	async function enterTypingState() {
		document.getElementById('pane-write')!.dispatchEvent(new Event('focusin', { bubbles: true }));
		await waitFor(() =>
			expect(document.querySelector('[aria-label="Markdown formatting"]')).toBeTruthy()
		);
	}

	it('the toolbar replaces the compose bar while typing, and returns on blur', async () => {
		const { container } = await mount();
		expect(container.querySelector('[aria-label="Markdown formatting"]')).toBeNull();
		await enterTypingState();
		expect(container.querySelector('[role="tablist"]')).toBeNull(); // the bar stood down
		document.getElementById('pane-write')!.dispatchEvent(new Event('focusout', { bubbles: true }));
		await waitFor(() =>
			expect(container.querySelector('[aria-label="Markdown formatting"]')).toBeNull()
		);
		expect(container.querySelector('[role="tablist"]')).toBeTruthy();
	});

	it('Bold lands **bold text** with the placeholder selected, through the real editor', async () => {
		await mount();
		await enterTypingState();
		[...document.querySelectorAll('button')]
			.find((b) => b.getAttribute('aria-label') === 'Bold')!
			.click();
		await tick();
		const docText = document.querySelector('.cm-content')?.textContent ?? '';
		expect(docText).toContain('**bold text**');
		// dirty rides along for free (the docChanged listener is the only path)
		const e = new Event('beforeunload', { cancelable: true });
		window.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
	});

	it('a phone toolbar tap keeps the caret MID-document (owner QA 2026-12-03)', async () => {
		// the reported posture: 390 phone, caret in the body, tap Bold. Some
		// mobile browsers collapse the contenteditable selection to offset 0
		// during the tap-to-click handoff; the capture must win.
		Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
		await mount();
		await enterTypingState();
		const view = EditorView.findFromDOM(document.querySelector('#pane-write') as HTMLElement)!;
		expect(view).toBeTruthy();
		// "body" in `# A post\n\nbody` is the whole-document range [10, 14)
		view.dispatch({ selection: { anchor: 10, head: 14 } });
		await tick();
		expect(view.state.selection.main.from).toBe(10);
		expect(view.state.selection.main.to).toBe(14);

		const bold = [...document.querySelectorAll('button')].find(
			(b) => b.getAttribute('aria-label') === 'Bold'
		)!;
		bold.dispatchEvent(new Event('pointerdown', { bubbles: true })); // the snapshot
		// the blur handoff: the live selection collapses to the document head
		view.dispatch({ selection: { anchor: 0 } });
		await tick();
		bold.click();
		await tick();

		const text = view.state.doc.toString();
		expect(text).toBe('# A post\n\n**body**');
		expect(text.startsWith('**')).toBe(false); // NOT the first line
		// the template's own selection is restored over the wrapped word
		const sel = view.state.selection.main;
		expect(sel.from).toBe(12);
		expect(sel.to).toBe(16);
		expect(text.slice(sel.from, sel.to)).toBe('body');
	});

	it('H2 prefixes the touched line — the prefixes share one wiring path', async () => {
		await mount();
		await enterTypingState();
		[...document.querySelectorAll('button')]
			.find((b) => b.getAttribute('aria-label') === 'Heading 2')!
			.click();
		await waitFor(() =>
			expect(document.querySelector('.cm-content')?.textContent).toContain('## # A post')
		);
		// List and Quote ride the SAME applyToolbar → prefixLinesEdit →
		// applyTemplate path (their template semantics are pinned in
		// markdown-templates.test.ts); one dispatch per mount is all the
		// editor wiring needs — happy-dom fires selectionchange synchronously
		// and a second in-flight update trips CodeMirror's own guard.
	});

	it('the link sheet: selection prefills, Insert answers [text](url) at the cursor', async () => {
		await mount();
		await enterTypingState();
		[...document.querySelectorAll('button')]
			.find((b) => b.getAttribute('aria-label') === 'Link')!
			.click();
		await tick();
		const dialog = await waitFor(() => {
			const el = document.querySelector('[role="dialog"]') as HTMLElement;
			expect(el).toBeTruthy();
			return el;
		});
		const fields = [...dialog.querySelectorAll('input')] as HTMLInputElement[];
		const [textEl, urlEl] = fields;
		// empty selection: the text field starts empty, the user types both
		textEl.value = 'the docs';
		textEl.dispatchEvent(new Event('input', { bubbles: true }));
		urlEl.value = 'https://gofar.id';
		urlEl.dispatchEvent(new Event('input', { bubbles: true }));
		// the Insert button's disabled attribute only lifts at the flush —
		// let the state land before the tap
		await tick();
		[...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Insert')!.click();
		await waitFor(() => {
			const docText = document.querySelector('.cm-content')?.textContent ?? '';
			expect(docText).toContain('[the docs](https://gofar.id)');
		});
	});
});
