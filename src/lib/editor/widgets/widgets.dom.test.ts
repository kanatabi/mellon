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
	await new Promise((resolve) => setTimeout(resolve, 10));
}

describe('widgets mount', () => {
	it('renders a table outside and reveals source inside', async () => {
		const doc = '| A | B |\n| --- | ---: |\n| 1 | 2 |\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		expect(view.dom.querySelector('.cm-table-widget')).toBeTruthy();
		expect(view.dom.querySelector('.cm-table-widget th')?.textContent).toBe('A');
		const heads = view.dom.querySelectorAll<HTMLTableCellElement>('.cm-table-widget th');
		expect(heads[1].style.textAlign).toBe('right');
		expect(view.dom.querySelectorAll('.cm-table-widget tbody td')).toHaveLength(2);
		const table = view.dom.querySelector('.cm-table-widget-table') as HTMLElement;
		table.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await settle();
		expect(view.state.selection.main.head).toBe(0);
		expect(view.dom.querySelector('.cm-table-widget')).toBeFalsy();
		view.dispatch({ selection: { anchor: doc.length } });
		await settle();
		expect(view.dom.querySelector('.cm-table-widget')).toBeTruthy();
		view.destroy();
	});

	it('leaves the loading state when the image fires load', async () => {
		const doc = '![cat](cat.png)\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		const wrapper = view.dom.querySelector('.cm-image-widget') as HTMLElement;
		const img = view.dom.querySelector('.cm-image-widget-img') as HTMLImageElement;
		expect(wrapper.dataset.state).toBe('loading');
		// The image is rendered, not display:none, while loading (the stuck
		// "Loading image…" bug: a hidden lazy image never fires load).
		expect(img.hidden).toBe(false);
		// eager is the actual fix — the pre-fix widget set `lazy`.
		expect(img.loading).toBe('eager');
		img.dispatchEvent(new Event('load'));
		await settle();
		expect(wrapper.dataset.state).toBe('loaded');
		view.destroy();
	});

	it('renders an image with alt and title', async () => {
		const doc = '![alt text](img.png "caption")\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		const img = view.dom.querySelector('.cm-image-widget-img') as HTMLImageElement;
		expect(img).toBeTruthy();
		expect(img.alt).toBe('alt text');
		expect(img.title).toBe('caption');
		view.destroy();
	});

	it('toggles a task checkbox through a transaction', async () => {
		const doc = '- [ ] task\n\nafter';
		const view = mount(doc, doc.length);
		await settle();
		const box = view.dom.querySelector('.cm-task-widget') as HTMLElement;
		expect(box).toBeTruthy();
		box.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await settle();
		expect(view.state.doc.toString()).toBe('- [x] task\n\nafter');
		view.dispatch({ selection: { anchor: 2 } });
		await settle();
		expect(view.dom.querySelector('.cm-task-widget')).toBeFalsy();
		view.destroy();
	});
});
