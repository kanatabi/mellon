// The two bodies over the normalized model, mounted for real: the split
// table (the desktop state) and the unified body (the mobile one) render
// the SAME composition — the markers, the two number bars, the cell/row
// tints, and the gap bands in each body's dialect. The composition itself
// is pure-suite territory (diff-rows.test.ts); here the contract is the
// DOM the shells will mount.
import { render, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './diff-rows-fixture.svelte';

function body(id: string) {
	const el = document.querySelector(`[data-rows="${id}"]`);
	expect(el).toBeTruthy();
	return within(el as HTMLElement);
}

describe('DiffRowsSplit — the desktop split body', () => {
	it('renders an unchanged line on BOTH panes, each with its own number', () => {
		render(Fixture);
		const split = body('split-full');
		// l0 exists on the old pane and the new pane of the same row
		expect(split.getAllByText('l0')).toHaveLength(2);
		const cells = split
			.getAllByText('l0')
			.map((n) => n.closest('div'))
			.filter(Boolean) as HTMLElement[];
		// each pane's cell carries its own number bar
		expect(cells[0]?.textContent).toContain('1');
		expect(cells[1]?.textContent).toContain('1');
	});

	it('marks the changes: one − del, three + adds, tints on the whole cell', () => {
		render(Fixture);
		const split = body('split-full');
		expect(split.getAllByText('−')).toHaveLength(1);
		expect(split.getAllByText('+')).toHaveLength(3);
		// the tint spans the CELL (gutters included), not just the text
		const delCell = split.getByText('l4').closest('div') as HTMLElement;
		expect(delCell.classList.contains('bg-diff-del/15')).toBe(true);
		const addCell = split.getByText('EDITED').closest('div') as HTMLElement;
		expect(addCell.classList.contains('bg-diff-add/15')).toBe(true);
		// the pure adds render an EMPTY old pane (a lone new cell, no tint)
		const token = split.getByText('asdkjasdkj').closest('div') as HTMLElement;
		expect(token.classList.contains('bg-diff-add/15')).toBe(true);
	});

	it('the Changed-only collapse: context stays, the skipped run is a band, the head is silent', () => {
		render(Fixture);
		const collapsed = body('split-collapsed');
		// the band names the skipped run, in the split dialect (with the ⋯)
		expect(collapsed.getByText('⋯ 1 unchanged line')).toBeTruthy();
		// kept context lines render on BOTH panes; the silent edges do not
		expect(collapsed.getAllByText('l2')).toHaveLength(2);
		expect(collapsed.queryByText('l0')).toBeNull();
		expect(collapsed.queryByText('l1')).toBeNull();
	});
});

describe('DiffRowsUnified — the mobile unified body', () => {
	it('two number bars, one content column: the − line carries the OLD bar only', () => {
		render(Fixture);
		const unified = body('unified');
		// the del row: old bar 5, new bar blank, marker −, the content
		const delRow = unified.getByText('l4').closest('div') as HTMLElement;
		const [oldBar, newBar, marker, content] = [...delRow.children] as HTMLElement[];
		expect(oldBar.textContent).toBe('5');
		expect(newBar.textContent).toBe('');
		expect(marker.textContent).toBe('−');
		expect(content.textContent).toBe('l4');
		// the bar itself takes the row tint (the present side says its side)
		expect(oldBar.classList.contains('text-diff-del')).toBe(true);
	});

	it('a + line carries the NEW bar only; an unchanged line both', () => {
		render(Fixture);
		const unified = body('unified');
		const addRow = unified.getByText('EDITED').closest('div') as HTMLElement;
		const [oldBar, newBar, marker] = [...addRow.children] as HTMLElement[];
		expect(oldBar.textContent).toBe('');
		expect(newBar.textContent).toBe('5');
		expect(newBar.classList.contains('text-diff-add')).toBe(true);
		expect(marker.textContent).toBe('+');
		// context row: both bars numbered
		const ctxRow = unified.getByText('l2').closest('div') as HTMLElement;
		const [ctxOld, ctxNew, ctxMarker] = [...ctxRow.children] as HTMLElement[];
		expect(ctxOld.textContent).toBe('3');
		expect(ctxNew.textContent).toBe('3');
		expect(ctxMarker.textContent).toBe('');
	});

	it('the tint spans the whole row, gutters included; bands speak the unified dialect', () => {
		render(Fixture);
		const unified = body('unified');
		const delRow = unified.getByText('l4').closest('div') as HTMLElement;
		expect(delRow.classList.contains('bg-diff-del/15')).toBe(true);
		const addRow = unified.getByText('EDITED').closest('div') as HTMLElement;
		expect(addRow.classList.contains('bg-diff-add/15')).toBe(true);
		// no ⋯ prefix on the phone — the band is the bare count
		expect(unified.getByText('1 unchanged line')).toBeTruthy();
		expect(unified.queryByText('⋯ 1 unchanged line')).toBeNull();
		// the trailing token stays a real, visible add line (never a lone strip)
		expect(unified.getByText('asdkjasdkj')).toBeTruthy();
	});
});
