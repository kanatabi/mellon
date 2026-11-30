import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { taskMarkerAtLine, taskToggleSpec } from './task-widget.ts';

describe('taskMarkerAtLine — detection', () => {
	it('finds unchecked and checked markers on bullet lines', () => {
		expect(taskMarkerAtLine('- [ ] todo')).toEqual({ from: 2, to: 5, checked: false });
		expect(taskMarkerAtLine('- [x] done')).toEqual({ from: 2, to: 5, checked: true });
		expect(taskMarkerAtLine('* [X] done')).toEqual({ from: 2, to: 5, checked: true });
	});

	it('finds ordered, nested and blockquote markers', () => {
		expect(taskMarkerAtLine('1. [ ] first')).toEqual({ from: 3, to: 6, checked: false });
		expect(taskMarkerAtLine('  - [x] nested')).toEqual({ from: 4, to: 7, checked: true });
		expect(taskMarkerAtLine('> - [x] quoted')).toEqual({ from: 4, to: 7, checked: true });
	});

	it('accepts a marker with no task text', () => {
		expect(taskMarkerAtLine('- [ ]')).toEqual({ from: 2, to: 5, checked: false });
	});

	it('rejects malformed markers and markers inside prose', () => {
		expect(taskMarkerAtLine('- [] nope')).toBeNull();
		expect(taskMarkerAtLine('-[ ] no space after bullet')).toBeNull();
		expect(taskMarkerAtLine('1.[ ] no space after number')).toBeNull();
		expect(taskMarkerAtLine('some prose [ ] here')).toBeNull();
		expect(taskMarkerAtLine('plain text')).toBeNull();
	});
});

describe('taskToggleSpec — the transaction', () => {
	it('turns an unchecked marker into checked', () => {
		const state = EditorState.create({ doc: '- [ ] write tests' });
		const marker = taskMarkerAtLine(state.doc.line(1).text);
		expect(marker).not.toBeNull();
		const next = state.update(taskToggleSpec(state, marker!.from)!).state;
		expect(next.doc.toString()).toBe('- [x] write tests');
	});

	it('turns a checked marker (either case) back to unchecked', () => {
		for (const source of ['- [x] done', '- [X] done']) {
			const state = EditorState.create({ doc: source });
			const marker = taskMarkerAtLine(state.doc.line(1).text)!;
			const next = state.update(taskToggleSpec(state, marker.from)!).state;
			expect(next.doc.toString()).toBe('- [ ] done');
		}
	});

	it('changes exactly one character and preserves the rest of the document', () => {
		const state = EditorState.create({ doc: 'intro\n\n- [ ] task\n\noutro' });
		const line = state.doc.line(3);
		const marker = taskMarkerAtLine(line.text)!;
		// taskMarkerAtLine is line-relative; the transaction takes doc offsets.
		const spec = taskToggleSpec(state, line.from + marker.from)!;
		const next = state.update(spec).state;
		expect(next.doc.toString()).toBe('intro\n\n- [x] task\n\noutro');
		expect(next.doc.length).toBe(state.doc.length);
	});

	it('preserves the selection', () => {
		const state = EditorState.create({
			doc: '- [ ] task',
			selection: { anchor: 7 }
		});
		const next = state.update(taskToggleSpec(state, 2)!).state;
		expect(next.selection.main.head).toBe(7);
	});

	it('returns null when the range is not a task marker', () => {
		const state = EditorState.create({ doc: 'plain text' });
		expect(taskToggleSpec(state, 0)).toBeNull();
		expect(taskToggleSpec(state, 6)).toBeNull();
	});

	it('marks the transaction as an input event', () => {
		const state = EditorState.create({ doc: '- [ ] task' });
		expect(taskToggleSpec(state, 2)!.userEvent).toBe('input.toggle');
	});
});
