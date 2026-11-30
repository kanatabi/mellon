/**
 * task-widget.ts — GFM task-list checkboxes.
 *
 * The three-character marker `[ ]` / `[x]` is replaced by a checkbox while the
 * caret is elsewhere in the document. Clicking the checkbox dispatches a real
 * transaction that flips the source character; nothing else changes. When the
 * caret enters the task's line the decoration disappears and the raw marker
 * is editable again.
 */
import type { EditorState, Extension, Range, TransactionSpec } from '@codemirror/state';
import { RangeSet } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';
import { isInsideCode, isInsideTable, selectionIntersects } from './widget-utils.ts';

export interface TaskMarker {
	/** Offset of `[` within the line. */
	from: number;
	/** Offset just past `]`. */
	to: number;
	checked: boolean;
}

const TASK_MARKER = /^(?:[ \t]*>)*[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+(\[([ xX])\])(?=[ \t]|$)/;

/** The task marker opening a list line, if any. */
export function taskMarkerAtLine(line: string): TaskMarker | null {
	const match = TASK_MARKER.exec(line);
	if (!match) return null;
	const marker = match[1];
	const from = match[0].length - marker.length;
	return { from, to: from + 3, checked: match[2] !== ' ' };
}

/**
 * The transaction that flips one task marker. `markerFrom` is an ABSOLUTE
 * document offset (the widget adds the line start to `TaskMarker.from`).
 * Returns null when the range is not a task marker (the widget never calls it
 * with one, but the guard keeps the helper safe for hosts and tests).
 */
export function taskToggleSpec(state: EditorState, markerFrom: number): TransactionSpec | null {
	const raw = state.doc.sliceString(markerFrom, markerFrom + 3);
	const match = /^\[([ xX])\]$/.exec(raw);
	if (!match) return null;
	const checked = match[1] !== ' ';
	return {
		changes: {
			from: markerFrom + 1,
			to: markerFrom + 2,
			insert: checked ? ' ' : 'x'
		},
		userEvent: 'input.toggle'
	};
}

class TaskWidget extends WidgetType {
	constructor(private readonly marker: TaskMarker) {
		super();
	}

	eq(other: TaskWidget): boolean {
		return this.marker.from === other.marker.from && this.marker.checked === other.marker.checked;
	}

	toDOM(view: EditorView): HTMLElement {
		const button = document.createElement('span');
		button.className = 'cm-task-widget';
		button.setAttribute('role', 'checkbox');
		button.setAttribute('aria-checked', String(this.marker.checked));
		button.setAttribute(
			'aria-label',
			this.marker.checked ? 'Task complete. Mark incomplete.' : 'Task incomplete. Mark complete.'
		);
		button.tabIndex = 0;
		button.title = this.marker.checked ? 'Mark task incomplete' : 'Mark task complete';
		button.textContent = this.marker.checked ? '✓' : '';

		const toggle = (event: Event) => {
			event.preventDefault();
			event.stopPropagation();
			const spec = taskToggleSpec(view.state, this.marker.from);
			if (!spec) return;
			view.dispatch(spec);
		};
		// Keep the editor's selection where it was; the click is a checkbox,
		// not a cursor placement.
		button.addEventListener('mousedown', (event) => event.preventDefault());
		button.addEventListener('click', toggle);
		button.addEventListener('keydown', (event) => {
			if (event.key === ' ' || event.key === 'Enter') toggle(event);
		});
		return button;
	}
}

const taskTheme = EditorView.baseTheme({
	'.cm-task-widget': {
		display: 'inline-flex',
		alignItems: 'center',
		justifyContent: 'center',
		width: '1.05em',
		height: '1.05em',
		marginRight: '0.35em',
		border: '1px solid var(--border, #d4d4d8)',
		borderRadius: '0.2em',
		backgroundColor: 'var(--background, #fff)',
		color: 'var(--brand, #2563eb)',
		fontSize: '0.9em',
		lineHeight: '1',
		verticalAlign: '-0.1em',
		cursor: 'pointer',
		userSelect: 'none'
	},
	'.cm-task-widget[aria-checked="true"]': {
		backgroundColor: 'var(--brand, #2563eb)',
		borderColor: 'var(--brand, #2563eb)',
		color: 'var(--background, #fff)'
	},
	'.cm-task-widget:focus-visible': {
		outline: '2px solid var(--brand, #2563eb)',
		outlineOffset: '2px'
	}
});

function buildTaskDecorations(view: EditorView): DecorationSet {
	const { state } = view;
	const ranges: Array<Range<Decoration>> = [];
	for (const visible of view.visibleRanges) {
		const firstLine = state.doc.lineAt(visible.from).number;
		const lastLine = state.doc.lineAt(visible.to).number;
		for (let number = firstLine; number <= lastLine; number++) {
			const line = state.doc.line(number);
			const marker = taskMarkerAtLine(line.text);
			if (!marker) continue;
			// Reveal the whole line: the moment the caret is in the task text,
			// the raw `[ ]` returns (the live-preview rule for task lists).
			if (selectionIntersects(state, line.from, line.to)) continue;
			const from = line.from + marker.from;
			if (isInsideCode(state, from) || isInsideTable(state, from)) continue;
			const widget = new TaskWidget({ ...marker, from, to: line.from + marker.to });
			ranges.push(Decoration.replace({ widget }).range(from, line.from + marker.to));
		}
	}
	return RangeSet.of(ranges, true);
}

/** The task-list live-preview extension. */
export function taskWidget(): Extension {
	return [
		taskTheme,
		ViewPlugin.fromClass(
			class {
				decorations: DecorationSet;
				constructor(view: EditorView) {
					this.decorations = buildTaskDecorations(view);
				}
				update(update: ViewUpdate): void {
					if (update.docChanged || update.selectionSet || update.viewportChanged) {
						this.decorations = buildTaskDecorations(update.view);
					}
				}
			},
			{ decorations: (value) => value.decorations }
		)
	];
}
