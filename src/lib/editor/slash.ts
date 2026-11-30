/**
 * slash.ts — the slash menu's brain, kept DOM-free so it is testable in the
 * `node` vitest project:
 *
 *  - `findSlashTrigger` detects `/` at a block start or after whitespace and
 *    refuses to trigger inside code (the syntax tree is the authority);
 *  - `filterCommands` is the menu's query filter;
 *  - `slashCommandChanges` turns a command + trigger into a pure edit — the
 *    component dispatches it through the live EditorView.
 *
 * The UI (overlay, keyboard navigation) lives in MarkdownEditor.svelte; this
 * module never touches `document`, never mutates the document directly, and
 * imports no post/API code.
 */
import type { EditorState, Extension } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { EditorCommand, SlashEdit, SlashTrigger } from './types.ts';

const CODE_NODES = new Set(['FencedCode', 'CodeBlock', 'CodeText', 'InlineCode']);

/** Is this offset inside a code region? The slash menu stays silent there. */
export function insideCode(state: EditorState, pos: number): boolean {
	const tree = syntaxTree(state);
	let node = tree.resolveInner(Math.max(0, pos), -1);
	while (node) {
		if (CODE_NODES.has(node.name)) return true;
		if (!node.parent) break;
		node = node.parent;
	}
	return false;
}

/**
 * Detect an open slash context at the main selection.
 *
 * Grammar: an empty selection, on a line whose text before the cursor ends in
 * `/` + optional non-space query, with the `/` at line start or preceded by
 * whitespace. `foo/bar` (inside a word) never triggers.
 */
export function findSlashTrigger(state: EditorState): SlashTrigger | null {
	const selection = state.selection.main;
	if (!selection.empty) return null;
	const pos = selection.head;
	const line = state.doc.lineAt(pos);
	const before = state.doc.sliceString(line.from, pos);
	const match = /(?:^|[ \t])\/([^\s/]*)$/.exec(before);
	if (!match) return null;
	const query = match[1];
	const from = line.from + before.length - (query.length + 1);
	if (insideCode(state, from - 1)) return null;
	const indent = /^[ \t]*/.exec(line.text)?.[0] ?? '';
	return {
		lineFrom: line.from,
		from,
		to: pos,
		query,
		atBlockStart: before.slice(0, before.length - (query.length + 1)).trim() === '',
		indent
	};
}

/** Normalize for filtering: lowercase, separators become spaces. */
function normalize(text: string): string {
	return text.toLowerCase().replace(/[-_/]+/g, ' ');
}

/**
 * The component's live feed: report document/selection changes to the host,
 * which owns the overlay state. The extension carries no UI and no state.
 */
export function createSlashWatcher(
	onUpdate: (state: EditorState, view: EditorView, docChanged: boolean) => void
): Extension {
	return EditorView.updateListener.of((update) => {
		if (update.docChanged || update.selectionSet) {
			onUpdate(update.state, update.view, update.docChanged);
		}
	});
}

/** The menu's live filter — title, id and keywords are all searchable. */
export function filterCommands(commands: EditorCommand[], query: string): EditorCommand[] {
	const needle = normalize(query.trim());
	if (!needle) return commands;
	return commands.filter((command) =>
		normalize(`${command.id} ${command.title} ${(command.keywords ?? []).join(' ')}`).includes(
			needle
		)
	);
}

/**
 * The core command set, in menu order. `prefix` = block marker at line start;
 * `insert` = literal text at the trigger with `|` marking the cursor.
 */
export const CORE_COMMANDS: EditorCommand[] = [
	{
		id: 'paragraph',
		title: 'Paragraph',
		hint: 'plain',
		keywords: ['text', 'body'],
		prefix: ''
	},
	{ id: 'heading-1', title: 'Heading 1', hint: '#', keywords: ['h1', 'title'], prefix: '# ' },
	{ id: 'heading-2', title: 'Heading 2', hint: '##', keywords: ['h2', 'subtitle'], prefix: '## ' },
	{ id: 'heading-3', title: 'Heading 3', hint: '###', keywords: ['h3'], prefix: '### ' },
	{ id: 'bullet', title: 'Bullet list', hint: '-', keywords: ['list', 'unordered'], prefix: '- ' },
	{
		id: 'numbered',
		title: 'Numbered list',
		hint: '1.',
		keywords: ['list', 'ordered'],
		prefix: '1. '
	},
	{ id: 'task', title: 'Task', hint: '- [ ]', keywords: ['todo', 'checkbox'], prefix: '- [ ] ' },
	{ id: 'quote', title: 'Quote', hint: '>', keywords: ['blockquote'], prefix: '> ' },
	{
		id: 'code',
		title: 'Code block',
		hint: '```',
		keywords: ['fence', 'pre'],
		insert: '```\n|\n```'
	},
	{ id: 'divider', title: 'Divider', hint: '---', keywords: ['hr', 'rule'], insert: '---\n|' }
];

/**
 * Turn a command + trigger into a pure edit.
 *
 * `prefix` commands rewrite the LINE's marker: the slash/query is removed and
 * the prefix lands after indentation (so `/h1` on `Hello` yields `# Hello`,
 * and on an empty line yields `# ` with the cursor after it). Literal
 * commands replace the slash range in place. `apply` is the host escape hatch.
 */
export function slashCommandChanges(
	state: EditorState,
	command: EditorCommand,
	trigger: SlashTrigger
): SlashEdit | null {
	if (command.apply) return command.apply(state, trigger);

	const line = state.doc.lineAt(trigger.from);

	if (command.prefix !== undefined) {
		const prefix = command.prefix;
		const indent = /^[ \t]*/.exec(line.text)?.[0] ?? '';
		const indentEnd = line.from + indent.length;
		if (trigger.from === indentEnd) {
			// prefix replaces the slash at the line's block start — one change
			const changes = [{ from: trigger.from, to: trigger.to, insert: prefix }];
			const remaining = state.doc.sliceString(trigger.to, line.to);
			return {
				changes,
				selection: { anchor: line.from + indent.length + prefix.length + remaining.length }
			};
		}
		// mid-line: prepend at the block start, remove the slash/query where typed
		const changes = [
			{ from: indentEnd, insert: prefix },
			{ from: trigger.from, to: trigger.to, insert: '' }
		];
		const lineLength = line.length + prefix.length - (trigger.to - trigger.from);
		return { changes, selection: { anchor: line.from + lineLength } };
	}

	const raw = command.insert ?? '';
	const marker = raw.indexOf('|');
	const before = marker >= 0 ? raw.slice(0, marker) : raw;
	const after = marker >= 0 ? raw.slice(marker + 1) : '';
	const text = before + after;
	const changes = [{ from: trigger.from, to: trigger.to, insert: text }];
	return { changes, selection: { anchor: trigger.from + before.length } };
}
