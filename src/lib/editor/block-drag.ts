/**
 * block-drag.ts — drag top-level markdown blocks by a gutter grip.
 *
 * Scope is deliberately narrow: only nodes that sit DIRECTLY under the
 * markdown `Document` node are draggable. A nested list item, a table row,
 * or a child inside a blockquote is never its own drop target — the whole
 * top-level block (list, table, fence, quote, paragraph, heading…) moves as
 * one unit. The source markdown stays canonical: this layer only adds a
 * gutter handle, a drop-line decoration, and one document transaction.
 *
 * Interaction contract:
 *  • mouse hover a top-level block → its grip appears in the left gutter;
 *  • pointer-drag the grip → a drop line shows where the block will land;
 *  • drop → ONE transaction cuts the block (plus its trailing blank-line
 *    gap) and re-inserts it at the target slot, mapping a caret that rode
 *    along with the block;
 *  • touch/pen keeps the plain editor: handles are only enabled for a
 *    mouse pointer, content pointer events are never intercepted, so native
 *    text selection keeps working;
 *  • keyboard parity: Alt-ArrowUp / Alt-ArrowDown moves the top-level block
 *    that contains the caret — no hover needed.
 *
 * The pure range/move helpers are exported for unit tests and reuse.
 */
import { markdownLanguage } from '@codemirror/lang-markdown';
import {
	Prec,
	RangeSet,
	StateEffect,
	StateField,
	Text,
	type Extension,
	type Range
} from '@codemirror/state';
import {
	Decoration,
	EditorView,
	GutterMarker,
	ViewPlugin,
	gutter,
	keymap,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';

// ── pure range model ────────────────────────────────────────────────────────

/** A top-level markdown block, expanded to whole source lines. */
export interface BlockRange {
	/** Document offset of the first line's start. */
	from: number;
	/** Document offset of the last line's end (exclusive). */
	to: number;
	/** The Lezer node name — ATXHeading2, Paragraph, BulletList, Table, FencedCode… */
	name: string;
	/** 1-based first line. */
	lineFrom: number;
	/** 1-based last line. */
	lineTo: number;
	/** Exact block source; trailing blank lines are NOT part of the block. */
	text: string;
}

/**
 * Extract the markdown blocks at depth 0. The Lezer `Document` node's
 * children are exactly the top-level blocks; nested structures stay inside
 * their parent node, which is what keeps nested-list/table-child drag out.
 */
export function extractTopLevelBlocks(text: string): BlockRange[] {
	const doc = Text.of(text.split('\n'));
	const tree = markdownLanguage.parser.parse(text);
	const blocks: BlockRange[] = [];
	for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
		if (node.to <= node.from) continue;
		const first = doc.lineAt(Math.min(node.from, doc.length));
		const last = doc.lineAt(Math.max(node.from, Math.min(node.to - 1, doc.length)));
		const from = Math.max(0, Math.min(first.from, doc.length));
		const to = Math.max(from, Math.min(last.to, doc.length));
		blocks.push({
			from,
			to,
			name: node.name,
			lineFrom: first.number,
			lineTo: last.number,
			text: text.slice(from, to)
		});
	}
	return blocks;
}

/** Index of the block containing `pos`, or -1 for blank lines between blocks. */
export function blockIndexAt(blocks: readonly BlockRange[], pos: number): number {
	for (let i = 0; i < blocks.length; i++) {
		if (pos >= blocks[i].from && pos <= blocks[i].to) return i;
	}
	return -1;
}

/** One CM change spec, kept plain so the move plan is testable offline. */
export interface BlockChange {
	from: number;
	to?: number;
	insert?: string;
}

export interface BlockMovePlan {
	changes: BlockChange[];
	/** Explicit selection only when the caret/selection rode along. */
	selection?: { anchor: number; head: number };
	/** Where the moved block's text starts after the transaction. */
	movedFrom: number;
	/** The exact text cut from the source (block + its trailing gap). */
	moved: string;
	/** The text inserted at the target (the cut text, plus any boundary gap). */
	inserted: string;
}

/** A trailing boundary that guarantees a following block stays separate. */
function withTrailingGap(unit: string): string {
	if (unit.endsWith('\n\n')) return unit;
	return unit.endsWith('\n') ? unit + '\n' : unit + '\n\n';
}

/** The leading gap needed when a block lands at the end of the document. */
function leadingGap(left: string): string {
	if (left.endsWith('\n\n')) return '';
	return left.endsWith('\n') ? '\n' : '\n\n';
}

/**
 * Plan a top-level block move as TWO change specs against the original doc:
 * cut the block's source range (which runs to the start of the next block,
 * so it carries its trailing blank-line gap), then insert that exact range
 * at the target slot. `targetSlot` is an insertion boundary in [0, n]:
 * 0 = before the first block, n = after the last.
 *
 * Returns null for no-ops (dropping a block on itself or immediately after
 * itself), invalid indices, or documents with fewer than two blocks.
 */
export function planBlockMove(
	text: string,
	blocks: readonly BlockRange[],
	fromIndex: number,
	targetSlot: number,
	selection?: { anchor: number; head: number }
): BlockMovePlan | null {
	const count = blocks.length;
	if (count < 2) return null;
	if (fromIndex < 0 || fromIndex >= count) return null;
	if (targetSlot < 0 || targetSlot > count) return null;
	// Slot i puts the block before itself; slot i+1 puts it right after
	// itself. Both are the same document.
	if (targetSlot === fromIndex || targetSlot === fromIndex + 1) return null;

	const block = blocks[fromIndex];
	const cutFrom = block.from;
	const cutTo = fromIndex + 1 < count ? blocks[fromIndex + 1].from : text.length;
	const moved = text.slice(cutFrom, cutTo);
	const insertAt = targetSlot < count ? blocks[targetSlot].from : text.length;

	let inserted = moved;
	let lead = 0;
	if (targetSlot < count) {
		// A moved last block may have no trailing newline (no suffix after the
		// document's final block), or only a single one. Normalize to a blank
		// line so it cannot fuse with the block that now follows it.
		const gapped = withTrailingGap(moved);
		if (gapped !== moved) inserted = gapped;
	} else {
		// Dropping at the end: the block that is now last may lack a blank
		// line, so lead with one instead of fusing the two blocks.
		const gap = leadingGap(text.slice(cutTo));
		if (gap) {
			inserted = gap + moved;
			lead = gap.length;
		}
	}

	const movedFrom = insertAt - (targetSlot > fromIndex ? cutTo - cutFrom : 0) + lead;

	const changes: BlockChange[] = [
		{ from: cutFrom, to: cutTo },
		{ from: insertAt, insert: inserted }
	];

	let mapped: BlockMovePlan['selection'];
	if (selection) {
		const { anchor, head } = selection;
		// Only a caret INSIDE the block content rides along. A caret in the
		// trailing blank gap or at the next block's start is left for CM's
		// own change mapping (it belongs to the neighborhood, not the block).
		const inside = (p: number) => p >= block.from && p <= block.to;
		const whole = inside(anchor) && inside(head);
		if (whole) {
			const map = (p: number) => movedFrom + (p - block.from);
			mapped = { anchor: map(anchor), head: map(head) };
		}
	}

	return { changes, selection: mapped, movedFrom, moved, inserted };
}

/** The drop-line location for a target slot: the boundary it draws at. */
export interface DropTarget {
	/** Document position of the line the indicator belongs to. */
	pos: number;
	kind: 'before' | 'after';
}

/**
 * Map a slot boundary to a decoration position. A before-slot uses the next
 * block's first line; the after-last slot uses the final block's last line.
 */
export function dropTargetFor(
	blocks: readonly BlockRange[],
	targetSlot: number
): DropTarget | null {
	if (blocks.length === 0) return null;
	if (targetSlot < 0 || targetSlot > blocks.length) return null;
	if (targetSlot === blocks.length) {
		const last = blocks[blocks.length - 1];
		return { pos: Math.max(last.from, last.to - 1), kind: 'after' };
	}
	return { pos: blocks[targetSlot].from, kind: 'before' };
}

// ── cached extraction (one parse per document version) ─────────────────────

const blockCache = new WeakMap<Text, BlockRange[]>();

function cachedBlocks(doc: Text): BlockRange[] {
	let blocks = blockCache.get(doc);
	if (!blocks) {
		blocks = extractTopLevelBlocks(doc.toString());
		blockCache.set(doc, blocks);
	}
	return blocks;
}

// ── drop indicator state ────────────────────────────────────────────────────

const setDropIndicator = StateEffect.define<{ line: number; kind: 'before' | 'after' } | null>();

const dropIndicator = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(decorations, tr) {
		decorations = decorations.map(tr.changes);
		for (const effect of tr.effects) {
			if (!effect.is(setDropIndicator)) continue;
			decorations = effect.value
				? Decoration.set([
						Decoration.line({
							class: effect.value.kind === 'before' ? 'cm-block-drop-before' : 'cm-block-drop-after'
						}).range(effect.value.line)
					])
				: Decoration.none;
		}
		return decorations;
	},
	provide: (field) => EditorView.decorations.from(field)
});

// ── gutter grip ─────────────────────────────────────────────────────────────

class GripMarker extends GutterMarker {
	constructor(readonly from: number) {
		super();
	}

	eq(other: GutterMarker): boolean {
		return other instanceof GripMarker && other.from === this.from;
	}

	toDOM(): Node {
		const grip = document.createElement('span');
		grip.className = 'cm-block-grip';
		grip.dataset.blockFrom = String(this.from);
		grip.title = 'Drag block';
		grip.setAttribute('aria-hidden', 'true');
		for (let i = 0; i < 6; i++) {
			const dot = document.createElement('span');
			dot.className = 'cm-block-grip-dot';
			grip.appendChild(dot);
		}
		return grip;
	}
}

function gripMarkers(view: EditorView): RangeSet<GutterMarker> {
	const blocks = cachedBlocks(view.state.doc);
	const ranges: Range<GutterMarker>[] = [];
	for (const block of blocks) {
		const line = view.state.doc.lineAt(block.from);
		ranges.push(new GripMarker(block.from).range(line.from));
	}
	return RangeSet.of(ranges, true);
}

const gripGutter = gutter({
	class: 'cm-block-grip-gutter',
	markers: gripMarkers,
	initialSpacer: () => new GripMarker(-1)
});

// ── the drag plugin ─────────────────────────────────────────────────────────

const DRAG_THRESHOLD = 4;
const HIDE_DELAY = 120;

interface DragState {
	from: number;
	fromIndex: number;
	pointerId: number;
	startX: number;
	startY: number;
	active: boolean;
}

class BlockDragPlugin {
	private readonly view: EditorView;
	private hoveredFrom: number | null = null;
	private hideTimer = 0;
	private drag: DragState | null = null;
	private ghost: HTMLElement | null = null;
	private lastDropKey: string | null = null;

	constructor(view: EditorView) {
		this.view = view;
		view.dom.addEventListener('pointermove', this.onPointerMove);
		view.dom.addEventListener('pointerdown', this.onPointerDown);
		view.dom.addEventListener('pointerup', this.onPointerUp);
		view.dom.addEventListener('pointercancel', this.onPointerCancel);
		view.dom.addEventListener('pointerleave', this.onPointerLeave);
		view.dom.addEventListener('lostpointercapture', this.onLostCapture);
		view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
	}

	update(update: ViewUpdate) {
		if (this.drag) {
			// Mid-drag document edits invalidate the cached indices. Abort the
			// gesture instead of applying a half-stale move. (Dispatching from
			// inside update is forbidden, so clean up by hand.)
			if (update.docChanged) this.abortDragInUpdate();
			return;
		}
		// Gutter elements are rebuilt on updates; re-apply the hover class.
		// A microtask belt-and-braces covers DOM sync that lands after this
		// plugin's update hook in the same frame.
		if (this.hoveredFrom != null) {
			const from = this.hoveredFrom;
			this.activate(from);
			queueMicrotask(() => {
				if (!this.drag && this.hoveredFrom === from) this.activate(from);
			});
		}
	}

	destroy() {
		const view = this.view;
		view.dom.removeEventListener('pointermove', this.onPointerMove);
		view.dom.removeEventListener('pointerdown', this.onPointerDown);
		view.dom.removeEventListener('pointerup', this.onPointerUp);
		view.dom.removeEventListener('pointercancel', this.onPointerCancel);
		view.dom.removeEventListener('pointerleave', this.onPointerLeave);
		view.dom.removeEventListener('lostpointercapture', this.onLostCapture);
		view.scrollDOM.removeEventListener('scroll', this.onScroll);
		clearTimeout(this.hideTimer);
		this.ghost?.remove();
		this.ghost = null;
	}

	private onScroll = () => {
		if (!this.drag) this.scheduleHide();
	};

	private onPointerMove = (event: PointerEvent) => {
		if (this.drag) {
			this.moveDrag(event);
			return;
		}
		if (event.pointerType !== 'mouse') return;
		this.hover(event);
	};

	private onPointerDown = (event: PointerEvent) => {
		if (event.pointerType !== 'mouse' || event.button !== 0) return;
		const target = event.target as HTMLElement | null;
		const grip = target?.closest?.('.cm-block-grip') as HTMLElement | null;
		if (!grip) return;
		if (this.view.state.readOnly || !this.view.state.facet(EditorView.editable)) return;

		const from = Number(grip.dataset.blockFrom);
		const blocks = cachedBlocks(this.view.state.doc);
		const fromIndex = blocks.findIndex((block) => block.from === from);
		if (fromIndex < 0) return;

		event.preventDefault();
		event.stopPropagation();
		this.cancelHide();
		this.drag = {
			from,
			fromIndex,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			active: false
		};
		try {
			grip.setPointerCapture(event.pointerId);
		} catch {
			/* synthetic pointers in tests have no capture */
		}
	};

	private onPointerUp = (event: PointerEvent) => {
		const drag = this.drag;
		if (!drag || event.pointerId !== drag.pointerId) return;
		let moved = false;
		if (drag.active) {
			event.preventDefault();
			moved = this.drop(drag, event.clientY);
		}
		this.endDrag(!moved);
	};

	private onPointerCancel = () => {
		if (this.drag) this.endDrag(true);
	};

	private onLostCapture = () => {
		if (this.drag) this.endDrag(true);
	};

	private onPointerLeave = () => {
		if (!this.drag) this.scheduleHide();
	};

	private hover(event: PointerEvent) {
		const target = event.target as HTMLElement | null;
		// The gutter is inside the editor: moving onto the handle keeps the
		// hover alive instead of racing the gap between text and gutter.
		if (target?.closest?.('.cm-block-grip')) {
			this.cancelHide();
			return;
		}
		const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
		if (pos == null) {
			this.scheduleHide();
			return;
		}
		const blocks = cachedBlocks(this.view.state.doc);
		const index = blockIndexAt(blocks, pos);
		if (index < 0) {
			this.scheduleHide();
			return;
		}
		const from = blocks[index].from;
		this.cancelHide();
		if (from !== this.hoveredFrom) {
			this.hoveredFrom = from;
			this.activate(from);
		}
	}

	private activate(from: number) {
		const active = this.view.dom.querySelectorAll<HTMLElement>('.cm-block-grip.is-active');
		for (const grip of active) {
			if (Number(grip.dataset.blockFrom) !== from) grip.classList.remove('is-active');
		}
		const grip = this.view.dom.querySelector<HTMLElement>(
			`.cm-block-grip[data-block-from="${from}"]`
		);
		grip?.classList.add('is-active');
	}

	private scheduleHide() {
		if (this.hideTimer) clearTimeout(this.hideTimer);
		this.hideTimer = window.setTimeout(() => {
			this.hideTimer = 0;
			this.hoveredFrom = null;
			for (const grip of this.view.dom.querySelectorAll('.cm-block-grip.is-active')) {
				grip.classList.remove('is-active');
			}
		}, HIDE_DELAY);
	}

	private cancelHide() {
		if (this.hideTimer) {
			clearTimeout(this.hideTimer);
			this.hideTimer = 0;
		}
	}

	private moveDrag(event: PointerEvent) {
		const drag = this.drag;
		if (!drag || event.pointerId !== drag.pointerId) return;
		if (!drag.active) {
			if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) {
				return;
			}
			drag.active = true;
			this.view.dom.classList.add('cm-block-dragging');
			this.view.dom
				.querySelector(`.cm-block-grip[data-block-from="${drag.from}"]`)
				?.classList.add('is-dragging');
			this.createGhost(drag);
		}
		event.preventDefault();
		this.updateDrop(event.clientY);
		this.positionGhost(event);
	}

	private updateDrop(clientY: number) {
		const drag = this.drag;
		if (!drag) return;
		const blocks = cachedBlocks(this.view.state.doc);
		const slot = this.slotAt(clientY, blocks);
		const noop = slot === drag.fromIndex || slot === drag.fromIndex + 1;
		const target = noop ? null : dropTargetFor(blocks, slot);
		const key = target ? `${target.pos}:${target.kind}` : null;
		if (key === this.lastDropKey) return;
		this.lastDropKey = key;
		if (!target) {
			this.view.dispatch({ effects: setDropIndicator.of(null) });
			return;
		}
		const line = this.view.state.doc.lineAt(target.pos).from;
		this.view.dispatch({ effects: setDropIndicator.of({ line, kind: target.kind }) });
	}

	private slotAt(clientY: number, blocks: readonly BlockRange[]): number {
		if (blocks.length === 0) return 0;
		const relative = clientY - this.view.documentTop;
		for (let i = 0; i < blocks.length; i++) {
			const block = blocks[i];
			const top = this.view.lineBlockAt(block.from).top;
			const bottom = this.view.lineBlockAt(Math.max(block.from, block.to - 1)).bottom;
			if (relative < top) return i;
			if (relative <= bottom) return relative < (top + bottom) / 2 ? i : i + 1;
		}
		return blocks.length;
	}

	private drop(drag: DragState, clientY: number): boolean {
		const blocks = cachedBlocks(this.view.state.doc);
		if (drag.fromIndex >= blocks.length) return false;
		const slot = this.slotAt(clientY, blocks);
		const { anchor, head } = this.view.state.selection.main;
		const plan = planBlockMove(this.view.state.doc.toString(), blocks, drag.fromIndex, slot, {
			anchor,
			head
		});
		if (!plan) return false;
		this.view.dispatch({
			changes: plan.changes,
			selection: plan.selection,
			effects: setDropIndicator.of(null),
			userEvent: 'move.block'
		});
		this.lastDropKey = null;
		return true;
	}

	private createGhost(drag: DragState) {
		const blocks = cachedBlocks(this.view.state.doc);
		const block = blocks[drag.fromIndex];
		if (!block) return;
		const firstLine = block.text.split('\n').find((line) => line.trim()) ?? block.name;
		const ghost = document.createElement('div');
		ghost.className = 'cm-block-drag-ghost';
		ghost.setAttribute('aria-hidden', 'true');
		ghost.textContent = firstLine.trim().slice(0, 56);
		Object.assign(ghost.style, {
			position: 'fixed',
			zIndex: '9999',
			left: '0',
			top: '0',
			maxWidth: '22rem',
			overflow: 'hidden',
			whiteSpace: 'nowrap',
			textOverflow: 'ellipsis',
			pointerEvents: 'none',
			padding: '5px 9px',
			borderRadius: '6px',
			border: '1px solid var(--border, #d4d4d8)',
			background: 'var(--card, #ffffff)',
			color: 'var(--foreground, #18181b)',
			boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
			font: '12px/1.4 var(--font-mono, monospace)',
			transform: 'translate(14px, 12px)'
		});
		document.body.appendChild(ghost);
		this.ghost = ghost;
	}

	private positionGhost(event: PointerEvent) {
		if (!this.ghost) return;
		this.ghost.style.left = `${event.clientX}px`;
		this.ghost.style.top = `${event.clientY}px`;
	}

	/** Clear DOM state; optionally dispatch the indicator cleanup. */
	private endDrag(clearIndicator: boolean) {
		const drag = this.drag;
		this.drag = null;
		this.lastDropKey = null;
		this.view.dom.classList.remove('cm-block-dragging');
		if (drag) {
			this.view.dom
				.querySelector(`.cm-block-grip[data-block-from="${drag.from}"]`)
				?.classList.remove('is-dragging');
			try {
				const grip = this.view.dom.querySelector<HTMLElement>(
					`.cm-block-grip[data-block-from="${drag.from}"]`
				);
				grip?.releasePointerCapture?.(drag.pointerId);
			} catch {
				/* no live capture */
			}
		}
		this.ghost?.remove();
		this.ghost = null;
		if (clearIndicator) this.view.dispatch({ effects: setDropIndicator.of(null) });
		if (this.hoveredFrom != null) this.activate(this.hoveredFrom);
	}

	/** The update-safe abort: no dispatch while CM is mid-update. */
	private abortDragInUpdate() {
		this.drag = null;
		this.lastDropKey = null;
		this.view.dom.classList.remove('cm-block-dragging');
		for (const grip of this.view.dom.querySelectorAll('.cm-block-grip.is-dragging')) {
			grip.classList.remove('is-dragging');
		}
		this.ghost?.remove();
		this.ghost = null;
		this.hoveredFrom = null;
	}
}

const blockDragPlugin = ViewPlugin.fromClass(BlockDragPlugin);

// ── keyboard parity ─────────────────────────────────────────────────────────

/**
 * Move the top-level block containing the caret up (`-1`) or down (`1`).
 * Exported so hosts/tests can drive the same transaction path as the grip.
 */
export function moveBlockAtCursor(view: EditorView, direction: -1 | 1): boolean {
	if (view.state.readOnly || !view.state.facet(EditorView.editable)) return false;
	const blocks = extractTopLevelBlocks(view.state.doc.toString());
	if (blocks.length < 2) return false;
	const { anchor, head } = view.state.selection.main;
	const index = blockIndexAt(blocks, head);
	if (index < 0) return false;
	const targetSlot = direction < 0 ? index - 1 : index + 2;
	if (targetSlot < 0 || targetSlot > blocks.length) return false;
	const plan = planBlockMove(view.state.doc.toString(), blocks, index, targetSlot, {
		anchor,
		head
	});
	if (!plan) return false;
	view.dispatch({
		changes: plan.changes,
		selection: plan.selection,
		userEvent: 'move.block',
		scrollIntoView: true
	});
	return true;
}

const blockDragKeymap = keymap.of([
	{
		key: 'Alt-ArrowUp',
		run: (view) => moveBlockAtCursor(view, -1)
	},
	{
		key: 'Alt-ArrowDown',
		run: (view) => moveBlockAtCursor(view, 1)
	}
]);

// ── chrome (additive only: gutter, drop line, ghost) ────────────────────────

const blockDragTheme = EditorView.baseTheme({
	'.cm-block-grip-gutter': { width: '16px' },
	'.cm-block-grip-gutter .cm-gutterElement': {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'center'
	},
	'.cm-block-grip': {
		display: 'inline-grid',
		gridTemplateColumns: 'repeat(2, 3px)',
		gridAutoRows: '3px',
		gap: '2px',
		width: '12px',
		height: '12px',
		padding: '3px',
		boxSizing: 'content-box',
		borderRadius: '4px',
		opacity: '0',
		pointerEvents: 'none',
		cursor: 'grab',
		transition: 'opacity 80ms ease, background-color 80ms ease',
		verticalAlign: 'middle',
		touchAction: 'none'
	},
	'.cm-block-grip.is-active': {
		opacity: '1',
		pointerEvents: 'auto',
		background: 'var(--muted, rgba(127, 127, 127, 0.14))'
	},
	'.cm-block-grip.is-active:hover': {
		background: 'var(--accent, rgba(127, 127, 127, 0.24))'
	},
	'.cm-block-grip.is-dragging': {
		cursor: 'grabbing',
		opacity: '1'
	},
	'.cm-block-grip-dot': {
		width: '3px',
		height: '3px',
		borderRadius: '50%',
		background: 'var(--muted-foreground, #71717a)'
	},
	'.cm-block-dragging': { cursor: 'grabbing' },
	'.cm-block-drop-before': { boxShadow: 'inset 0 2px 0 0 var(--brand, #7c6cf0)' },
	'.cm-block-drop-after': { boxShadow: 'inset 0 -2px 0 0 var(--brand, #7c6cf0)' },
	'@media (hover: none)': {
		'.cm-block-grip': { display: 'none' }
	}
});

/**
 * Compose the block-drag extension. Mount once per editor (the extension
 * adds a gutter and pointer listeners); the host's markdown language is
 * independent — extraction uses the markdown parser directly.
 */
export function createBlockDragExtension(): Extension {
	return [gripGutter, dropIndicator, blockDragPlugin, Prec.high(blockDragKeymap), blockDragTheme];
}
