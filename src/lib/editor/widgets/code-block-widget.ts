/**
 * code-block-widget.ts — live fenced-code and Mermaid rendering.
 *
 * A fenced block whose selection is outside is replaced by a rendered block:
 *   - ordinary fences: a styled <pre> with a language chip and copy action
 *   - mermaid fences: the rendered diagram with a top-right edit button
 *
 * Clicking a rendered block parks the caret inside the fence, which removes
 * the widget and reveals the raw markdown (the same reveal contract as table
 * and image widgets). The markdown document is never rewritten.
 */
import type { EditorState, Extension, Range } from '@codemirror/state';
import { RangeSet, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { renderMermaid } from '#lib/mermaid-preview.ts';
import { selectionIntersects } from './widget-utils.ts';

export interface ParsedFence {
	from: number;
	to: number;
	openFrom: number;
	openTo: number;
	lang: string;
	code: string;
	startLine: number;
	endLine: number;
}

const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** Every closed top-level fenced code block in the document, in source order. */
export function parseFences(state: EditorState): ParsedFence[] {
	const out: ParsedFence[] = [];
	const lines = state.doc.toString().split('\n');
	let i = 0;
	while (i < lines.length) {
		const open = OPEN.exec(lines[i]);
		if (!open) {
			i++;
			continue;
		}
		const marker = open[1];
		const lang = open[2].trim().split(/\s+/)[0] ?? '';
		let close = -1;
		for (let j = i + 1; j < lines.length; j++) {
			const candidate = lines[j].trim();
			if (
				candidate.startsWith(marker[0].repeat(marker.length)) &&
				candidate.replace(/[`~]/g, '') === ''
			) {
				close = j;
				break;
			}
		}
		if (close < 0) {
			i++;
			continue;
		}
		const lineFrom = (n: number) => state.doc.line(n + 1).from;
		const lineTo = (n: number) => state.doc.line(n + 1).to;
		out.push({
			from: lineFrom(i),
			to: lineTo(close),
			openFrom: lineFrom(i),
			openTo: lineTo(i),
			lang,
			code: lines.slice(i + 1, close).join('\n'),
			startLine: i,
			endLine: close
		});
		i = close + 1;
	}
	return out;
}

function focusFence(wrapper: HTMLElement, fence: ParsedFence): void {
	const editor = wrapper.closest('.cm-editor');
	if (!(editor instanceof HTMLElement)) return;
	const view = EditorView.findFromDOM(editor);
	if (!view) return;
	const anchor = Math.min(fence.to, fence.openTo + 1);
	view.dispatch({ selection: { anchor }, scrollIntoView: true });
	view.focus();
}

class CodeBlockWidget extends WidgetType {
	constructor(
		readonly fence: ParsedFence,
		readonly mermaid: boolean
	) {
		super();
	}

	eq(other: CodeBlockWidget): boolean {
		return (
			other.mermaid === this.mermaid &&
			other.fence.from === this.fence.from &&
			other.fence.to === this.fence.to &&
			other.fence.code === this.fence.code &&
			other.fence.lang === this.fence.lang
		);
	}

	toDOM(): HTMLElement {
		const wrapper = document.createElement('div');
		wrapper.className = this.mermaid ? 'cm-mermaid-widget' : 'cm-code-block-widget';
		wrapper.dataset.lang = this.fence.lang;

		const toolbar = document.createElement('div');
		toolbar.className = 'cm-code-block-toolbar';
		const label = document.createElement('span');
		label.className = 'cm-code-block-lang';
		label.textContent = this.fence.lang || 'code';
		toolbar.append(label);

		if (this.mermaid) {
			const edit = document.createElement('button');
			edit.type = 'button';
			edit.className = 'cm-code-block-action';
			edit.textContent = 'Edit';
			edit.setAttribute('aria-label', 'Edit Mermaid source');
			edit.addEventListener('click', (event) => {
				event.preventDefault();
				event.stopPropagation();
				focusFence(wrapper, this.fence);
			});
			toolbar.append(edit);
		} else {
			const copy = document.createElement('button');
			copy.type = 'button';
			copy.className = 'cm-code-block-action';
			copy.textContent = 'Copy';
			copy.setAttribute('aria-label', 'Copy code');
			copy.addEventListener('click', (event) => {
				event.preventDefault();
				event.stopPropagation();
				void navigator.clipboard?.writeText(this.fence.code).then(() => {
					copy.textContent = 'Copied';
					setTimeout(() => (copy.textContent = 'Copy'), 1200);
				});
			});
			toolbar.append(copy);
		}
		wrapper.append(toolbar);

		if (this.mermaid) {
			const diagram = document.createElement('div');
			diagram.className = 'cm-mermaid-diagram';
			const source = document.createElement('pre');
			// Do not hide the source up front: renderMermaid hides it only after a
			// successful render, and leaves it visible when the chunk/parse fails.
			source.className = 'mermaid-src';
			source.textContent = this.fence.code;
			diagram.append(source);
			wrapper.append(diagram);
			void renderMermaid(diagram);
		} else {
			const pre = document.createElement('pre');
			pre.className = 'cm-code-block-pre';
			const code = document.createElement('code');
			code.textContent = this.fence.code;
			pre.append(code);
			wrapper.append(pre);
		}

		wrapper.addEventListener('click', (event) => {
			if ((event.target as HTMLElement).closest('.cm-code-block-action')) return;
			focusFence(wrapper, this.fence);
		});
		return wrapper;
	}
}

const theme = EditorView.baseTheme({
	'.cm-code-block-widget, .cm-mermaid-widget': {
		position: 'relative',
		margin: '0.4em 0',
		border: '1px solid var(--border, #d4d4d8)',
		borderRadius: '8px',
		background: 'color-mix(in oklab, var(--muted, #f4f4f5) 55%, transparent)',
		overflow: 'hidden',
		cursor: 'text'
	},
	'.cm-code-block-toolbar': {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: '0.5rem',
		borderBottom: '1px solid var(--border, #d4d4d8)',
		padding: '0.25rem 0.5rem 0.25rem 0.7rem',
		fontSize: '0.65rem',
		letterSpacing: '0.06em',
		textTransform: 'uppercase',
		color: 'var(--muted-foreground, #71717a)'
	},
	'.cm-code-block-lang': { fontFamily: 'var(--font-mono, monospace)' },
	'.cm-code-block-action': {
		border: '1px solid var(--border, #d4d4d8)',
		borderRadius: '5px',
		background: 'var(--card, #fff)',
		padding: '0.15rem 0.45rem',
		fontSize: '0.65rem',
		color: 'var(--foreground, #18181b)',
		cursor: 'pointer'
	},
	'.cm-code-block-action:hover': { borderColor: 'var(--brand, #7c3aed)' },
	'.cm-code-block-pre': {
		margin: 0,
		padding: '0.7rem 0.8rem',
		overflowX: 'auto',
		fontFamily: 'var(--font-mono, monospace)',
		fontSize: '0.8rem',
		lineHeight: '1.55',
		whiteSpace: 'pre'
	},
	'.cm-mermaid-diagram': { padding: '0.7rem', overflowX: 'auto' },
	'.cm-mermaid-diagram .mermaid-box, .cm-mermaid-diagram svg': {
		maxWidth: '100%',
		height: 'auto'
	}
});

/** Live fenced-code/Mermaid block widgets. */
export function codeBlockWidget(): Extension {
	return [
		theme,
		StateField.define<DecorationSet>({
			create: (state) => buildDecorationsForState(state),
			update: (value, tr) => {
				if (tr.docChanged || tr.selection) return buildDecorationsForState(tr.state);
				return value;
			},
			provide: (field) => EditorView.decorations.from(field)
		})
	];
}

function buildDecorationsForState(state: EditorState): DecorationSet {
	// StateField has no view; reuse a light wrapper with the state's doc and
	// selection. parseFences only needs the document.
	const ranges: Array<Range<Decoration>> = [];
	for (const fence of parseFences(state)) {
		if (selectionIntersects(state, fence.from, fence.to)) continue;
		const mermaid = fence.lang.toLowerCase() === 'mermaid';
		ranges.push(
			Decoration.replace({
				widget: new CodeBlockWidget(fence, mermaid),
				block: true
			}).range(fence.from, fence.to)
		);
	}
	return RangeSet.of(ranges, true);
}
