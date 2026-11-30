/**
 * fence-parse.ts — the pure half of the live code-block layer.
 *
 * Ordinary fenced code is LINE-SAFE: the opening/closing fence lines collapse
 * to a header/empty line, but every code line stays in the document. Cursor
 * movement therefore remains one source line at a time.
 *
 * Mermaid gets a rendered diagram above the untouched fence (line-safe too):
 * the Edit button focuses the fence and the raw source is always available.
 * The markdown document is never rewritten.
 */
import type { EditorState, Text } from '@codemirror/state';
import { selectionIntersects } from './widget-utils.ts';

export interface ParsedFence {
	from: number;
	to: number;
	openFrom: number;
	openTo: number;
	lang: string;
	code: string;
	startLine: number;
	endLine: number;
}

const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const cache = new WeakMap<Text, ParsedFence[]>();

/** Every closed top-level fenced code block, memoized by document version. */
export function parseFences(state: EditorState): ParsedFence[] {
	const cached = cache.get(state.doc);
	if (cached) return cached;
	const out: ParsedFence[] = [];
	const lines = state.doc.toString().split('\n');
	let i = 0;
	while (i < lines.length) {
		const open = OPEN.exec(lines[i]);
		if (!open) {
			i++;
			continue;
		}
		const marker = open[1];
		const lang = open[2].trim().split(/\s+/)[0] ?? '';
		let close = -1;
		for (let j = i + 1; j < lines.length; j++) {
			const candidate = lines[j].trim();
			if (
				candidate.startsWith(marker[0].repeat(marker.length)) &&
				candidate.replace(/[`~]/g, '') === ''
			) {
				close = j;
				break;
			}
		}
		if (close < 0) {
			i++;
			continue;
		}
		const lineFrom = (n: number) => state.doc.line(n + 1).from;
		const lineTo = (n: number) => state.doc.line(n + 1).to;
		out.push({
			from: lineFrom(i),
			to: lineTo(close),
			openFrom: lineFrom(i),
			openTo: lineTo(i),
			lang,
			code: lines.slice(i + 1, close).join('\n'),
			startLine: i,
			endLine: close
		});
		i = close + 1;
	}
	cache.set(state.doc, out);
	return out;
}

/**
 * The decoration SPECS for one document version — pure data, so the
 * line-safety contract (code lines are never covered by a replace range) is
 * testable without a view. `code-block-widget.ts` only turns these into
 * CodeMirror decorations.
 */
export type FenceDecoration =
	| { kind: 'diagram'; fence: ParsedFence }
	| { kind: 'header'; fence: ParsedFence; from: number; to: number }
	| { kind: 'hide'; from: number; to: number }
	| { kind: 'line'; from: number; cls: string };

export function fenceDecorations(state: EditorState): FenceDecoration[] {
	const out: FenceDecoration[] = [];
	for (const fence of parseFences(state)) {
		if (selectionIntersects(state, fence.from, fence.to)) continue;
		if (fence.lang.toLowerCase() === 'mermaid') {
			out.push({ kind: 'diagram', fence });
			continue;
		}
		// Opening line becomes a language/copy header; closing line disappears.
		out.push({ kind: 'header', fence, from: fence.openFrom, to: fence.openTo });
		out.push({ kind: 'hide', from: state.doc.line(fence.endLine + 1).from, to: fence.to });
		// Every code line STAYS a line: the class is decoration, the text and
		// its line breaks are untouched, so arrow/Vim j-k stay one-line steps.
		for (let lineNo = fence.startLine + 2; lineNo <= fence.endLine; lineNo++) {
			const classes = ['cm-code-block-line'];
			if (lineNo === fence.startLine + 2) classes.push('cm-code-block-first');
			if (lineNo === fence.endLine) classes.push('cm-code-block-last');
			out.push({ kind: 'line', from: state.doc.line(lineNo).from, cls: classes.join(' ') });
		}
	}
	return out;
}
