/**
 * table-widget.ts — the GFM table live-preview layer.
 *
 * A table whose selection is OUTSIDE is replaced (as a block decoration) by a
 * read-only, horizontally scrollable HTML table. Put the caret inside the
 * table and the decoration disappears: the source pipes return, editable. A
 * click on the rendered table parks the caret at the table's first line so the
 * source is one click away.
 *
 * The parser below is deliberately standalone (no Lezer dependency) and is
 * the tested contract: header row + delimiter row, with the delimiter row's
 * leading/trailing colons deciding left/center/right alignment. `null` means
 * unspecified (the HTML default, left).
 */
import type { EditorState, Extension, Range } from '@codemirror/state';
import { RangeSet, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { isInsideCode, selectionIntersects, unescapeMarkdownText } from './widget-utils.ts';

export type TableAlignment = 'left' | 'center' | 'right' | null;

export interface ParsedTable {
	/** 0-based line index of the header row. */
	startLine: number;
	/** 0-based line index of the last header/body row. */
	endLine: number;
	header: string[];
	alignments: TableAlignment[];
	rows: string[][];
}

const DELIMITER_CELL = /^:?-+:?$/;
const BLOCK_START =
	/^(?: {0,3})(?:#{1,6}(?:\s|$)|>|(?:[-+*]|\d{1,9}[.)])\s|`{3,}|~{3,}|(?:-{3,}|\*{3,}|_{3,})\s*$)/;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^\s{0,3}(`{3,}|~{3,})\s*$/;

/** A line that opens another block — a table row/header/delimiter can't. */
export function isBlockStart(line: string): boolean {
	return BLOCK_START.test(line);
}

/** Does the line contain a pipe that is not backslash-escaped? */
export function hasUnescapedPipe(line: string): boolean {
	for (let i = 0; i < line.length; i++) {
		if (line[i] === '\\') {
			i++;
			continue;
		}
		if (line[i] === '|') return true;
	}
	return false;
}

/**
 * Split one GFM table row on its unescaped pipes. Outer pipes are optional;
 * `\|` stays inside the cell as a literal pipe. Cells are trimmed.
 */
export function splitTableRow(line: string): string[] {
	let value = line.trim();
	if (value.startsWith('|')) value = value.slice(1);
	if (value.endsWith('|') && !isEscapedAt(value, value.length - 1)) {
		value = value.slice(0, -1);
	}
	const cells: string[] = [];
	let current = '';
	for (let i = 0; i < value.length; i++) {
		const char = value[i];
		if (char === '\\' && i + 1 < value.length) {
			const next = value[i + 1];
			current += next === '|' || next === '\\' ? next : char + next;
			i++;
			continue;
		}
		if (char === '|') {
			cells.push(current.trim());
			current = '';
			continue;
		}
		current += char;
	}
	cells.push(current.trim());
	return cells;
}

function isEscapedAt(text: string, index: number): boolean {
	let slashes = 0;
	for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) slashes++;
	return slashes % 2 === 1;
}

/** Parse a delimiter row into per-column alignment, or null if invalid. */
export function parseDelimiterRow(line: string): TableAlignment[] | null {
	if (!hasUnescapedPipe(line) || isBlockStart(line)) return null;
	const cells = splitTableRow(line);
	if (cells.length === 0) return null;
	const alignments: TableAlignment[] = [];
	for (const cell of cells) {
		if (!DELIMITER_CELL.test(cell)) return null;
		const left = cell.startsWith(':');
		const right = cell.endsWith(':');
		alignments.push(left && right ? 'center' : left ? 'left' : right ? 'right' : null);
	}
	return alignments;
}

/**
 * Parse a table whose header sits at `startLine` (0-based). Returns null when
 * the pair isn't header+delimiter or the column counts disagree.
 */
export function parseTableAt(lines: readonly string[], startLine: number): ParsedTable | null {
	const headerLine = lines[startLine];
	const delimiterLine = lines[startLine + 1];
	if (headerLine === undefined || delimiterLine === undefined) return null;
	if (!hasUnescapedPipe(headerLine) || isBlockStart(headerLine)) return null;
	const alignments = parseDelimiterRow(delimiterLine);
	if (!alignments) return null;
	const header = splitTableRow(headerLine);
	if (header.length !== alignments.length) return null;

	const rows: string[][] = [];
	let endLine = startLine + 1;
	for (let i = startLine + 2; i < lines.length; i++) {
		const line = lines[i];
		if (!line.trim() || !hasUnescapedPipe(line) || isBlockStart(line)) break;
		rows.push(splitTableRow(line));
		endLine = i;
	}
	return { startLine, endLine, header, alignments, rows };
}

/** Every table in a document, in line order. Fenced code is skipped. */
export function parseTables(lines: readonly string[]): ParsedTable[] {
	const tables: ParsedTable[] = [];
	let fence: string | null = null;
	for (let i = 0; i < lines.length - 1; i++) {
		const line = lines[i];
		if (fence) {
			const close = FENCE_CLOSE.exec(line);
			if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
			continue;
		}
		const open = FENCE_OPEN.exec(line);
		if (open) {
			fence = open[1];
			continue;
		}
		const table = parseTableAt(lines, i);
		if (!table) continue;
		tables.push(table);
		i = table.endLine;
	}
	return tables;
}

function tableKey(table: ParsedTable): string {
	return JSON.stringify([table.header, table.alignments, table.rows]);
}

function applyAlignment(cell: HTMLTableCellElement, alignment: TableAlignment): void {
	if (alignment) cell.style.textAlign = alignment;
}

class TableWidget extends WidgetType {
	constructor(
		private readonly table: ParsedTable,
		private readonly from: number,
		private readonly key: string
	) {
		super();
	}

	eq(other: TableWidget): boolean {
		return this.from === other.from && this.key === other.key;
	}

	get estimatedHeight(): number {
		return Math.min(520, 32 + (this.table.rows.length + 1) * 30);
	}

	toDOM(view: EditorView): HTMLElement {
		const wrapper = document.createElement('div');
		wrapper.className = 'cm-table-widget';
		wrapper.setAttribute('role', 'group');
		wrapper.setAttribute('aria-label', 'Markdown table preview');

		const scroll = document.createElement('div');
		scroll.className = 'cm-table-widget-scroll';

		const table = document.createElement('table');
		table.className = 'cm-table-widget-table';
		table.setAttribute('role', 'table');

		const thead = document.createElement('thead');
		const headRow = document.createElement('tr');
		this.table.header.forEach((text, column) => {
			const th = document.createElement('th');
			th.textContent = unescapeMarkdownText(text);
			th.scope = 'col';
			applyAlignment(th, this.table.alignments[column]);
			headRow.appendChild(th);
		});
		thead.appendChild(headRow);
		table.appendChild(thead);

		const tbody = document.createElement('tbody');
		for (const row of this.table.rows) {
			const tr = document.createElement('tr');
			this.table.header.forEach((_, column) => {
				const td = document.createElement('td');
				td.textContent = unescapeMarkdownText(row[column] ?? '');
				applyAlignment(td, this.table.alignments[column]);
				tr.appendChild(td);
			});
			tbody.appendChild(tr);
		}
		table.appendChild(tbody);

		// Clicking the rendered table reveals the source at the table's start.
		// The decoration vanishes in that same selection update by design.
		table.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			view.dispatch({
				selection: { anchor: this.from },
				scrollIntoView: true
			});
		});

		scroll.appendChild(table);
		wrapper.appendChild(scroll);
		return wrapper;
	}
}

const tableTheme = EditorView.baseTheme({
	'.cm-table-widget': {
		padding: '0.4em 0'
	},
	'.cm-table-widget-scroll': {
		overflowX: 'auto',
		overflowY: 'hidden',
		maxWidth: '100%'
	},
	'.cm-table-widget-table': {
		borderCollapse: 'collapse',
		minWidth: 'max-content',
		fontSize: '0.9em',
		lineHeight: '1.5'
	},
	'.cm-table-widget-table th, .cm-table-widget-table td': {
		border: '1px solid var(--border, #d4d4d8)',
		padding: '0.3em 0.65em',
		whiteSpace: 'nowrap',
		verticalAlign: 'top'
	},
	'.cm-table-widget-table th': {
		backgroundColor: 'var(--muted, #f4f4f5)',
		fontWeight: '600'
	},
	'.cm-table-widget-table tbody tr:nth-child(even)': {
		backgroundColor: 'var(--muted, #f4f4f5)'
	}
});

interface TableWidgetState {
	tables: ParsedTable[];
	decorations: DecorationSet;
}

function buildTableState(state: EditorState, tables?: readonly ParsedTable[]): TableWidgetState {
	const parsed = tables ?? parseTables(state.doc.toString().split('\n'));
	const ranges: Array<Range<Decoration>> = [];
	for (const table of parsed) {
		const from = state.doc.line(table.startLine + 1).from;
		const to = state.doc.line(table.endLine + 1).to;
		if (selectionIntersects(state, from, to)) continue;
		if (isInsideCode(state, from)) continue;
		const widget = new TableWidget(table, from, tableKey(table));
		ranges.push(Decoration.replace({ widget, block: true }).range(from, to));
	}
	return {
		tables: [...parsed],
		decorations: RangeSet.of(ranges, true)
	};
}

// Block decorations may NOT come from a ViewPlugin (CodeMirror throws
// "Block decorations may not be specified via plugins") — the table layer is
// a StateField that exposes its decoration set through EditorView.decorations.
const tableField = StateField.define<TableWidgetState>({
	create: (state) => buildTableState(state),
	update(value, transaction) {
		if (transaction.docChanged) return buildTableState(transaction.state);
		if (transaction.selection) return buildTableState(transaction.state, value.tables);
		return value;
	},
	provide: (field) => EditorView.decorations.from(field, (value) => value.decorations)
});

/** The table live-preview extension. Decorations only; never writes the doc. */
export function tableWidget(): Extension {
	return [tableTheme, tableField];
}
