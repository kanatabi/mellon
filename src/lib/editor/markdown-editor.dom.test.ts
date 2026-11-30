// MarkdownEditor's mounted contract: source mode stays plain (no live
// decorations, no slash menu), live mode decorates, and the slash overlay
// opens/filters/inserts/cancels through the real CodeMirror instance.
//
// happy-dom has no layout: the tests never assert pixel positions — only the
// document text, the decoration classes and the overlay's presence.
import { EditorView } from '@codemirror/view';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import MarkdownEditor from './MarkdownEditor.svelte';
import type { EditorReadyApi } from './types.ts';

interface MountProps {
	value?: string;
	mode?: 'source' | 'live';
}

async function mount(props: MountProps) {
	let api: EditorReadyApi | undefined;
	const onchange = vi.fn();
	const result = render(MarkdownEditor, {
		props: {
			mode: props.mode ?? 'source',
			value: props.value ?? '',
			onchange,
			onReady: (ready) => (api = ready)
		}
	});
	await waitFor(() => expect(result.container.querySelector('.cm-content')).toBeTruthy());
	await waitFor(() => expect(api).toBeTruthy());
	return { ...result, api: api as EditorReadyApi, onchange };
}

const listbox = (container: HTMLElement) => container.querySelector('[role="listbox"]');

describe('MarkdownEditor — source mode', () => {
	it('renders the raw source with NO live decorations', async () => {
		const { container } = await mount({ mode: 'source', value: '# Title\n\n**bold**' });
		expect(container.querySelector('.cm-live-h1')).toBeNull();
		expect(container.querySelector('.cm-live-strong')).toBeNull();
		expect(container.querySelector('.cm-live-quote')).toBeNull();
		expect(container.querySelector('.cm-content')?.textContent).toContain('# Title');
	});

	it('does not arm the slash menu', async () => {
		const { container, api, onchange } = await mount({ mode: 'source', value: '' });
		api.type('/');
		await tick();
		expect(listbox(container)).toBeNull();
		expect(onchange).toHaveBeenLastCalledWith('/');
	});
});

describe('MarkdownEditor — live mode', () => {
	it('applies the inline-preview decoration layer', async () => {
		const { container } = await mount({ mode: 'live', value: '# Title\n\nbody' });
		await waitFor(() => expect(container.querySelector('.cm-live-h1')).toBeTruthy());
	});

	it('makes hidden inline marks atomic so the caret steps over them', async () => {
		const { container } = await mount({ mode: 'live', value: '# Title\n\na **bold** word' });
		await waitFor(() => expect(container.querySelector('.cm-live-strong')).toBeTruthy());
		const view = EditorView.findFromDOM(
			container.querySelector('.cm-editor') as HTMLElement
		) as EditorView;
		const ranges: Array<[number, number]> = [];
		for (const provider of view.state.facet(EditorView.atomicRanges)) {
			provider(view).between(0, view.state.doc.length, (from, to) => {
				ranges.push([from, to]);
			});
		}
		expect(ranges.length).toBeGreaterThan(0);
		// The selection is outside every construct, so it can never sit inside
		// an atomic (hidden) range.
		const head = view.state.selection.main.head;
		expect(ranges.some(([from, to]) => from <= head && to >= head)).toBe(false);
	});

	it('opens the slash menu on / at a block start', async () => {
		const { container, api } = await mount({ mode: 'live', value: '' });
		api.type('/');
		await waitFor(() => expect(listbox(container)).toBeTruthy());
		expect(container.querySelectorAll('[role="option"]').length).toBeGreaterThanOrEqual(10);
	});

	it('filters as the query is typed and inserts on Enter', async () => {
		const { container, api, onchange } = await mount({ mode: 'live', value: '' });
		api.type('/');
		await waitFor(() => expect(listbox(container)).toBeTruthy());
		api.type('h1');
		await waitFor(() => {
			const options = [...container.querySelectorAll('[role="option"]')];
			expect(options).toHaveLength(1);
			expect(options[0].textContent).toContain('Heading 1');
		});
		const content = container.querySelector('.cm-content') as HTMLElement;
		await fireEvent.keyDown(content, { key: 'Enter' });
		await waitFor(() => expect(onchange).toHaveBeenLastCalledWith('# '));
		await waitFor(() => expect(listbox(container)).toBeNull());
	});

	it('clicking a row inserts the command markdown', async () => {
		const { container, api, onchange } = await mount({ mode: 'live', value: '' });
		api.type('/');
		await waitFor(() => expect(listbox(container)).toBeTruthy());
		const bullet = [...container.querySelectorAll('[role="option"]')].find((row) =>
			row.textContent?.includes('Bullet list')
		) as HTMLElement;
		await fireEvent.click(bullet);
		await waitFor(() => expect(onchange).toHaveBeenLastCalledWith('- '));
	});

	it('Escape cancels the menu without touching the slash', async () => {
		const { container, api, onchange } = await mount({ mode: 'live', value: '' });
		api.type('/');
		await waitFor(() => expect(listbox(container)).toBeTruthy());
		await fireEvent.keyDown(container.querySelector('.cm-content') as HTMLElement, {
			key: 'Escape'
		});
		await waitFor(() => expect(listbox(container)).toBeNull());
		expect(onchange).toHaveBeenLastCalledWith('/');
	});

	it('Backspace on an empty query cancels and removes the slash', async () => {
		const { container, api, onchange } = await mount({ mode: 'live', value: '' });
		api.type('/');
		await waitFor(() => expect(listbox(container)).toBeTruthy());
		await fireEvent.keyDown(container.querySelector('.cm-content') as HTMLElement, {
			key: 'Backspace'
		});
		await waitFor(() => expect(listbox(container)).toBeNull());
		await waitFor(() => expect(onchange).toHaveBeenLastCalledWith(''));
	});
});
