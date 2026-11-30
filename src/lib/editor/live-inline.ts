/**
 * live-inline.ts — the Obsidian-style Phase 1 live preview: a DECORATION-ONLY
 * CodeMirror 6 extension.
 *
 * Contract:
 *  - the document is never mutated (no changes, no state effects) — the source
 *    stays the artifact, exactly as in `source` mode;
 *  - block constructs get line classes (headings, quotes, list rows, fences,
 *    rules); inline constructs get mark classes (bold, italic, strike, code,
 *    links);
 *  - markdown marks (`#`, `**`, `~~`, backticks, link punctuation/URLs, `>`,
 *    bullet glyphs, task boxes) are hidden ONLY while the cursor/selection is
 *    outside that construct — moving into it reveals the raw syntax again.
 *
 * The parser is @codemirror/lang-markdown's syntax tree; the work is scoped
 * to the VISIBLE ranges, so a keystroke costs the edited range + viewport, not
 * the document. `collectLiveRanges` is exported as the pure, testable core.
 */
import { syntaxTree } from '@codemirror/language';
import { RangeSet, type EditorState, type Range } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';

/** One decoration descriptor — pure data, built/tested without a view. */
export type LiveDecoration =
	| { kind: 'line'; from: number; cls: string }
	| { kind: 'mark'; from: number; to: number; cls: string }
	| { kind: 'hide'; from: number; to: number }
	| { kind: 'replace'; from: number; to: number; text: string; cls: string };

/** True when any selection range touches [from, to] (cursor at a boundary counts). */
export function selectionTouches(state: EditorState, from: number, to: number): boolean {
	return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/** ATX (1–6) and Setext (1–2) heading level, else null. */
export function headingLevel(name: string): number | null {
	const atx = /^ATXHeading([1-6])$/.exec(name);
	if (atx) return Number(atx[1]);
	if (name === 'SetextHeading1') return 1;
	if (name === 'SetextHeading2') return 2;
	return null;
}

/** One line decoration per line of a block (a block ending at a line start
 *  owns the line BEFORE it — never the next line). */
function lineCues(
	state: EditorState,
	from: number,
	to: number,
	cls: string,
	out: LiveDecoration[]
): void {
	const doc = state.doc;
	const first = doc.lineAt(from).number;
	const lastLine = doc.lineAt(to);
	const last = lastLine.from === to && to > from ? lastLine.number - 1 : lastLine.number;
	for (let number = first; number <= last; number++) {
		out.push({ kind: 'line', from: doc.line(number).from, cls });
	}
}

/** Consume the single space that follows a hidden mark (the glyph reads cleaner). */
function withTrailingSpace(state: EditorState, from: number, to: number): number {
	return state.doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
}

const INLINE_CLASSES: Record<string, string> = {
	StrongEmphasis: 'cm-live-strong',
	Emphasis: 'cm-live-em',
	Strikethrough: 'cm-live-strike',
	InlineCode: 'cm-live-code',
	Link: 'cm-live-link',
	Image: 'cm-live-image'
};

/**
 * The pure core: walk the syntax tree over `ranges` and describe every line
 * class, mark class and hidden marker. No view, no widgets, no DOM.
 */
export function collectLiveRanges(
	state: EditorState,
	ranges: readonly { from: number; to: number }[] = [{ from: 0, to: state.doc.length }]
): LiveDecoration[] {
	const out: LiveDecoration[] = [];
	const tree = syntaxTree(state);

	for (const range of ranges) {
		tree.iterate({
			from: range.from,
			to: range.to,
			enter(node) {
				const name = node.name;
				const parentName = node.node.parent?.name;

				const level = headingLevel(name);
				if (level) {
					lineCues(state, node.from, node.to, `cm-live-h${level}`, out);
					return;
				}

				const inlineClass = INLINE_CLASSES[name];
				if (inlineClass) {
					out.push({ kind: 'mark', from: node.from, to: node.to, cls: inlineClass });
				}

				// ── markers: hidden while the selection is outside the construct ──
				if (name === 'HeaderMark' && parentName && headingLevel(parentName)) {
					const heading = node.node.parent!;
					if (!selectionTouches(state, heading.from, heading.to)) {
						out.push({
							kind: 'hide',
							from: node.from,
							to: withTrailingSpace(state, node.from, node.to)
						});
					}
				}

				if (
					name === 'EmphasisMark' &&
					(parentName === 'StrongEmphasis' || parentName === 'Emphasis')
				) {
					const construct = node.node.parent!;
					if (!selectionTouches(state, construct.from, construct.to)) {
						out.push({ kind: 'hide', from: node.from, to: node.to });
					}
				}

				if (name === 'StrikethroughMark' && parentName === 'Strikethrough') {
					const construct = node.node.parent!;
					if (!selectionTouches(state, construct.from, construct.to)) {
						out.push({ kind: 'hide', from: node.from, to: node.to });
					}
				}

				if (name === 'CodeMark' && parentName === 'InlineCode') {
					const construct = node.node.parent!;
					if (!selectionTouches(state, construct.from, construct.to)) {
						out.push({ kind: 'hide', from: node.from, to: node.to });
					}
				}

				if (
					(name === 'LinkMark' || name === 'URL' || name === 'LinkTitle') &&
					(parentName === 'Link' || parentName === 'Image')
				) {
					const construct = node.node.parent!;
					if (!selectionTouches(state, construct.from, construct.to)) {
						out.push({ kind: 'hide', from: node.from, to: node.to });
					}
				}

				if (name === 'ListItem') {
					lineCues(state, node.from, node.to, 'cm-live-list', out);
				}

				if (name === 'ListMark') {
					const item = node.node.parent;
					if (item?.name === 'ListItem') {
						const touched = selectionTouches(state, item.from, item.to);
						if (touched) {
							out.push({ kind: 'mark', from: node.from, to: node.to, cls: 'cm-live-list-mark' });
						} else if (item.getChild('Task')) {
							// the task's checkbox replaces the bullet
							out.push({
								kind: 'hide',
								from: node.from,
								to: withTrailingSpace(state, node.from, node.to)
							});
						} else if (item.parent?.name === 'OrderedList') {
							out.push({ kind: 'mark', from: node.from, to: node.to, cls: 'cm-live-list-mark' });
						} else {
							out.push({
								kind: 'replace',
								from: node.from,
								to: withTrailingSpace(state, node.from, node.to),
								text: '• ',
								cls: 'cm-live-bullet'
							});
						}
					}
				}

				if (name === 'Blockquote') {
					lineCues(state, node.from, node.to, 'cm-live-quote', out);
				}

				if (name === 'QuoteMark') {
					// the parser parents the first `>` on Blockquote but the
					// continuation lines' marks on their Paragraph — walk up
					let quote = node.node.parent;
					while (quote && quote.name !== 'Blockquote') quote = quote.parent;
					if (quote && !selectionTouches(state, quote.from, quote.to)) {
						out.push({
							kind: 'hide',
							from: node.from,
							to: withTrailingSpace(state, node.from, node.to)
						});
					}
				}

				if (name === 'HorizontalRule') {
					lineCues(state, node.from, node.to, 'cm-live-hr', out);
					if (!selectionTouches(state, node.from, node.to)) {
						out.push({ kind: 'hide', from: node.from, to: node.to });
					}
				}

				if (name === 'FencedCode' || name === 'CodeBlock') {
					lineCues(state, node.from, node.to, 'cm-live-codeblock', out);
				}
			}
		});
	}

	return out;
}

/** A tiny static widget for the glyphs that replace markdown punctuation. */
class GlyphWidget extends WidgetType {
	constructor(
		readonly text: string,
		readonly cls: string
	) {
		super();
	}

	eq(other: GlyphWidget): boolean {
		return other.text === this.text && other.cls === this.cls;
	}

	toDOM(): HTMLElement {
		const span = document.createElement('span');
		span.className = this.cls;
		span.textContent = this.text;
		span.setAttribute('aria-hidden', 'true');
		return span;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

function toRange(decoration: LiveDecoration): Range<Decoration> {
	switch (decoration.kind) {
		case 'line':
			return Decoration.line({ class: decoration.cls }).range(decoration.from);
		case 'mark':
			return Decoration.mark({ class: decoration.cls }).range(decoration.from, decoration.to);
		case 'hide':
			return Decoration.replace({}).range(decoration.from, decoration.to);
		case 'replace':
			return Decoration.replace({ widget: new GlyphWidget(decoration.text, decoration.cls) }).range(
				decoration.from,
				decoration.to
			);
	}
}

interface BuiltDecorations {
	decorations: DecorationSet;
	/** The spans the view hides — cursor motion must step OVER them, never
	 *  INTO one (a caret parked inside `**` looks like a missing character).
	 *  They exist only while the selection is outside the construct, so the
	 *  skip can never strand the caret in an invisible marker. */
	atomic: DecorationSet;
}

function buildDecorations(
	state: EditorState,
	ranges: readonly { from: number; to: number }[]
): BuiltDecorations {
	const collected = collectLiveRanges(state, ranges);
	// CM's own ordering (from, side) — never a hand-rolled comparator.
	const decorations = RangeSet.of(collected.map(toRange), true);
	const atomic = RangeSet.of(
		collected
			.filter((decoration) => decoration.kind === 'hide' || decoration.kind === 'replace')
			.map((decoration) => Decoration.mark({}).range(decoration.from, decoration.to)),
		true
	);
	return { decorations, atomic };
}

class LiveInlineView {
	decorations: DecorationSet;
	atomic: DecorationSet;

	constructor(view: EditorView) {
		const built = buildDecorations(view.state, view.visibleRanges);
		this.decorations = built.decorations;
		this.atomic = built.atomic;
	}

	update(update: ViewUpdate) {
		if (update.docChanged || update.selectionSet || update.viewportChanged) {
			const built = buildDecorations(update.state, update.view.visibleRanges);
			this.decorations = built.decorations;
			this.atomic = built.atomic;
		}
	}
}

const liveInlinePlugin = ViewPlugin.fromClass(LiveInlineView, {
	decorations: (plugin) => plugin.decorations
});

const liveInlineAtomic = EditorView.atomicRanges.of(
	(view) => view.plugin(liveInlinePlugin)?.atomic ?? RangeSet.empty
);

/** The Phase 1 live-preview extension. Stateless singleton — safe to compose. */
export function liveInlineExtension() {
	return [liveInlinePlugin, liveInlineAtomic];
}
