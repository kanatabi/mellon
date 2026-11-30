/**
 * code-block-widget.ts — live fenced-code and Mermaid rendering.
 *
 * Ordinary fenced code is LINE-SAFE: the opening/closing fence lines collapse
 * to a header/empty line, but every code line stays in the document. Cursor
 * movement therefore remains one source line at a time.
 *
 * Mermaid gets a rendered diagram above the untouched fence (line-safe too):
 * the Edit button focuses the fence and the raw source is always available.
 * The markdown document is never rewritten.
 */
import type { EditorState, Extension, Range } from '@codemirror/state';
import { RangeSet, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { renderMermaid } from '#lib/mermaid-preview.ts';
import { fenceDecorations, type ParsedFence } from './fence-parse.ts';

function focusFence(wrapper: HTMLElement, fence: ParsedFence): void {
	const editor = wrapper.closest('.cm-editor');
	if (!(editor instanceof HTMLElement)) return;
	const view = EditorView.findFromDOM(editor);
	if (!view) return;
	view.dispatch({
		selection: { anchor: Math.min(fence.to, fence.openTo + 1) },
		scrollIntoView: true
	});
	view.focus();
}

class CodeHeaderWidget extends WidgetType {
	constructor(readonly fence: ParsedFence) {
		super();
	}

	eq(other: CodeHeaderWidget): boolean {
		return other.fence.lang === this.fence.lang && other.fence.code === this.fence.code;
	}

	toDOM(): HTMLElement {
		const header = document.createElement('div');
		header.className = 'cm-code-block-header';
		const lang = document.createElement('span');
		lang.className = 'cm-code-block-lang';
		lang.textContent = this.fence.lang || 'code';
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
		header.append(lang, copy);
		return header;
	}
}

class MermaidPreviewWidget extends WidgetType {
	constructor(readonly fence: ParsedFence) {
		super();
	}

	eq(other: MermaidPreviewWidget): boolean {
		// Offsets are part of identity: CM reuses the DOM on eq and does NOT
		// rebind the Edit listener, so a fence that MOVED must rebuild (the
		// stale closure would focus the pre-edit range and reveal nothing).
		return (
			other.fence.from === this.fence.from &&
			other.fence.openFrom === this.fence.openFrom &&
			other.fence.code === this.fence.code
		);
	}

	toDOM(): HTMLElement {
		const wrapper = document.createElement('div');
		wrapper.className = 'cm-mermaid-preview';
		const toolbar = document.createElement('div');
		toolbar.className = 'cm-code-block-toolbar';
		const label = document.createElement('span');
		label.className = 'cm-code-block-lang';
		label.textContent = 'mermaid';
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
		toolbar.append(label, edit);
		const diagram = document.createElement('div');
		diagram.className = 'cm-mermaid-diagram';
		const source = document.createElement('pre');
		source.className = 'mermaid-src';
		source.textContent = this.fence.code;
		diagram.append(source);
		wrapper.append(toolbar, diagram);
		void renderMermaid(diagram);
		return wrapper;
	}
}

const theme = EditorView.baseTheme({
	'.cm-code-block-header': {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: '0.5rem',
		border: '1px solid var(--border, #d4d4d8)',
		borderBottom: '0',
		borderRadius: '8px 8px 0 0',
		background: 'color-mix(in oklab, var(--muted, #f4f4f5) 55%, transparent)',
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
	'.cm-code-block-line': {
		background: 'color-mix(in oklab, var(--muted, #f4f4f5) 55%, transparent)',
		borderLeft: '1px solid var(--border, #d4d4d8)',
		borderRight: '1px solid var(--border, #d4d4d8)',
		paddingLeft: '0.7rem',
		paddingRight: '0.7rem',
		fontFamily: 'var(--font-mono, monospace)',
		fontSize: '0.8rem'
	},
	'.cm-code-block-line.cm-code-block-first': { paddingTop: '0.35rem' },
	'.cm-code-block-line.cm-code-block-last': {
		paddingBottom: '0.35rem',
		borderBottom: '1px solid var(--border, #d4d4d8)',
		borderRadius: '0 0 8px 8px'
	},
	'.cm-mermaid-preview': {
		margin: '0.4em 0',
		border: '1px solid var(--border, #d4d4d8)',
		borderRadius: '8px',
		background: 'color-mix(in oklab, var(--muted, #f4f4f5) 55%, transparent)',
		overflow: 'hidden'
	},
	'.cm-mermaid-diagram': { padding: '0.7rem', overflowX: 'auto' },
	'.cm-mermaid-diagram .mermaid-box, .cm-mermaid-diagram svg': {
		maxWidth: '100%',
		height: 'auto'
	}
});

function buildDecorations(state: EditorState): DecorationSet {
	const ranges: Array<Range<Decoration>> = [];
	for (const decoration of fenceDecorations(state)) {
		switch (decoration.kind) {
			case 'diagram':
				ranges.push(
					Decoration.widget({
						widget: new MermaidPreviewWidget(decoration.fence),
						block: true,
						side: -1
					}).range(decoration.fence.from)
				);
				break;
			case 'header':
				ranges.push(
					Decoration.replace({ widget: new CodeHeaderWidget(decoration.fence) }).range(
						decoration.from,
						decoration.to
					)
				);
				break;
			case 'hide':
				ranges.push(Decoration.replace({}).range(decoration.from, decoration.to));
				break;
			case 'line':
				ranges.push(Decoration.line({ class: decoration.cls }).range(decoration.from));
				break;
		}
	}
	return RangeSet.of(ranges, true);
}

/** Live fenced-code/Mermaid widgets. */
export function codeBlockWidget(): Extension {
	return [
		theme,
		StateField.define<DecorationSet>({
			create: (state) => buildDecorations(state),
			update: (value, tr) => {
				if (tr.docChanged || tr.selection) return buildDecorations(tr.state);
				return value;
			},
			provide: (field) => EditorView.decorations.from(field)
		})
	];
}
