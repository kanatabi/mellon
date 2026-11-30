/**
 * widget-utils.ts — the small, shared toolbox under the editor widgets.
 *
 * Everything here is either a pure range helper or a syntax-tree probe. The
 * widgets are DECORATIONS ONLY: no helper in this folder ever changes a
 * document unless the caller hands CodeMirror an explicit transaction (the
 * task checkbox is the one deliberate case).
 */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Text } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

export interface DocSpan {
	from: number;
	to: number;
}

/** The code-family nodes a widget must never decorate over. */
const CODE_NODES = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'CodeText']);

/** The table node — image/task widgets skip its contents so their replace
 *  decorations can never overlap the table widget's block replacement. */
const TABLE_NODES = new Set(['Table']);

function hasAncestor(node: SyntaxNode | null, names: ReadonlySet<string>): boolean {
	let cursor = node;
	while (cursor) {
		if (names.has(cursor.name)) return true;
		cursor = cursor.parent;
	}
	return false;
}

/** True when `pos` sits inside a fenced/indented/inline code region. */
export function isInsideCode(state: EditorState, pos: number): boolean {
	const tree = syntaxTree(state);
	return hasAncestor(tree.resolveInner(pos, -1), CODE_NODES);
}

/** True when `pos` sits inside a GFM table the parser recognised. */
export function isInsideTable(state: EditorState, pos: number): boolean {
	const tree = syntaxTree(state);
	return hasAncestor(tree.resolveInner(pos, -1), TABLE_NODES);
}

/**
 * Does any selection range touch `[from, to]`? Boundaries count as inside:
 * a cursor placed exactly at the table's first/last character should reveal
 * the raw markdown, not keep the widget under the caret.
 */
export function selectionIntersects(state: EditorState, from: number, to: number): boolean {
	for (const range of state.selection.ranges) {
		if (range.from <= to && range.to >= from) return true;
	}
	return false;
}

/** The document span covering complete lines `startLine`..`endLine` (1-based). */
export function lineSpan(doc: Text, startLine: number, endLine: number): DocSpan {
	return { from: doc.line(startLine).from, to: doc.line(endLine).to };
}

/** Is the character at `index` escaped by an odd run of backslashes? */
export function isEscaped(text: string, index: number): boolean {
	let slashes = 0;
	for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) slashes++;
	return slashes % 2 === 1;
}

/** Resolve CommonMark's backslash escapes for display text. */
export function unescapeMarkdownText(value: string): string {
	return value.replace(/\\([\\`*{}[\]()#+\-.!_>~|])/g, '$1');
}

/**
 * A conservative URL gate for the image widget. Relative paths, http(s),
 * blob:, and image data: URLs are allowed; `javascript:`, `file:`, and other
 * schemes are rendered as an error fallback instead.
 */
export function isSafeImageSrc(src: string): boolean {
	const value = src.trim();
	if (!value) return false;
	if (value.startsWith('#')) return false;
	const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
	if (!scheme) return true; // relative / root-relative / protocol-relative
	const name = scheme[1].toLowerCase();
	if (name === 'http' || name === 'https' || name === 'blob') return true;
	if (name === 'data') return /^data:image\//i.test(value);
	return false;
}
