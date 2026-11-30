import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
	isEscaped,
	isSafeImageSrc,
	lineSpan,
	selectionIntersects,
	unescapeMarkdownText
} from './widget-utils.ts';

describe('selectionIntersects — the reveal contract', () => {
	const cursor = EditorState.create({ doc: 'abcdefghij', selection: { anchor: 3 } });

	it('a cursor outside the range does not reveal', () => {
		expect(selectionIntersects(cursor, 0, 2)).toBe(false);
		expect(selectionIntersects(cursor, 4, 6)).toBe(false);
	});

	it('a cursor on either boundary counts as inside', () => {
		expect(selectionIntersects(cursor, 3, 5)).toBe(true);
		expect(selectionIntersects(cursor, 0, 3)).toBe(true);
		expect(selectionIntersects(cursor, 3, 3)).toBe(true);
	});

	it('a selection spanning the range reveals it', () => {
		const selected = EditorState.create({ doc: 'abcdefghij', selection: { anchor: 2, head: 8 } });
		expect(selectionIntersects(selected, 4, 6)).toBe(true);
		expect(selectionIntersects(selected, 9, 10)).toBe(false);
	});

	it('every selection range counts (multi-range selections)', () => {
		const multi = EditorState.create({
			doc: 'abcdefghij',
			selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(9)], 0),
			extensions: EditorState.allowMultipleSelections.of(true)
		});
		expect(selectionIntersects(multi, 8, 10)).toBe(true);
		expect(selectionIntersects(multi, 4, 6)).toBe(false);
	});
});

describe('lineSpan — complete-line ranges', () => {
	const doc = EditorState.create({ doc: 'one\ntwo\nthree' }).doc;

	it('covers line starts and line ends, never the following newline', () => {
		expect(lineSpan(doc, 1, 2)).toEqual({ from: 0, to: 7 });
		expect(lineSpan(doc, 2, 3)).toEqual({ from: 4, to: 13 });
	});

	it('a single line is its own span', () => {
		expect(lineSpan(doc, 1, 1)).toEqual({ from: 0, to: 3 });
	});
});

describe('markdown text helpers', () => {
	it('detects an odd backslash run as escaping', () => {
		expect(isEscaped('\\![a](b)', 1)).toBe(true);
		expect(isEscaped('\\\\![a](b)', 2)).toBe(false);
		expect(isEscaped('![a](b)', 0)).toBe(false);
	});

	it('resolves CommonMark backslash escapes for display', () => {
		expect(unescapeMarkdownText('a \\| b')).toBe('a | b');
		expect(unescapeMarkdownText('\\*not emphasis\\*')).toBe('*not emphasis*');
		expect(unescapeMarkdownText('a \\\\ b')).toBe('a \\ b');
	});
});

describe('isSafeImageSrc — the URL gate', () => {
	it('accepts relative, http(s), blob and image data URLs', () => {
		expect(isSafeImageSrc('img/photo.png')).toBe(true);
		expect(isSafeImageSrc('/uploads/photo.png')).toBe(true);
		expect(isSafeImageSrc('https://example.com/a.png')).toBe(true);
		expect(isSafeImageSrc('blob:https://example.com/123')).toBe(true);
		expect(isSafeImageSrc('data:image/png;base64,AAAA')).toBe(true);
	});

	it('rejects scripts, files and non-image data URLs', () => {
		expect(isSafeImageSrc('javascript:alert(1)')).toBe(false);
		expect(isSafeImageSrc('file:///etc/passwd')).toBe(false);
		expect(isSafeImageSrc('data:text/html,<script>alert(1)</script>')).toBe(false);
		expect(isSafeImageSrc('')).toBe(false);
	});
});
