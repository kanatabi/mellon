import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
	collectLiveRanges,
	headingLevel,
	selectionTouches,
	type LiveDecoration
} from './live-inline.ts';

/** A parsed state with the cursor at `cursor` (default: the document start). */
function stateFor(doc: string, cursor = 0): EditorState {
	const state = EditorState.create({
		doc,
		selection: { anchor: cursor },
		extensions: [markdown({ base: markdownLanguage })]
	});
	expect(ensureSyntaxTree(state, doc.length, 5000)).toBeTruthy();
	return state;
}

const lines = (ranges: LiveDecoration[], cls: string) =>
	ranges.filter((range) => range.kind === 'line' && range.cls === cls);

const hides = (ranges: LiveDecoration[]) => ranges.filter((range) => range.kind === 'hide');

const marks = (ranges: LiveDecoration[], cls: string) =>
	ranges.filter((range) => range.kind === 'mark' && range.cls.split(' ').includes(cls));

const replaces = (ranges: LiveDecoration[], cls: string) =>
	ranges.filter(
		(range): range is Extract<LiveDecoration, { kind: 'replace' }> =>
			range.kind === 'replace' && range.cls.split(' ').includes(cls)
	);

describe('headingLevel', () => {
	it('maps ATX 1–6 and Setext 1–2, and nothing else', () => {
		expect(headingLevel('ATXHeading1')).toBe(1);
		expect(headingLevel('ATXHeading6')).toBe(6);
		expect(headingLevel('SetextHeading1')).toBe(1);
		expect(headingLevel('SetextHeading2')).toBe(2);
		expect(headingLevel('Paragraph')).toBeNull();
		expect(headingLevel('ATXHeading7')).toBeNull();
	});
});

describe('selectionTouches — the reveal bound', () => {
	it('a cursor inside (or at the boundary of) the construct touches it', () => {
		const state = stateFor('a **bold** b', 5);
		expect(selectionTouches(state, 2, 10)).toBe(true);
		expect(selectionTouches(state, 0, 1)).toBe(false);
	});

	it('a cursor outside the construct does not touch it', () => {
		const state = stateFor('a **bold** b', 0);
		expect(selectionTouches(state, 2, 10)).toBe(false);
	});
});

describe('block detection — headings, quotes, rules, lists', () => {
	it('styles the heading line; hides its mark only when the cursor is outside', () => {
		const inside = stateFor('# Title\n\nbody', 3);
		const insideRanges = collectLiveRanges(inside);
		expect(lines(insideRanges, 'cm-live-h1')).toHaveLength(1);
		expect(hides(insideRanges)).toHaveLength(0);

		const outside = stateFor('# Title\n\nbody', 11);
		const outsideRanges = collectLiveRanges(outside);
		expect(lines(outsideRanges, 'cm-live-h1')).toHaveLength(1);
		// "#" plus its trailing space — one hidden run
		expect(hides(outsideRanges).some((hide) => hide.from === 0 && hide.to === 2)).toBe(true);
	});

	it('the blockquote gets line cues; its marks reveal when the cursor is in the quote', () => {
		const inside = stateFor('> quoted\n> second\n', 4);
		const insideRanges = collectLiveRanges(inside);
		expect(lines(insideRanges, 'cm-live-quote')).toHaveLength(2);
		expect(hides(insideRanges)).toHaveLength(0);

		const outside = stateFor('> quoted\n> second\n\ntail', 20);
		const outsideRanges = collectLiveRanges(outside);
		expect(lines(outsideRanges, 'cm-live-quote')).toHaveLength(2);
		expect(hides(outsideRanges).length).toBeGreaterThanOrEqual(2);
	});

	it('horizontal rules get a line class and are hidden when the cursor is elsewhere', () => {
		const outside = stateFor('---\n\ntail', 9);
		const ranges = collectLiveRanges(outside);
		expect(lines(ranges, 'cm-live-hr')).toHaveLength(1);
		expect(hides(ranges).some((hide) => hide.from === 0 && hide.to === 3)).toBe(true);
	});
});

describe('inline detection — bold, italic, strike, code, links', () => {
	it('marks the span and hides its markers outside; reveals inside', () => {
		const doc = 'a **bold** b';
		const outside = collectLiveRanges(stateFor(doc, 0));
		expect(marks(outside, 'cm-live-strong')).toHaveLength(1);
		expect(hides(outside)).toHaveLength(2); // both ** pairs

		const inside = collectLiveRanges(stateFor(doc, 5));
		expect(marks(inside, 'cm-live-strong')).toHaveLength(1);
		expect(hides(inside)).toHaveLength(0);
	});

	it('italic, strike and inline code each own their mark + hidden marks', () => {
		const doc = 'a *it* ~~gone~~ `x` tail';
		const ranges = collectLiveRanges(stateFor(doc, doc.length));
		expect(marks(ranges, 'cm-live-em')).toHaveLength(1);
		expect(marks(ranges, 'cm-live-strike')).toHaveLength(1);
		expect(marks(ranges, 'cm-live-code')).toHaveLength(1);
		// 2 italic + 2 strike + 2 code markers
		expect(hides(ranges)).toHaveLength(6);
	});

	it('a link hides its bracket/URL punctuation, keeping the label styled', () => {
		const doc = '[label](https://example.com) tail';
		const ranges = collectLiveRanges(stateFor(doc, doc.length));
		expect(marks(ranges, 'cm-live-link')).toHaveLength(1);
		expect(hides(ranges).length).toBeGreaterThanOrEqual(4); // [ ] ( ) — plus the URL
	});
});

describe('lists and tasks', () => {
	it('bullets become a glyph; ordered marks stay; task markers stay raw for the task widget', () => {
		const doc = '- one\n- [ ] todo\n- [x] done\n1. num';
		const ranges = collectLiveRanges(stateFor(doc, doc.length)); // cursor in the ordered item
		expect(replaces(ranges, 'cm-live-bullet')).toHaveLength(1);
		expect(replaces(ranges, 'cm-live-task')).toHaveLength(0);
		expect(marks(ranges, 'cm-live-list-mark')).toHaveLength(1); // "1."
		expect(lines(ranges, 'cm-live-list').length).toBeGreaterThanOrEqual(4);
	});

	it('the current list item reveals its raw mark instead of the glyph', () => {
		const doc = '- one\n- two';
		const ranges = collectLiveRanges(stateFor(doc, 1));
		expect(replaces(ranges, 'cm-live-bullet')).toHaveLength(1); // the second item
		expect(marks(ranges, 'cm-live-list-mark')).toHaveLength(1); // the first item
	});
});
