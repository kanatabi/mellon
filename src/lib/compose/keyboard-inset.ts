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

function editingFocus(doc: { activeElement: Element | null }): boolean {
	const el = doc.activeElement;
	if (!(el instanceof HTMLElement)) return false;
	return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

/**
 * Wire the tracker; `onInset` fires once immediately and on every change.
 * Without `visualViewport` (old browsers, the test DOM) it stays at 0 —
 * the chrome simply sits at the layout bottom, as before.
 */
export function trackKeyboardInset(onInset: (px: number) => void): () => void {
	const vv = typeof window !== 'undefined' ? window.visualViewport : undefined;
	if (!vv || typeof window === 'undefined') {
		onInset(0);
		return () => {};
	}
	const measure = () => {
		const raw = keyboardInsetPx(window.innerHeight, vv);
		onInset(raw >= MIN_INSET_PX && editingFocus(document) ? raw : 0);
	};
	measure();
	vv.addEventListener('resize', measure);
	vv.addEventListener('scroll', measure);
	return () => {
		vv.removeEventListener('resize', measure);
		vv.removeEventListener('scroll', measure);
	};
}
