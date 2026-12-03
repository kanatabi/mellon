// The diff page shell, mounted: the header/states grammar, the tab switch,
// the split and unified bodies over the shared row model, the metadata
// table + field cards, the conflict banner, the empty state, and the
// save/discard verbs against a mocked client. The bodies' own anatomy is
// the core suite's (diff-rows.dom.test.ts); this file pins the SHELL.
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fixture from './diff-page-fixture.svelte';
import { bufferKey } from '#lib/pending-edit.ts';

const api = vi.hoisted(() => ({ updatePost: vi.fn() }));
const nav = vi.hoisted(() => ({ goto: vi.fn(), invalidateAll: vi.fn() }));

vi.mock('#lib/api/client.ts', () => ({
	client: api,
	errorText: (e: unknown) => (e instanceof Error ? e.message : String(e))
}));
// The dom project aliases $app/env and $app/navigation onto ONE stub, so
// both specifiers must mock the same shape: the page imports browser from
// the former and goto/invalidateAll from the latter.
vi.mock('$app/navigation', () => ({ ...nav, browser: true }));
vi.mock('$app/env', () => ({ ...nav, browser: true }));

// A 10-line body with a MIDDLE edit + a trailing token: two change
// regions, one 1-line gap between them — the shape that exercises the
// regions, the bands and the receipts.
const HEAD = {
	slug: 'a-post',
	title: 'A post',
	subtitle: '',
	preview: '',
	date: '2026-11-21',
	tags: [],
	content: 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9',
	thumbnail: null,
	status: 'draft',
	readTime: 1,
	rev: 3,
	createdAt: '2026-11-20T10:00:00Z',
	publishedAt: null,
	updatedAt: '2026-11-20T10:00:00Z'
};

function pendingBuffer(baseRev = 3) {
	return JSON.stringify({
		slug: 'a-post',
		baseRev,
		at: Date.parse('2026-11-21T12:00:00Z'),
		draft: {
			...HEAD,
			title: 'A renamed post',
			content: 'l0\nl1\nl2\nl3\nEDITED\nl5\nl6\nl7\nl8\nl9\n\nasdkjasdkj'
		}
	});
}

async function renderPending(baseRev = 3) {
	localStorage.setItem(bufferKey('a-post'), pendingBuffer(baseRev));
	const mounted = render(Fixture);
	await waitFor(() => expect(mounted.getByRole('button', { name: /Save/ })).toBeTruthy());
	return mounted;
}

beforeEach(() => {
	localStorage.clear();
	localStorage.removeItem('mellon.diff-view');
	localStorage.removeItem('mellon.diff-changed-only');
	api.updatePost.mockReset();
	nav.goto.mockReset();
	nav.invalidateAll.mockReset();
});

describe('the diff page shell — empty state', () => {
	it('centers the frozen empty vocabulary with two doors back to the editor', async () => {
		const { getAllByRole, queryByRole, getByText } = render(Fixture);
		await waitFor(() => expect(getByText('Nothing pending')).toBeTruthy());
		expect(getByText('The editor is clean. No changes to review.')).toBeTruthy();
		// no buffer = no tabs and no verbs: the empty screen is just the way back
		expect(queryByRole('tab')).toBeNull();
		expect(queryByRole('button', { name: 'Save' })).toBeNull();
		expect(queryByRole('button', { name: 'Discard my changes' })).toBeNull();
		const back = getAllByRole('link', { name: 'Back to editor' });
		expect(back).toHaveLength(2); // the header chip and the empty card
		for (const link of back) expect(link.getAttribute('href')).toBe('/posts/a-post');
	});
});

describe('the diff page shell — header and markdown tab', () => {
	it('carries the title, the pending state and the head rev; the changed-only split is the first paint', async () => {
		const { getByText, getAllByText } = await renderPending();
		expect(getByText('A post')).toBeTruthy();
		expect(getByText('pending diff')).toBeTruthy();
		expect(getByText('rev 3')).toBeTruthy(); // the phone's header rev chip
		// the receipts line names the regions the body shows
		expect(getByText(/2 change regions · saved \(head\) → pending/)).toBeTruthy();
		// the split's pane heads sit over their panes, the del/add stats each side
		expect(getByText('saved (head) · rev 3')).toBeTruthy();
		expect(getAllByText(/forked from rev 3/)).toHaveLength(1);
		expect(getByText('−1')).toBeTruthy(); // the saved pane's stat
		expect(getByText('+3')).toBeTruthy(); // the pending pane's stat
		// the gap band speaks the split dialect
		expect(getByText('⋯ 1 unchanged line')).toBeTruthy();
		// one del, three adds across the paired cells
		expect(getAllByText('−')).toHaveLength(1);
		expect(getAllByText('+')).toHaveLength(3);
		// the phone's compact-mode receipt under the card
		expect(
			getByText(/1 unchanged line hidden\. Turn off Changed only for the full document\./)
		).toBeTruthy();
	});

	it('collapses and expands the whole comparison from the pane-head chevron', async () => {
		const { getByRole, getByText, queryByText } = await renderPending();
		await fireEvent.click(getByRole('button', { name: 'Collapse diff' }));
		expect(queryByText('⋯ 1 unchanged line')).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Expand diff' }));
		await waitFor(() => expect(getByText('⋯ 1 unchanged line')).toBeTruthy());
	});

	it('the preferences menu swaps the bodies and writes both memories', async () => {
		const { getByRole, getAllByRole, getAllByText, queryByRole, queryByText } =
			await renderPending();
		await fireEvent.click(getByRole('button', { name: 'Diff preferences' }));
		const items = getAllByRole('menuitemcheckbox');
		expect(items).toHaveLength(3);
		expect(items[0].getAttribute('aria-checked')).toBe('true'); // Changed only
		// unchecking reveals the FULL split: every line on both panes, no bands
		await fireEvent.click(items[0]);
		expect(localStorage.getItem('mellon.diff-changed-only')).toBe('false');
		await waitFor(() => expect(getAllByText('l0')).toHaveLength(2));
		expect(queryByText(/unchanged line/)).toBeNull(); // no bands, no receipt
		// picking the unified body: one file header, the two number bars
		const items2 = getAllByRole('menuitemcheckbox');
		await fireEvent.click(items2[2]); // Inline view — the menu stays open
		expect(localStorage.getItem('mellon.diff-view')).toBe('inline');
		await waitFor(() => expect(queryByRole('table')).toBeNull());
		expect(getByRole('heading', { name: 'pending' })).toBeTruthy();
		expect(getAllByText('−')).toHaveLength(1);
		expect(getAllByText('+')).toHaveLength(3);
		expect(getAllByText('l0')).toHaveLength(1); // ONE content column
	});

	it('roving tabindex: the arrow keys move the tab selection and the focus', async () => {
		const { getByRole } = await renderPending();
		const list = getByRole('tablist');
		await fireEvent.keyDown(list, { key: 'ArrowRight' });
		expect(getByRole('tab', { name: 'Metadata' }).getAttribute('aria-selected')).toBe('true');
		expect(document.activeElement?.id).toBe('diff-tab-metadata');
		await fireEvent.keyDown(list, { key: 'ArrowLeft' });
		expect(getByRole('tab', { name: 'Markdown' }).getAttribute('aria-selected')).toBe('true');
		expect(document.activeElement?.id).toBe('diff-tab-markdown');
	});
});

describe('the diff page shell — the collapse chevron hit frame (DESIGN-PORTAL §5.5)', () => {
	it('gives the split pane-head chevron the 44px frame without growing the glyph', async () => {
		const { getByRole } = await renderPending();
		const chevron = getByRole('button', { name: 'Collapse diff' });
		expect(chevron.classList.contains('touch-target')).toBe(true);
		// the visible glyph keeps its designed 14px box — the frame is the
		// utility's invisible ::after, not the button's size
		expect(chevron.querySelector('svg')?.getAttribute('class')).toContain('size-3.5');
	});

	it('gives the inline file-header chevron the same frame', async () => {
		localStorage.setItem('mellon.diff-view', 'inline');
		const { getByRole } = await renderPending();
		expect(getByRole('heading', { name: 'pending' })).toBeTruthy();
		const chevron = getByRole('button', { name: 'Collapse diff' });
		expect(chevron.classList.contains('touch-target')).toBe(true);
		expect(chevron.querySelector('svg')?.getAttribute('class')).toContain('size-3.5');
	});
});

describe('the diff page shell — metadata tab', () => {
	it('renders the per-key table AND the stacked field cards over the same fields', async () => {
		const { getByRole, getByText, getAllByText } = await renderPending();
		await fireEvent.click(getByRole('tab', { name: 'Metadata' }));
		expect(getByText('1 changed · 5 unchanged')).toBeTruthy();
		// the desktop table and the phone cards ride the same DOM, CSS-split
		expect(getByRole('table')).toBeTruthy();
		expect(getAllByText('A renamed post')).toHaveLength(2); // the pending value, twice
		expect(getAllByText('saved (head)')).toHaveLength(7); // table head + six card labels
		expect(getByText('1 of 6 changed')).toBeTruthy();
		expect(getByText('5 fields unchanged')).toBeTruthy();
	});

	it('the hide-unchanged chip is a pressed-state control: check, wash, filtered bodies', async () => {
		const { getByRole, getByText, getAllByText, queryByText } = await renderPending();
		await fireEvent.click(getByRole('tab', { name: 'Metadata' }));
		const chip = getByRole('button', { name: 'Hide unchanged' });
		expect(chip.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(chip);
		expect(chip.getAttribute('aria-pressed')).toBe('true');
		expect(chip.querySelector('svg')).toBeTruthy(); // the pressed check
		// the unchanged field left both bodies; the foot names what hid
		expect(queryByText('subtitle')).toBeNull();
		expect(getByText('5 fields hidden: subtitle, preview, date, tags, cover')).toBeTruthy();
		// the changed field stays in both dialects
		expect(getAllByText('title')).toHaveLength(2);
	});
});

describe('the diff page shell — conflict', () => {
	it('mounts the banner with both revs, wires Reload head, and renames the save', async () => {
		const { getByRole, getByText } = await renderPending(2); // forked from rev 2, head is 3
		expect(getByRole('alert')).toBeTruthy();
		expect(getByText('Saved elsewhere')).toBeTruthy();
		expect(getByText(/Your rev 2 → head rev 3/)).toBeTruthy();
		expect(getByText(/Saving overwrites head with your buffer/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Reload head' }));
		expect(nav.invalidateAll).toHaveBeenCalledTimes(1);
		// the conflict's verb is the overwrite, named honestly
		expect(getByRole('button', { name: 'Save anyway' })).toBeTruthy();
	});
});

describe('the diff page shell — the action band', () => {
	it('Save CASes on the buffer rev, retires it, and returns to the editor', async () => {
		const { getByRole } = await renderPending();
		await fireEvent.click(getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(nav.goto).toHaveBeenCalledWith('/posts/a-post'));
		expect(api.updatePost).toHaveBeenCalledTimes(1);
		const [slug, , rev] = api.updatePost.mock.calls[0];
		expect(slug).toBe('a-post');
		expect(rev).toBe(3); // the buffer's baseRev, the CAS contract
		expect(localStorage.getItem(bufferKey('a-post'))).toBeNull();
	});

	it("a failed save renders lumen's copy verbatim and re-enables the band", async () => {
		api.updatePost.mockRejectedValueOnce(new Error('pinned at v13 — unpin first'));
		const { getByRole, findByText } = await renderPending();
		await fireEvent.click(getByRole('button', { name: 'Save' }));
		expect(await findByText(/pinned at v13 — unpin first/)).toBeTruthy();
		expect(getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false);
		expect(nav.goto).not.toHaveBeenCalled();
	});

	it('Discard clears the buffer and leaves without a save', async () => {
		const { getByRole } = await renderPending();
		await fireEvent.click(getByRole('button', { name: 'Discard my changes' }));
		await waitFor(() => expect(nav.goto).toHaveBeenCalledWith('/posts/a-post'));
		expect(api.updatePost).not.toHaveBeenCalled();
		expect(localStorage.getItem(bufferKey('a-post'))).toBeNull();
	});
});
