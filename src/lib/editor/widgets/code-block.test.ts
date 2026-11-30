import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { fenceDecorations, parseFences } from './fence-parse.ts';

/** A bare state: the fence parser reads the document only. */
function stateFor(doc: string): EditorState {
	return EditorState.create({ doc });
}

const fence = (doc: string) => {
	const fences = parseFences(stateFor(doc));
	expect(fences).toHaveLength(1);
	return fences[0];
};

describe('parseFences — the line-safe code-block contract', () => {
	it('parses the info string, content and 0-based line range', () => {
		const parsed = fence('```js\nconst a = 1;\nconst b = 2;\n```');
		expect(parsed.lang).toBe('js');
		expect(parsed.code).toBe('const a = 1;\nconst b = 2;');
		expect(parsed.startLine).toBe(0);
		expect(parsed.endLine).toBe(3);
	});

	it('keeps every code line inside the fence span (line-safe navigation)', () => {
		const doc = '```ts\nalpha\nbeta\ngamma\n```';
		const parsed = fence(doc);
		const state = stateFor(doc);
		// The closing fence is the last line of the span; the code lines are a
		// strict subset, so a one-line caret move never crosses the whole block.
		expect(state.doc.line(parsed.endLine + 1).text).toBe('```');
		expect(parsed.from).toBe(state.doc.line(1).from);
		expect(parsed.to).toBe(state.doc.line(parsed.endLine + 1).to);
		expect(parsed.to - parsed.from).toBeGreaterThan(parsed.code.length);
	});

	it('accepts tilde fences and fences longer than three backticks', () => {
		expect(fence('~~~python\nx = 1\n~~~').lang).toBe('python');
		// A four-backtick fence may CONTAIN a three-backtick run.
		const parsed = fence('````md\n```js\ninner\n```\n````');
		expect(parsed.lang).toBe('md');
		expect(parsed.code).toBe('```js\ninner\n```');
	});

	it('handles an empty fence and a fence at the document start', () => {
		expect(fence('```\n```')).toMatchObject({ lang: '', code: '', startLine: 0, endLine: 1 });
	});

	it('ignores unclosed fences so the source stays raw and editable', () => {
		expect(parseFences(stateFor('```js\nconst a = 1;'))).toEqual([]);
	});

	it('recognises mermaid as a language (the diagram branch keys off it)', () => {
		expect(fence('```mermaid\nflowchart LR\n  A --> B\n```').lang.toLowerCase()).toBe('mermaid');
	});

	it('reports multiple fences independently, in source order', () => {
		const doc = 'text\n\n```js\none\n```\n\n```css\ntwo\n```';
		const fences = parseFences(stateFor(doc));
		expect(fences.map((entry) => entry.lang)).toEqual(['js', 'css']);
		expect(fences[1].startLine).toBeGreaterThan(fences[0].endLine);
	});
});

describe('fenceDecorations — caret navigation stays line-by-line', () => {
	it('never replaces a code line: each code line keeps its own line decoration', () => {
		const doc = 'before\n\n```js\none\ntwo\nthree\n```\n\nafter';
		const specs = fenceDecorations(stateFor(doc));
		const state = stateFor(doc);
		const codeStarts = [4, 5, 6].map((line) => state.doc.line(line).from);
		const lines = specs.filter((spec) => spec.kind === 'line');
		expect(lines.map((spec) => spec.from)).toEqual(codeStarts);

		// The only hidden spans are the opening fence text (replaced by the
		// header) and the closing fence line — never the code in between.
		const hidden = specs.filter((spec) => spec.kind === 'hide' || spec.kind === 'header');
		for (const span of hidden) {
			for (const line of [4, 5, 6]) {
				const target = state.doc.line(line);
				expect(span.from <= target.to && span.to >= target.from).toBe(false);
			}
		}
	});

	it('drops every decoration while the caret is inside the fence', () => {
		const doc = '```js\none\n```';
		const inside = EditorState.create({ doc, selection: { anchor: 8 } });
		expect(fenceDecorations(inside)).toEqual([]);
	});

	it('marks the mermaid fence as a diagram while leaving its source in place', () => {
		const doc = 'intro\n\n```mermaid\nflowchart LR\n  A --> B\n```';
		const specs = fenceDecorations(stateFor(doc));
		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({ kind: 'diagram' });
		// No replace/hide spec: the fence text itself is untouched.
		expect(specs.some((spec) => spec.kind === 'hide' || spec.kind === 'header')).toBe(false);
	});
});

describe('parseFences — memoization', () => {
	it('returns the same array for the same document version', () => {
		const state = stateFor('```js\nx\n```');
		expect(parseFences(state)).toBe(parseFences(state));
	});

	it('re-parses after an edit', () => {
		const before = stateFor('```js\nx\n```');
		expect(parseFences(before)[0].code).toBe('x');
		const text = before.doc.toString().replace('x', 'y');
		const after = EditorState.create({ doc: text });
		expect(parseFences(after)[0].code).toBe('y');
	});
});
