// markdown-templates.ts — the formatting toolbar's pure brain (the compose
// round, DESIGN-PORTAL §5.4). Every button is a TEMPLATE: bold lands as
// `**bold text**` with the placeholder selected, the prefixes go to the
// touched lines' block start, the link answer is `[text](url)`.
import { describe, expect, it } from 'vitest';
import {
	boldEdit,
	heading2Edit,
	italicEdit,
	linkEdit,
	listEdit,
	quoteEdit,
	type DocSelection
} from './markdown-templates.ts';

const doc = (text: string, from: number, to = from): DocSelection => ({ text, from, to });

describe('wrapMark — bold and italic templates', () => {
	it('inserts **bold text** with the placeholder SELECTED at an empty caret', () => {
		const edit = boldEdit(doc('a paragraph', 2));
		expect(edit.insert).toBe('**bold text**');
		expect(edit.from).toBe(2);
		expect(edit.to).toBe(2);
		// `bold text` covered — the next keystroke replaces it
		expect(edit.selection).toEqual({ anchor: 4, head: 13 });
	});

	it('wraps an existing selection in ** and keeps it covered', () => {
		const edit = boldEdit(doc('say hello now', 4, 9));
		expect(edit.insert).toBe('**hello**');
		expect(edit.from).toBe(4);
		expect(edit.to).toBe(9);
		expect(edit.selection).toEqual({ anchor: 6, head: 11 });
	});

	it('italic uses the single mark and its own placeholder', () => {
		const empty = italicEdit(doc('words', 0));
		expect(empty.insert).toBe('*italic text*');
		expect(empty.selection).toEqual({ anchor: 1, head: 12 });
		const wrapped = italicEdit(doc('very words', 5, 10));
		expect(wrapped.insert).toBe('*words*');
		expect(wrapped.selection).toEqual({ anchor: 6, head: 11 });
	});
});

describe('prefixLines — the block templates', () => {
	it('H2 prefixes the cursor line at its block start', () => {
		const edit = heading2Edit(doc('The ledger\nsecond', 6));
		expect(edit).toEqual({
			from: 0,
			to: 10,
			insert: '## The ledger',
			selection: { anchor: 13 }
		});
	});

	it('lands AFTER leading indentation (the slash menu grammar)', () => {
		const edit = heading2Edit(doc('\tindented line', 4));
		expect(edit.insert).toBe('\t## indented line');
		expect(edit.selection).toEqual({ anchor: 17 });
	});

	it('an empty line gets just the marker, caret after it', () => {
		const edit = listEdit(doc('one\n\nthree', 4));
		expect(edit.insert).toBe('- ');
		expect(edit.from).toBe(4);
		expect(edit.to).toBe(4);
		expect(edit.selection).toEqual({ anchor: 6 });
	});

	it('a multi-line selection prefixes EVERY touched line', () => {
		const edit = quoteEdit(doc('one\ntwo\nthree\nfour', 2, 11));
		expect(edit.insert).toBe('> one\n> two\n> three');
		expect(edit.from).toBe(0);
		expect(edit.to).toBe(13);
		expect(edit.selection).toEqual({ anchor: 19 });
	});

	it('a cursor at the very end still prefixes its own line', () => {
		const edit = listEdit(doc('last line', 9));
		expect(edit.insert).toBe('- last line');
		expect(edit.from).toBe(0);
		expect(edit.to).toBe(9);
	});

	it('templates never toggle: a second press prefixes again', () => {
		const once = heading2Edit(doc('plain', 0));
		const applied = once.insert;
		const twice = heading2Edit(doc(applied, applied.length));
		expect(twice.insert).toBe('## ## plain');
	});
});

describe('linkEdit — the link sheet answer', () => {
	it('replaces the selection with [text](url), caret after the paren', () => {
		const edit = linkEdit(doc('see the docs here', 8, 12), 'the docs', 'https://gofar.id');
		expect(edit.insert).toBe('[the docs](https://gofar.id)');
		expect(edit.from).toBe(8);
		expect(edit.to).toBe(12);
		expect(edit.selection).toEqual({ anchor: 8 + 28 });
	});

	it('an empty selection inserts in place at the caret', () => {
		const edit = linkEdit(doc('click ', 6), 'here', 'https://x.dev');
		expect(edit.from).toBe(6);
		expect(edit.to).toBe(6);
		expect(edit.insert).toBe('[here](https://x.dev)');
	});
});
