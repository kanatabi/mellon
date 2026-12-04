// The diff state primitives, mounted: the conflict banner (title, both
// revs, the reload door), the empty state (the frozen copy vocabulary and
// its back door), and the metadata field cards (the stacked mobile
// dialect of the DiffMetaRow grain — status chips, the saved/pending
// value blocks, the cover thumbnail).
import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './diff-states-fixture.svelte';

function state(id: string) {
	const el = document.querySelector(`[data-state="${id}"]`);
	expect(el).toBeTruthy();
	return within(el as HTMLElement);
}

describe('DiffConflictBanner — the rev-mismatch state', () => {
	it('names both revs, says what saving does, and wires the reload door', async () => {
		render(Fixture);
		const banner = state('conflict');
		expect(banner.getByText('Saved elsewhere')).toBeTruthy();
		expect(banner.getByText(/Your rev 6 → head rev 7/)).toBeTruthy();
		expect(banner.getByText(/Saving overwrites head with your buffer/)).toBeTruthy();
		const counter = () => document.querySelector('[data-reloads]') as HTMLElement;
		const before = Number(counter().textContent);
		await fireEvent.click(banner.getByRole('button', { name: 'Reload head' }));
		expect(Number(counter().textContent)).toBe(before + 1);
		// it announces itself — a conflict is an alert, not decoration
		const alert = banner.getByRole('alert');
		expect(alert).toBeTruthy();
		// compact banner (owner QA 2026-12-04): no 44px header band and a
		// 28px visible reload door inside its 44px hit frame
		const head = alert.querySelector(':scope > div') as HTMLElement;
		expect(head.className).toContain('items-center');
		expect(head.className).not.toContain('h-11');
		const reload = banner.getByRole('button', { name: 'Reload head' });
		expect(reload.className).toContain('h-7');
		expect(reload.className).toContain('touch-target');
	});
});

describe('DiffEmptyState — the no-buffer state', () => {
	it('the frozen copy, and a back door that is a real link to the editor', () => {
		render(Fixture);
		const empty = state('empty');
		expect(empty.getByText('Nothing pending')).toBeTruthy();
		expect(empty.getByText('The editor is clean. No changes to review.')).toBeTruthy();
		const back = empty.getByRole('link', { name: 'Back to editor' });
		expect(back.getAttribute('href')).toBe('/posts/a-post');
	});
});

describe('DiffMetaCards — the metadata grain, stacked', () => {
	it('renders every field with its chip and the saved/pending value blocks', () => {
		render(Fixture);
		const cards = state('meta');
		// the changed field: label, chip, both values in their tints
		const title = cards.getByText('title').closest('article') as HTMLElement;
		expect(title).toBeTruthy();
		expect(cards.getByText('A post')).toBeTruthy(); // saved value
		expect(cards.getByText('A renamed post')).toBeTruthy(); // pending value
		expect(cards.getAllByText('saved (head)')).toHaveLength(6); // one label per field
		expect(cards.getAllByText('pending')).toHaveLength(6);
		// the status vocabulary rides the chip
		expect(cards.getAllByText('changed')).toHaveLength(3);
		expect(cards.getAllByText('unchanged')).toHaveLength(3);
	});

	it('a CHANGED card keeps the del/add grammar: tinted blocks, red/green ink', () => {
		render(Fixture);
		const cards = state('meta');
		const title = cards.getByText('title').closest('article') as HTMLElement;
		expect(title.classList.contains('opacity-60')).toBe(false);
		const blocks = title.querySelectorAll(':scope > div');
		expect(blocks[0].classList.contains('bg-diff-del/15')).toBe(true); // saved block
		expect(blocks[1].classList.contains('bg-diff-add/15')).toBe(true); // pending block
		expect(cards.getByText('A post').classList.contains('text-diff-del')).toBe(true);
		expect(cards.getByText('A renamed post').classList.contains('text-diff-add')).toBe(true);
	});

	it('an UNCHANGED card never wears the change grammar — dim, not red/green', () => {
		render(Fixture);
		const cards = state('meta');
		// subtitle is identical on both sides; Hide unchanged is off by default,
		// so the card is reachable and must not fake an edit
		const subtitle = cards.getByText('subtitle').closest('article') as HTMLElement;
		expect(subtitle.classList.contains('opacity-60')).toBe(true); // the same-row dim
		for (const block of subtitle.querySelectorAll(':scope > div')) {
			expect(block.classList.contains('bg-diff-del/15')).toBe(false);
			expect(block.classList.contains('bg-diff-add/15')).toBe(false);
		}
		const values = subtitle.querySelectorAll('p');
		expect(values).toHaveLength(2);
		for (const value of values) {
			expect(value.classList.contains('text-diff-del')).toBe(false);
			expect(value.classList.contains('text-diff-add')).toBe(false);
			expect(value.classList.contains('text-muted-foreground')).toBe(true);
		}
	});

	it('the cover card draws the pending thumbnail and keeps the value verbatim', () => {
		render(Fixture);
		const cards = state('meta');
		const cover = cards.getByText('cover').closest('article') as HTMLElement;
		const imgs = cover.querySelectorAll('img');
		expect(imgs).toHaveLength(1); // only the pending side has a cover
		expect(imgs[0].getAttribute('src')).toBe('https://cdn.example/cover.jpg');
		expect(imgs[0].getAttribute('alt')).toBe('pending cover');
		// the stored value stays verbatim beside it — relay honesty
		expect(cover.textContent).toContain('https://cdn.example/cover.jpg');
	});

	it('tags render comma-joined; an absent value is the em dash placeholder', () => {
		render(Fixture);
		const cards = state('meta');
		const tags = cards.getByText('tags').closest('article') as HTMLElement;
		expect(tags.textContent).toContain('estate, infra');
		// preview is empty on both sides — the placeholder, never a bare void
		const preview = cards.getByText('preview').closest('article') as HTMLElement;
		const values = preview.querySelectorAll('p');
		expect(values).toHaveLength(2);
		for (const value of values) expect(value.textContent).toBe('—');
	});
});
