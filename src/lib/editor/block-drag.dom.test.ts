import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlockDragExtension, moveBlockAtCursor } from './block-drag.ts';

let view: EditorView | undefined;
let parent: HTMLDivElement | undefined;

function mount(doc: string, anchor = 0): EditorView {
	parent = document.createElement('div');
	document.body.appendChild(parent);
	view = new EditorView({
		parent,
		state: EditorState.create({
			doc,
			selection: { anchor },
			extensions: [createBlockDragExtension()]
		})
	});
	return view;
}

afterEach(() => {
	view?.destroy();
	view = undefined;
	parent?.remove();
	parent = undefined;
	document.body.innerHTML = '';
});

describe('block-drag extension mounts', () => {
	it('adds the left grip gutter without touching the document', async () => {
		const editor = mount('# Title\n\nA paragraph.\n\n- one\n- two\n');
		await vi.waitFor(() => {
			expect(editor.dom.querySelector('.cm-block-grip-gutter')).toBeTruthy();
		});
		expect(editor.state.doc.toString()).toBe('# Title\n\nA paragraph.\n\n- one\n- two\n');
	});

	it('renders a grip for visible top-level blocks', async () => {
		const editor = mount('# Title\n\nA paragraph.\n');
		await vi.waitFor(() => {
			expect(editor.dom.querySelectorAll('.cm-block-grip').length).toBeGreaterThanOrEqual(1);
		});
	});

	it('mouse hover activates only the hovered block grip', async () => {
		const editor = mount('# Title\n\nA paragraph.\n');
		await vi.waitFor(() => {
			expect(editor.dom.querySelector('.cm-block-grip')).toBeTruthy();
		});
		// happy-dom has no layout; feed the hit test a real document position.
		editor.posAtCoords = () => 2;
		editor.dom.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				pointerType: 'mouse',
				clientX: 4,
				clientY: 4
			})
		);
		const active = editor.dom.querySelectorAll('.cm-block-grip.is-active');
		expect(active).toHaveLength(1);
		expect((active[0] as HTMLElement).dataset.blockFrom).toBe('0');
	});

	it('a touch pointer never activates a grip (normal selection is untouched)', async () => {
		const editor = mount('# Title\n\nA paragraph.\n');
		await vi.waitFor(() => {
			expect(editor.dom.querySelector('.cm-block-grip')).toBeTruthy();
		});
		editor.posAtCoords = () => 2;
		editor.dom.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				pointerType: 'touch',
				clientX: 4,
				clientY: 4
			})
		);
		expect(editor.dom.querySelector('.cm-block-grip.is-active')).toBeNull();
	});

	it('pointer-drag on the grip reorders top-level blocks', async () => {
		const editor = mount('# Title\n\nA paragraph.\n');
		await vi.waitFor(() => {
			expect(editor.dom.querySelector('.cm-block-grip')).toBeTruthy();
		});
		const grip = editor.dom.querySelector('.cm-block-grip[data-block-from="0"]') as HTMLElement;
		const pointer = (type: string, y: number) =>
			new PointerEvent(type, {
				bubbles: true,
				pointerType: 'mouse',
				pointerId: 7,
				button: 0,
				clientX: 2,
				clientY: y
			});
		grip.dispatchEvent(pointer('pointerdown', 2));
		editor.dom.dispatchEvent(pointer('pointermove', 60));
		// the drop indicator is a CM line decoration, not a second document
		expect(editor.dom.querySelector('.cm-block-drop-after')).toBeTruthy();
		editor.dom.dispatchEvent(pointer('pointerup', 60));

		expect(editor.state.doc.toString()).toBe('A paragraph.\n\n# Title\n\n');
		expect(editor.dom.querySelector('.cm-block-drop-after')).toBeNull();
	});
});

describe('keyboard block move (the same transaction path as the grip)', () => {
	it('Alt-ArrowUp moves the block containing the caret', () => {
		const editor = mount('one\n\ntwo', 6);
		expect(moveBlockAtCursor(editor, -1)).toBe(true);
		expect(editor.state.doc.toString()).toBe('two\n\none\n\n');
		// the caret rode along: one character into "two"
		expect(editor.state.selection.main.head).toBe(1);
	});

	it('Alt-ArrowDown moves the block down past its neighbor', () => {
		const editor = mount('one\n\ntwo', 1);
		expect(moveBlockAtCursor(editor, 1)).toBe(true);
		expect(editor.state.doc.toString()).toBe('two\n\none\n\n');
	});

	it('a single block cannot move', () => {
		const editor = mount('only block', 3);
		expect(moveBlockAtCursor(editor, 1)).toBe(false);
		expect(editor.state.doc.toString()).toBe('only block');
	});
});
