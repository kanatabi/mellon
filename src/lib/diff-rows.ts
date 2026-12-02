/**
 * diff-rows.ts — the NORMALIZED diff row model, the seam the full-matrix
 * round froze before any page branch touched the diff surfaces
 * (DESIGN-PORTAL §14.5): desktop keeps the split table, mobile renders one
 * unified body — two line-number bars, a marker, one content column — and
 * both consume the SAME row grain instead of the two view-shaped types the
 * 2026-11 round minted (SplitRow for the split page, UnifiedLine for its
 * inline mode — each view spoke its own dialect, so every new state meant
 * a second composer).
 *
 * The grain: ONE line's worth of truth, view-agnostic —
 *
 *   kind     unchanged | add | remove | context | gap
 *   side     'old' (a deletion) | 'new' (an addition) | 'both'
 *   lnOld    the saved side's line number, when the side is present
 *   lnNew    the pending side's number
 *   marker   '' | '−' | '+' — the marker column's glyph
 *   content  the line's text (gap rows: empty; the count rides `hidden`)
 *
 * A change pair (one deleted line + its replacement) is TWO rows — the
 * mobile body lists them flat (− then +), the desktop pairing puts them on
 * one visual row index-for-index (`pairRows`). Context is an unchanged
 * line the Changed-only collapse KEPT (the stamp that lets the renderer
 * and the tests tell "here because it changed" from "here because it is
 * context"). Metadata is the other grain the diff states render — one row
 * per field — carried as `DiffMetaRow` beside the line rows.
 *
 * Pure, offline-testable, no Svelte — like the rest of the house engines.
 * The post domain's bridge into this model lives in post-diff.ts; the
 * generic engine here never imports a post shape.
 */
import { diffLines } from './diff.ts';

export type DiffRowKind = 'unchanged' | 'add' | 'remove' | 'context' | 'gap';

/** The side a row belongs to: 'old' for deletions, 'new' for additions,
 *  'both' for the lines that exist on the two sides with the same text —
 *  and for gap bands. */
export type DiffSide = 'old' | 'new' | 'both';

/** One normalized line. The split view pairs rows (pairRows); the unified
 *  view lists them as-is. */
export type DiffRow = {
	kind: DiffRowKind;
	side: DiffSide;
	lnOld: number | null;
	lnNew: number | null;
	marker: '' | '−' | '+';
	content: string;
	/** Gap rows only: how many unchanged lines the band stands for. */
	hidden?: number;
};

/** The metadata grain — one row per field, the shape the desktop table and
 *  the mobile field cards both render. `thumb` marks a value that IS an
 *  image URL (the cover): the row's value blocks draw its thumbnail beside
 *  the text instead of printing a bare URL. */
export type DiffMetaRow = {
	kind: 'meta';
	key: string;
	label: string;
	from: string;
	to: string;
	status: 'unchanged' | 'changed';
	thumb?: boolean;
};

const SAME: Pick<DiffRow, 'side' | 'marker'> = { side: 'both', marker: '' };

/** The flat normalized sequence over two line texts. Dels flush before
 *  their adds inside a change block (diffLines' contract), unchanged rows
 *  carry BOTH numbers, and the never-changed trailing empty line stays an
 *  honest add row — never an invisible strip. */
export function diffRows(before: string, after: string): DiffRow[] {
	const rows: DiffRow[] = [];
	let lnOld = 0;
	let lnNew = 0;
	for (const op of diffLines(before, after)) {
		if (op.kind === 'same') {
			lnOld++;
			lnNew++;
			rows.push({ kind: 'unchanged', ...SAME, lnOld, lnNew, content: op.text });
		} else if (op.kind === 'del') {
			lnOld++;
			rows.push({ kind: 'remove', side: 'old', marker: '−', lnOld, lnNew: null, content: op.text });
		} else {
			lnNew++;
			rows.push({ kind: 'add', side: 'new', marker: '+', lnOld: null, lnNew, content: op.text });
		}
	}
	return rows;
}

/** The desktop split body's visual row: an old/new pair (a lopsided block
 *  null-pads the shorter side — the Gitlab alignment), or a gap band
 *  spanning both panes. */
export type SplitDiffRow =
	{ kind: 'pair'; old: DiffRow | null; new: DiffRow | null } | { kind: 'gap'; hidden: number };

/** Pair the flat rows for the split table: an unchanged/context row pairs
 *  with itself (its two numbers land one per pane); a change block's
 *  removes and adds pair index-for-index, null-padding the shorter list so
 *  both panes keep the SAME row count. */
export function pairRows(rows: DiffRow[]): SplitDiffRow[] {
	const out: SplitDiffRow[] = [];
	let i = 0;
	while (i < rows.length) {
		const row = rows[i];
		if (row.kind === 'gap') {
			out.push({ kind: 'gap', hidden: row.hidden ?? 0 });
			i++;
			continue;
		}
		if (row.kind === 'unchanged' || row.kind === 'context') {
			out.push({ kind: 'pair', old: row, new: row });
			i++;
			continue;
		}
		// a change block: removes and adds, whatever their interleave
		const removes: DiffRow[] = [];
		const adds: DiffRow[] = [];
		while (i < rows.length && (rows[i].kind === 'remove' || rows[i].kind === 'add')) {
			(rows[i].kind === 'remove' ? removes : adds).push(rows[i]);
			i++;
		}
		for (let k = 0; k < Math.max(removes.length, adds.length); k++) {
			out.push({ kind: 'pair', old: removes[k] ?? null, new: adds[k] ?? null });
		}
	}
	return out;
}

function gapRow(hidden: number): DiffRow {
	return { kind: 'gap', ...SAME, lnOld: null, lnNew: null, content: '', hidden };
}

/** The "Changed only" collapse, at the row grain: every change keeps ±`context`
 *  unchanged rows (stamped 'context' so the renderer can tell them from
 *  live changes), the runs beyond collapse into single gap bands naming how
 *  many lines they hide. Leading and trailing silence stays silent (the
 *  GitHub grammar the 2026-11 round shipped); a change-free document is one
 *  band over the whole body — nothing changed, every line hidden. */
export function collapseRegions(rows: DiffRow[], context = 2): DiffRow[] {
	const kept = new Set<number>();
	rows.forEach((row, i) => {
		if (row.kind === 'add' || row.kind === 'remove') {
			for (let j = Math.max(0, i - context); j <= Math.min(rows.length - 1, i + context); j++) {
				kept.add(j);
			}
		}
	});
	if (kept.size === 0) return rows.length ? [gapRow(rows.length)] : [];

	const out: DiffRow[] = [];
	let prev = -1;
	for (const i of [...kept].sort((a, b) => a - b)) {
		if (prev >= 0 && i - prev > 1) out.push(gapRow(i - prev - 1));
		const row = rows[i];
		out.push(row.kind === 'unchanged' ? { ...row, kind: 'context' } : row);
		prev = i;
	}
	return out;
}

/** The counts the diff furniture quotes: additions, deletions, and the
 *  change REGIONS the Changed-only view SHOWS — anchors within
 *  2·context+1 of each other keep into ONE region (their kept windows
 *  touch, no band between), the same grouping collapseRegions paints, so
 *  the number beside the body agrees with what the eye counts there.
 *  Raw change blocks would disagree whenever two near edits merge into
 *  one region — the number must never overcount the view. */
export function diffStats(
	rows: DiffRow[],
	context = 2
): { adds: number; dels: number; regions: number } {
	let adds = 0;
	let dels = 0;
	const anchors: number[] = [];
	rows.forEach((row, i) => {
		if (row.kind === 'add') {
			adds++;
			anchors.push(i);
		} else if (row.kind === 'remove') {
			dels++;
			anchors.push(i);
		}
	});
	let regions = 0;
	let prev = -1;
	for (const i of anchors) {
		if (prev < 0 || i - prev > 2 * context + 1) regions++;
		prev = i;
	}
	return { adds, dels, regions };
}

/** Compose one metadata row; the status derives from the values. */
export function metaRow(
	key: string,
	label: string,
	from: string,
	to: string,
	thumb = false
): DiffMetaRow {
	return {
		kind: 'meta',
		key,
		label,
		from,
		to,
		status: from === to ? 'unchanged' : 'changed',
		thumb
	};
}
