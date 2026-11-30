import { describe, expect, it } from 'vitest';
import {
	hasUnescapedPipe,
	isBlockStart,
	parseDelimiterRow,
	parseTableAt,
	parseTables,
	splitTableRow
} from './table-widget.ts';

describe('splitTableRow — GFM row cells', () => {
	it('strips optional outer pipes', () => {
		expect(splitTableRow('| a | b |')).toEqual(['a', 'b']);
		expect(splitTableRow('a | b')).toEqual(['a', 'b']);
	});

	it('keeps an escaped pipe inside its cell', () => {
		expect(splitTableRow('| a \\| b | c |')).toEqual(['a | b', 'c']);
	});

	it('keeps an escaped trailing pipe as content', () => {
		expect(splitTableRow('| a \\|')).toEqual(['a |']);
	});

	it('preserves empty cells', () => {
		expect(splitTableRow('| a |  | c |')).toEqual(['a', '', 'c']);
	});
});

describe('hasUnescapedPipe / isBlockStart — the guard rails', () => {
	it('ignores escaped pipes', () => {
		expect(hasUnescapedPipe('a \\| b')).toBe(false);
		expect(hasUnescapedPipe('a | b')).toBe(true);
	});

	it('recognises a list item that would shadow a delimiter row', () => {
		expect(isBlockStart('- | -')).toBe(true);
		expect(isBlockStart('--- | ---')).toBe(false);
		expect(isBlockStart('| --- | --- |')).toBe(false);
	});
});

describe('parseDelimiterRow — GFM alignment', () => {
	it('maps colons to left, center and right; bare dashes stay unspecified', () => {
		expect(parseDelimiterRow('| --- | :--- | ---: | :---: |')).toEqual([
			null,
			'left',
			'right',
			'center'
		]);
	});

	it('accepts one or more hyphens (markdown-it parity)', () => {
		expect(parseDelimiterRow('| - | -- |')).toEqual([null, null]);
	});

	it('rejects non-delimiter cells and a dash-only line without pipes', () => {
		expect(parseDelimiterRow('| --- | nope |')).toBeNull();
		expect(parseDelimiterRow('---')).toBeNull();
	});

	it('rejects a delimiter row that a list item shadows', () => {
		expect(parseDelimiterRow('- | -')).toBeNull();
	});
});

describe('parseTableAt — header + delimiter + body', () => {
	const lines = [
		'| Name | Score |',
		'| :--- | ---: |',
		'| Ada | 10 |',
		'| Lin | 9 |',
		'',
		'after the table'
	];

	it('parses header, alignments, body and the line span', () => {
		expect(parseTableAt(lines, 0)).toEqual({
			startLine: 0,
			endLine: 3,
			header: ['Name', 'Score'],
			alignments: ['left', 'right'],
			rows: [
				['Ada', '10'],
				['Lin', '9']
			]
		});
	});

	it('accepts a header-only table', () => {
		expect(parseTableAt(['| A | B |', '| --- | :---: |'], 0)).toEqual({
			startLine: 0,
			endLine: 1,
			header: ['A', 'B'],
			alignments: [null, 'center'],
			rows: []
		});
	});

	it('stops the body at a non-row line', () => {
		const table = parseTableAt(['a | b', '--- | ---', '1 | 2', 'plain paragraph', '3 | 4'], 0);
		expect(table?.rows).toEqual([['1', '2']]);
		expect(table?.endLine).toBe(2);
	});

	it('requires the delimiter column count to match the header', () => {
		expect(parseTableAt(['| A | B |', '| --- |'], 0)).toBeNull();
	});

	it('does not mistake a setext heading for a table', () => {
		expect(parseTableAt(['Title', '---'], 0)).toBeNull();
	});

	it('does not mistake a list item for a table', () => {
		expect(parseTableAt(['a | b', '- | -', '1 | 2'], 0)).toBeNull();
	});
});

describe('parseTables — document scan', () => {
	it('finds multiple tables and skips their body lines', () => {
		const tables = parseTables([
			'| A |',
			'| --- |',
			'| 1 |',
			'',
			'paragraph',
			'',
			'| B | C |',
			'| :---: | ---: |',
			'| 2 | 3 |',
			'| 4 | 5 |'
		]);
		expect(tables.map((table) => [table.startLine, table.endLine])).toEqual([
			[0, 2],
			[6, 9]
		]);
		expect(tables[1].alignments).toEqual(['center', 'right']);
	});

	it('returns [] when there are no tables', () => {
		expect(parseTables(['# heading', '', 'just a paragraph'])).toEqual([]);
	});

	it('ignores tables inside fenced code', () => {
		const tables = parseTables([
			'```markdown',
			'| A |',
			'| --- |',
			'| 1 |',
			'```',
			'',
			'| B |',
			'| --- |'
		]);
		expect(tables.map((table) => table.startLine)).toEqual([6]);
	});

	it('treats a mismatched fence character as content, not a close', () => {
		const tables = parseTables(['~~~', '| A |', '| --- |', '```', '| B |', '| --- |']);
		expect(tables).toEqual([]);
	});
});
