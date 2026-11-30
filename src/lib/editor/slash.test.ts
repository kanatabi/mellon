import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { CORE_COMMANDS, filterCommands, findSlashTrigger, slashCommandChanges } from './slash.ts';

function stateFor(doc: string, cursor = doc.length, head?: number): EditorState {
	const state = EditorState.create({
		doc,
		selection: head === undefined ? { anchor: cursor } : { anchor: cursor, head },
		extensions: [markdown({ base: markdownLanguage })]
	});
	expect(ensureSyntaxTree(state, doc.length, 5000)).toBeTruthy();
	return state;
}

/** Apply a core command at the detected slash context. */
function apply(doc: string, cursor: number, id: string) {
	const state = stateFor(doc, cursor);
	const trigger = findSlashTrigger(state);
	expect(trigger, `no slash trigger in ${JSON.stringify(doc)}`).toBeTruthy();
	const command = CORE_COMMANDS.find((entry) => entry.id === id);
	expect(command, `missing command ${id}`).toBeTruthy();
	const edit = slashCommandChanges(state, command!, trigger!);
	expect(edit).toBeTruthy();
	const next = state.update({ changes: edit!.changes, selection: edit!.selection }).state;
	return { doc: next.doc.toString(), cursor: next.selection.main.head };
}

describe('findSlashTrigger — where the menu may open', () => {
	it('opens on a slash at the block start', () => {
		expect(findSlashTrigger(stateFor('/'))).toMatchObject({
			from: 0,
			to: 1,
			query: '',
			atBlockStart: true,
			indent: ''
		});
	});

	it('opens after whitespace, carrying the query', () => {
		expect(findSlashTrigger(stateFor('hello /h'))).toMatchObject({
			from: 6,
			to: 8,
			query: 'h',
			atBlockStart: false
		});
	});

	it('opens after leading indentation (nested list lines included)', () => {
		expect(findSlashTrigger(stateFor('  /'))).toMatchObject({
			from: 2,
			to: 3,
			query: '',
			atBlockStart: true,
			indent: '  '
		});
	});

	it('does NOT open inside a word or URL', () => {
		expect(findSlashTrigger(stateFor('foo/bar'))).toBeNull();
		expect(findSlashTrigger(stateFor('see https://example.com/'))).toBeNull();
	});

	it('does NOT open inside a fenced or inline code region', () => {
		expect(findSlashTrigger(stateFor('```\n/\n```', 5))).toBeNull();
		expect(findSlashTrigger(stateFor('a `code/` b', 8))).toBeNull();
	});

	it('does NOT open for a non-empty selection', () => {
		expect(findSlashTrigger(stateFor('/', 0, 1))).toBeNull();
	});
});

describe('filterCommands — the menu query', () => {
	it('an empty query keeps the full ordered set', () => {
		expect(filterCommands(CORE_COMMANDS, '')).toEqual(CORE_COMMANDS);
	});

	it('matches title, id and keywords, case-insensitively', () => {
		expect(filterCommands(CORE_COMMANDS, 'H1').map((command) => command.id)).toEqual(['heading-1']);
		expect(filterCommands(CORE_COMMANDS, 'todo').map((command) => command.id)).toEqual(['task']);
		expect(filterCommands(CORE_COMMANDS, 'blockquote').map((command) => command.id)).toEqual([
			'quote'
		]);
		expect(filterCommands(CORE_COMMANDS, 'zzz')).toEqual([]);
	});

	it('host commands are appended and searchable', () => {
		const host = { id: 'callout', title: 'Callout', keywords: ['admonition'] };
		const commands = [...CORE_COMMANDS, host];
		expect(filterCommands(commands, 'callout')).toEqual([host]);
		expect(filterCommands(commands, 'admonition')).toEqual([host]);
	});
});

describe('slashCommandChanges — the insertion contract', () => {
	it('paragraph removes the slash and query', () => {
		expect(apply('/', 1, 'paragraph')).toEqual({ doc: '', cursor: 0 });
	});

	it('headings write their prefix at the block start', () => {
		expect(apply('/', 1, 'heading-1')).toEqual({ doc: '# ', cursor: 2 });
		expect(apply('/h2', 3, 'heading-2')).toEqual({ doc: '## ', cursor: 3 });
	});

	it('lists, tasks and quotes write their block prefixes', () => {
		expect(apply('/', 1, 'bullet')).toEqual({ doc: '- ', cursor: 2 });
		expect(apply('/numbered', 9, 'numbered')).toEqual({ doc: '1. ', cursor: 3 });
		expect(apply('/task', 5, 'task')).toEqual({ doc: '- [ ] ', cursor: 6 });
		expect(apply('/quote', 6, 'quote')).toEqual({ doc: '> ', cursor: 2 });
	});

	it('code and divider insert literal blocks with a cursor marker', () => {
		expect(apply('/code', 5, 'code')).toEqual({ doc: '```\n\n```', cursor: 4 });
		expect(apply('/divider', 8, 'divider')).toEqual({ doc: '---\n', cursor: 4 });
	});

	it('preserves indentation and a line that already has content', () => {
		expect(apply('  /', 3, 'heading-1')).toEqual({ doc: '  # ', cursor: 4 });
		expect(apply('Hello /h1', 9, 'heading-1')).toEqual({ doc: '# Hello ', cursor: 8 });
	});

	it('a host command can compute its own edit (apply escape hatch)', () => {
		const state = stateFor('/x', 2);
		const trigger = findSlashTrigger(state)!;
		const edit = slashCommandChanges(
			state,
			{
				id: 'host',
				title: 'Host',
				apply: (_state, ctx) => ({
					changes: { from: ctx.from, to: ctx.to, insert: 'HOST' },
					selection: { anchor: ctx.from + 4 }
				})
			},
			trigger
		)!;
		const next = state.update({ changes: edit.changes, selection: edit.selection }).state;
		expect(next.doc.toString()).toBe('HOST');
	});
});
