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
	it('renders an unchanged line on BOTH panes of the same row', () => {
		render(Fixture);
		const split = body('split-full');
		// l0 exists on the old pane and the new pane of one row, each pane
		// carrying its own number bar (both are line 1 here; the model's
		// two-bar grammar is pinned by the pure suite)
		expect(split.getAllByText('l0')).toHaveLength(2);
		const cells = split
			.getAllByText('l0')
			.map((n) => n.closest('[role="cell"]'))
			.filter(Boolean) as HTMLElement[];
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

describe('DiffRowsSplit — the split body’s table semantics (DESIGN-PORTAL §8)', () => {
	it('is a named role=table whose two columns carry the pane header names', () => {
		render(Fixture);
		const split = body('split-full');
		const table = split.getByRole('table');
		expect(table.getAttribute('aria-label')).toBe('Body diff');
		// the columns are named once, in the header rowgroup — the shell's
		// VISIBLE pane headers are the sighted echo of these names
		const groups = split.getAllByRole('rowgroup');
		expect(groups).toHaveLength(2);
		const headers = within(groups[0]).getAllByRole('columnheader');
		expect(headers.map((h) => h.textContent)).toEqual(['saved (head)', 'pending']);
		expect(within(groups[0]).getAllByRole('row')).toHaveLength(1);
		// the body rowgroup holds rows and cells only — no headers drift into it
		expect(within(groups[1]).queryByRole('columnheader')).toBeNull();
	});

	it('every visual row is a row of two cells, old pane first', () => {
		render(Fixture);
		const split = body('split-full');
		const rows = split.getAllByRole('row');
		// 12 pair rows (the fixture's full pairing) + the header row
		expect(rows).toHaveLength(13);
		const bodyRows = rows.filter((r) => r.querySelectorAll('[role="cell"]').length > 0);
		expect(bodyRows).toHaveLength(12);
		for (const row of bodyRows) {
			const cells = row.querySelectorAll(':scope > [role="cell"]');
			expect(cells).toHaveLength(2);
			// the divider rides the OLD pane only — column one, always first
			expect(cells[0].classList.contains('border-r')).toBe(true);
			expect(cells[1].classList.contains('border-r')).toBe(false);
		}
	});

	it('a gap band rides as an announced single-cell row, not skipped furniture', () => {
		render(Fixture);
		const collapsed = body('split-collapsed');
		const band = collapsed.getByText('⋯ 1 unchanged line');
		const row = band.closest('[role="row"]') as HTMLElement;
		expect(row).toBeTruthy();
		expect(row.querySelectorAll(':scope > [role="cell"]')).toHaveLength(1);
		expect(row.querySelector('[role="cell"]')?.textContent).toContain('⋯ 1 unchanged line');
	});
});

describe('DiffRowsSplit — the six-track anatomy mirrors the page’s pane-head grid', () => {
	// the pane head and the body must share ONE track grammar, or the
	// split's cells drift off their panes (the review's 1440 bug: two
	// cells auto-placed into the 3rem/1.25rem tracks, content squeezed
	// to one character per line)
	const TRACKS = 'grid-cols-[3rem_1.25rem_1fr_3rem_1.25rem_1fr]';

	it('spans each pane cell across its number, marker and content tracks (col-span-3)', () => {
		render(Fixture);
		const split = body('split-full');
		const rows = split
			.getAllByRole('row')
			.filter((r) => r.querySelectorAll(':scope > [role="cell"]').length === 2);
		expect(rows.length).toBeGreaterThan(0);
		for (const row of rows) {
			expect(row.classList.contains('grid')).toBe(true);
			expect(row.classList.contains(TRACKS)).toBe(true);
			for (const cell of row.querySelectorAll(':scope > [role="cell"]')) {
				expect(cell.classList.contains('col-span-3')).toBe(true);
			}
		}
	});

	it('spans the gap band across all six tracks (col-span-6)', () => {
		render(Fixture);
		const collapsed = body('split-collapsed');
		const band = collapsed.getByText('⋯ 1 unchanged line');
		const cell = band.closest('[role="cell"]') as HTMLElement;
		expect(cell.classList.contains('col-span-6')).toBe(true);
		const row = band.closest('[role="row"]') as HTMLElement;
		expect(row.classList.contains('grid')).toBe(true);
		expect(row.classList.contains(TRACKS)).toBe(true);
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
