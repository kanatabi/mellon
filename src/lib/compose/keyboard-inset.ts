/**
 * keyboard-inset.ts — how far the OS software keyboard covers the layout
 * viewport (the compose round, DESIGN-PORTAL §5.4): the keyboard is owned
 * by the OS and the app never draws one; the compose chrome only moves out
 * of its way.
 *
 * The browser shrinks the VISUAL viewport when the keyboard opens; the
 * layout viewport (where `fixed`/flex-bottom chrome sits) stays put. The
 * inset is the covered gap:
 *
 *     inset = window.innerHeight − visualViewport.height − offsetTop
 *
 * A column that does not reach the layout viewport bottom (the shell pads
 * it) must not pad by the whole inset: its pad is its OWN overlap with the
 * keyboard (`keyboardPadPx`), or the band floats above the keys. The
 * tracker takes that anchor as an option.
 *
 * Two guards keep the number honest:
 *  - only counts while a text-editing surface holds focus (an input,
 *    textarea or contentEditable — CodeMirror edits one) — pinch-zoom also
 *    shrinks the visual viewport and must never read as a keyboard;
 *  - only counts above a small threshold, so sub-pixel and URL-bar jitter
 *    at the bottom never flickers the chrome.
 *
 * The caller owns the state (a Svelte `$effect` in a component); this
 * wires the listeners and returns the unsubscriber.
 */

/** Below this many px of coverage there is no keyboard to dodge. */
const MIN_INSET_PX = 24;

export function keyboardInsetPx(
	innerHeight: number,
	vv: { height: number; offsetTop: number }
): number {
	return Math.max(0, innerHeight - vv.height - vv.offsetTop);
}

/**
 * The pad a bottom-anchored box needs so its BOTTOM lands on the keyboard's
 * top edge. `anchorBottom` is the box's `getBoundingClientRect().bottom`
 * (layout-viewport/client coordinates); the keyboard's top edge is the
 * visual viewport's bottom in the same coordinates. The raw
 * `keyboardInsetPx` over-pads a column that already sits above the layout
 * viewport bottom (the shell's margins/padding), leaving the band floating
 * above the keys; this measures to the box instead.
 */
export function keyboardPadPx(
	anchorBottom: number,
	vv: { height: number; offsetTop: number }
): number {
	return Math.max(0, anchorBottom - (vv.height + vv.offsetTop));
}

function editingFocus(doc: { activeElement: Element | null }): boolean {
	const el = doc.activeElement;
	if (!(el instanceof HTMLElement)) return false;
	return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

/**
 * Wire the tracker; `onInset` fires once immediately and on every change.
 * Without `visualViewport` (old browsers, the test DOM) it stays at 0 —
 * the chrome simply sits at the layout bottom, as before.
 *
 * `anchorBottom` (optional) returns the bottom of the box the chrome rides
 * on (client coordinates, or null when unmeasured). When present, the
 * report is the box's OVERLAP with the keyboard — the pad that puts its
 * bottom edge on the keys — instead of the raw layout-viewport coverage.
 * Without it the old viewport-relative number is reported.
 */
export function trackKeyboardInset(
	onInset: (px: number) => void,
	anchorBottom?: () => number | null
): () => void {
	const vv = typeof window !== 'undefined' ? window.visualViewport : undefined;
	if (!vv || typeof window === 'undefined') {
		onInset(0);
		return () => {};
	}
	const measure = () => {
		const raw = keyboardInsetPx(window.innerHeight, vv);
		const bottom = anchorBottom ? anchorBottom() : null;
		const pad = bottom == null ? raw : Math.min(raw, keyboardPadPx(bottom, vv));
		onInset(raw >= MIN_INSET_PX && editingFocus(document) ? pad : 0);
	};
	measure();
	vv.addEventListener('resize', measure);
	vv.addEventListener('scroll', measure);
	return () => {
		vv.removeEventListener('resize', measure);
		vv.removeEventListener('scroll', measure);
	};
}
