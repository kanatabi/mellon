import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { editorWidgetsExtensions } from './index.ts';

function mount(doc: string, anchor: number): EditorView {
	const parent = document.createElement('div');
	document.body.appendChild(parent);
	return new EditorView({
		state: EditorState.create({
			doc,
			selection: { anchor },
			extensions: [markdown(), editorWidgetsExtensions()]
		}),
		parent
	});
}

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('live code blocks', () => {
	it('renders a header chip and keeps every code line visible', async () => {
		const doc = 'before\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		expect(view.dom.querySelector('.cm-code-block-header')).toBeTruthy();
		expect(view.dom.querySelector('.cm-code-block-lang')?.textContent).toBe('js');
		// The code itself is still document text (line-safe navigation), only the
		// fence lines are decoration.
		const text = view.dom.querySelector('.cm-content')?.textContent ?? '';
		expect(text).toContain('const a = 1;');
		expect(text).toContain('const b = 2;');
		expect(text).not.toContain('```js');
		view.destroy();
	});

	it('reveals the raw fence when the caret enters and re-renders when it leaves', async () => {
		const doc = '```js\nconst a = 1;\n```\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		expect(view.dom.querySelector('.cm-code-block-header')).toBeTruthy();
		// park the caret inside the code line
		view.dispatch({ selection: { anchor: 9 } });
		await settle();
		expect(view.dom.querySelector('.cm-code-block-header')).toBeFalsy();
		expect(view.dom.querySelector('.cm-content')?.textContent).toContain('```js');
		view.dispatch({ selection: { anchor: doc.length } });
		await settle();
		expect(view.dom.querySelector('.cm-code-block-header')).toBeTruthy();
		view.destroy();
	});

	it('renders mermaid above the untouched fence and never leaves an empty box', async () => {
		const doc = 'intro\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		const preview = view.dom.querySelector('.cm-mermaid-preview') as HTMLElement;
		expect(preview).toBeTruthy();
		// Either the diagram rendered or the source/error stayed visible — the
		// box must never be empty while the mermaid chunk loads (or fails).
		const hasDiagram = Boolean(preview.querySelector('svg'));
		const hasSource = (preview.textContent ?? '').includes('flowchart LR');
		expect(hasDiagram || hasSource).toBe(true);
		// The fence source is still in the document, so caret navigation is safe.
		expect(view.state.doc.toString()).toContain('```mermaid');
		view.destroy();
	});
});
