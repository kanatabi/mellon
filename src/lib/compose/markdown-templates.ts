/**
 * markdown-templates.ts — the formatting toolbar's pure brain (the compose
 * round, DESIGN-PORTAL §5.4/§6.6): every button is a MARKDOWN TEMPLATE, never
 * a rich-text transform. Bold inserts `**bold text**` with the placeholder
 * selected; the prefixes land at the touched lines' block start; the link
 * sheet's answer becomes `[text](url)`.
 *
 * The functions take a plain document slice (whole text + selection offsets)
 * and return a `TemplateEdit` — a pure description the editor dispatches.
 * No CodeMirror imports, no DOM, no post state: the module is offline
 * testable, like the rest of the house.
 */
import type { TemplateEdit } from '#lib/editor/types.ts';

/** The editor's read door: the whole document plus the main selection. */
export interface DocSelection {
	text: string;
	from: number;
	to: number;
}

const BOLD_PLACEHOLDER = 'bold text';
const ITALIC_PLACEHOLDER = 'italic text';

/**
 * Wrap the selection in a mark (`**` / `*`). An empty selection inserts the
 * template with its placeholder SELECTED — `**bold text**` lands with
 * `bold text` covered, so the next keystroke replaces it; a non-empty
 * selection wraps what is already there and keeps it covered.
 */
export function wrapMark(doc: DocSelection, mark: string, placeholder: string): TemplateEdit {
	const sel = doc.text.slice(doc.from, doc.to);
	const body = sel || placeholder;
	const insert = `${mark}${body}${mark}`;
	const at = doc.from;
	return {
		from: at,
		to: doc.to,
		insert,
		selection: { anchor: at + mark.length, head: at + mark.length + body.length }
	};
}

export function boldEdit(doc: DocSelection): TemplateEdit {
	return wrapMark(doc, '**', BOLD_PLACEHOLDER);
}

export function italicEdit(doc: DocSelection): TemplateEdit {
	return wrapMark(doc, '*', ITALIC_PLACEHOLDER);
}

/** Split a document into line records (text + whole-document offsets). */
interface Line {
	text: string;
	from: number;
	to: number;
}

function linesOf(text: string): Line[] {
	const out: Line[] = [];
	let at = 0;
	for (const raw of text.split('\n')) {
		out.push({ text: raw, from: at, to: at + raw.length });
		at += raw.length + 1;
	}
	return out;
}

/**
 * Prefix every line the selection touches (`## `, `- `, `> `…): the marker
 * lands AFTER the line's indentation, at its block start — the slash menu's
 * own grammar. Pure templates, no toggling: pressing twice prefixes twice,
 * honestly. The caret lands at the last touched line's end.
 */
export function prefixLines(doc: DocSelection, prefix: string): TemplateEdit {
	const lines = linesOf(doc.text);
	const start = Math.min(doc.from, doc.to);
	const end = Math.max(doc.from, doc.to);
	let first = lines.findIndex((l) => start <= l.to);
	if (first < 0) first = lines.length - 1; // a cursor at the very end
	let last = lines.findIndex((l) => end <= l.to);
	if (last < 0) last = lines.length - 1;

	const rebuilt: string[] = [];
	for (let i = first; i <= last; i++) {
		const line = lines[i];
		const indent = /^[ \t]*/.exec(line.text)?.[0] ?? '';
		rebuilt.push(`${indent}${prefix}${line.text.slice(indent.length)}`);
	}
	const from = lines[first].from;
	const to = lines[last].to;
	const insert = rebuilt.join('\n');
	// the range spans the FIRST line's start to the LAST line's end; the
	// untouched lines in between ride inside `insert` unchanged
	const offset = lines[first].from;
	return { from, to, insert, selection: { anchor: offset + insert.length } };
}

export function heading2Edit(doc: DocSelection): TemplateEdit {
	return prefixLines(doc, '## ');
}

export function listEdit(doc: DocSelection): TemplateEdit {
	return prefixLines(doc, '- ');
}

export function quoteEdit(doc: DocSelection): TemplateEdit {
	return prefixLines(doc, '> ');
}

/**
 * The link sheet's answer: `[text](url)` replacing the selection (or landing
 * at the caret), with the caret left just after the `)`. Inputs arrive
 * trimmed — the sheet owns that affordance; this only shapes the markdown.
 */
export function linkEdit(doc: DocSelection, text: string, url: string): TemplateEdit {
	const insert = `[${text}](${url})`;
	return {
		from: doc.from,
		to: doc.to,
		insert,
		selection: { anchor: doc.from + insert.length }
	};
}
