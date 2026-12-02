// The normalized row model's contract: the grain BOTH diff bodies render
// (the split table pairs it, the unified body lists it), the line-number
// grammar (two bars, one per side), the marker glyphs, the Changed-only
// collapse with its context stamp and gap bands, and the metadata grain.
// The fixtures mirror the shipped page's DOM-test body — the same shape
// the rendering primitives mount in their fixtures.
import { describe, expect, it } from 'vitest';
import { collapseRegions, diffRows, diffStats, metaRow, pairRows } from './diff-rows.ts';

describe('diffRows — the flat normalized sequence', () => {
	it('composes kinds, sides, markers and BOTH bars per line', () => {
		const rows = diffRows('a\nb\nc', 'a\nB\nc');
		expect(rows.map((r) => r.kind)).toEqual(['unchanged', 'remove', 'add', 'unchanged']);
		// sides: unchanged is both, the del is old, the add is new
		expect(rows.map((r) => r.side)).toEqual(['both', 'old', 'new', 'both']);
		// markers: '', '−', '+', ''
		expect(rows.map((r) => r.marker)).toEqual(['', '−', '+', '']);
		// the two number bars: a same line carries both; a del the old only;
		// an add the new only
		expect(rows.map((r) => [r.lnOld, r.lnNew])).toEqual([
			[1, 1],
			[2, null],
			[null, 2],
			[3, 3]
		]);
		expect(rows.map((r) => r.content)).toEqual(['a', 'b', 'B', 'c']);
	});

	it('flushes dels before adds inside a change block (the pairing order)', () => {
		const rows = diffRows('x\ny', 'p\nq');
		// one block: both old lines, then both new lines
		expect(rows.map((r) => r.kind)).toEqual(['remove', 'remove', 'add', 'add']);
		expect(rows.map((r) => r.lnOld)).toEqual([1, 2, null, null]);
		expect(rows.map((r) => r.lnNew)).toEqual([null, null, 1, 2]);
	});

	it('an identical text is all unchanged; an empty trailing add stays a real row', () => {
		expect(diffRows('a\nb', 'a\nb').every((r) => r.kind === 'unchanged')).toBe(true);
		// the trailing-newline add: visible content is empty, the row exists
		const rows = diffRows('a\nb', 'a\nb\n');
		expect(rows.at(-1)).toMatchObject({ kind: 'add', lnNew: 3, content: '' });
	});

	it('a pure insertion nulls the old bar; a pure deletion the new one', () => {
		const ins = diffRows('a\nc', 'a\nb\nc');
		expect(ins[1]).toMatchObject({ kind: 'add', lnOld: null, lnNew: 2, content: 'b' });
		const del = diffRows('a\nb\nc', 'a\nc');
		expect(del[1]).toMatchObject({ kind: 'remove', lnOld: 2, lnNew: null, content: 'b' });
	});
});

describe('pairRows — the split table’s visual pairing', () => {
	it('pairs an unchanged row with itself (both panes, each its own number)', () => {
		const [pair] = pairRows(diffRows('a', 'a'));
		const p = pair as {
			kind: string;
			old: { lnOld: number } | null;
			new: { lnNew: number } | null;
		};
		expect(p.kind).toBe('pair');
		expect(p.old).toBe(p.new as unknown);
		expect(p.old?.lnOld).toBe(1);
		expect(p.new?.lnNew).toBe(1);
	});

	it('pairs a change block index-for-index and null-pads the shorter side', () => {
		// three dels, two adds: the third del renders alone on the old pane
		const pairs = pairRows(diffRows('a\nb\nc', 'X\nY'));
		expect(pairs).toHaveLength(3);
		expect(pairs[0]).toMatchObject({
			kind: 'pair',
			old: { kind: 'remove', content: 'a' },
			new: { kind: 'add', content: 'X' }
		});
		expect(pairs[1]).toMatchObject({
			kind: 'pair',
			old: { kind: 'remove', content: 'b' },
			new: { kind: 'add', content: 'Y' }
		});
		expect(pairs[2]).toMatchObject({
			kind: 'pair',
			old: { kind: 'remove', content: 'c' },
			new: null
		});
	});

	it('carries gap rows through as spanning bands', () => {
		const rows = collapseRegions(
			diffRows(
				'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9',
				'l0\nl1\nl2\nl3\nEDIT\nl5\nl6\nl7\nl8\nCHANGED'
			),
			1
		);
		const pairs = pairRows(rows);
		const bands = pairs.filter((p) => p.kind === 'gap');
		expect(bands).toHaveLength(1);
		// the silence between the two regions: l6 and l7 (context=1 keeps l5, l8)
		expect(bands[0]).toMatchObject({ kind: 'gap', hidden: 2 });
	});
});

describe('collapseRegions — the Changed-only composition', () => {
	it('stamps kept context lines; a lone region bands nothing and the edges stay silent', () => {
		const base = 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9';
		const rows = collapseRegions(diffRows(base, base.replace('l4', 'EDIT')), 2);
		// one region: l2 l3 l4(-/+) l5 l6 — the kept unchanged lines are CONTEXT
		expect(rows.map((r) => r.kind)).toEqual([
			'context',
			'context',
			'remove',
			'add',
			'context',
			'context'
		]);
		expect(rows.filter((r) => r.kind === 'gap')).toHaveLength(0); // no band: head/tail stay silent
	});

	it('bands the hidden run BETWEEN two regions, silent at the edges', () => {
		const base = 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9';
		const after = base.replace('l1', 'ONE').replace('l8', 'EIGHT');
		const rows = collapseRegions(diffRows(base, after), 1);
		const kinds = rows.map((r) => r.kind);
		// l0 ctx, ONE block, band over l3..l6, l7 ctx, EIGHT block, l9 ctx
		expect(kinds).toEqual([
			'context',
			'remove',
			'add',
			'context',
			'gap',
			'context',
			'remove',
			'add',
			'context'
		]);
		const band = rows.find((r) => r.kind === 'gap');
		expect(band).toMatchObject({ hidden: 4, side: 'both', content: '' });
		// the context stamp: the kept unchanged lines say which they are
		expect(rows.filter((r) => r.kind === 'context').map((r) => r.content)).toEqual([
			'l0',
			'l2',
			'l7',
			'l9'
		]);
	});

	it('a change-free document collapses to ONE band naming the whole body', () => {
		const rows = collapseRegions(diffRows('a\nb\nc', 'a\nb\nc'));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ kind: 'gap', hidden: 3 });
		expect(collapseRegions([])).toEqual([]);
	});
});

describe('diffStats — the furniture’s counts', () => {
	it('counts adds, dels and the regions the Changed-only view SHOWS', () => {
		// the shipped page's fixture: a middle edit plus a trailing token —
		// two collapsed regions (a band between the kept windows)
		const base = 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9';
		const after = base.replace('l4', 'EDITED') + '\n\nasdkjasdkj';
		expect(diffStats(diffRows(base, after))).toEqual({ adds: 3, dels: 1, regions: 2 });
		// far-apart edits: two regions, the view bands the silence between
		const far = diffRows(base, base.replace('l1', 'ONE').replace('l8', 'EIGHT'));
		expect(diffStats(far)).toEqual({ adds: 2, dels: 2, regions: 2 });
		expect(diffStats(diffRows(base, base))).toEqual({ adds: 0, dels: 0, regions: 0 });
	});

	it('near edits merge into ONE region — the count never overcounts the view', () => {
		// two edits two lines apart: context 2 keeps their windows touching,
		// collapseRegions paints ONE region, and the stat agrees
		const base = 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9';
		const near = diffRows(base, base.replace('l3', 'A').replace('l5', 'B'));
		expect(diffStats(near)).toEqual({ adds: 2, dels: 2, regions: 1 });
		// and it stays honest at a tighter context, where the view splits them
		expect(diffStats(near, 0)).toEqual({ adds: 2, dels: 2, regions: 2 });
	});
});

describe('metaRow — the metadata grain', () => {
	it('derives the status from the values and carries the thumb flag', () => {
		expect(metaRow('title', 'title', 'A', 'A')).toMatchObject({
			status: 'unchanged',
			thumb: false
		});
		expect(metaRow('thumbnail', 'cover', 'a.jpg', 'b.jpg', true)).toMatchObject({
			status: 'changed',
			thumb: true
		});
	});
});
