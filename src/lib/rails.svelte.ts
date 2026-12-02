import { browser } from '$app/env';

/**
 * Collapsible-rail state (DESIGN §11.1): every sidebar — the left nav and the
 * right rails on posts/editor — folds to the side and remembers it. Pure
 * client preference (localStorage, not a cookie): nothing server-side reads
 * it, so it must not ride request state.
 *
 * The NAV rail starts COLLAPSED (DESIGN-PORTAL §4.1: the 1440 and 1024
 * screens are the 56px rail; expanded is a deliberate 240px state). The
 * other rails keep starting expanded. A stored preference still wins on
 * mount; with no stored key the default above stands.
 *
 * Lesson (2026-11-08): init/toggle are arrow-bound fields, NOT prototype
 * methods — the markup passes them by reference (`onclick={rail.toggle}`),
 * and a detached method call loses `this` and dies silently behind the click.
 */
class Rail {
	collapsed = $state(false);

	init = () => {
		if (!browser) return;
		const stored = localStorage.getItem(`mellon.rail.${this.key}`);
		if (stored !== null) this.collapsed = stored === '1';
	};

	toggle = () => {
		this.collapsed = !this.collapsed;
		if (browser) localStorage.setItem(`mellon.rail.${this.key}`, this.collapsed ? '1' : '0');
	};

	// Absolute setter for the sidebar block's Provider (S2): `onOpenChange`
	// hands us the OPEN value; the flip in `toggle` can't express "set to X".
	// THE NAME IS THE CONTRACT: the parameter is the OPEN value, this stores
	// its inverse. The layout wires it 1:1 (`navRail.setOpen(open)`) — wrap
	// it in another negation and the toggle inverts (the two-click bug, S2).
	// Same persistence, same key — an existing session's rail state survives.
	setOpen = (open: boolean) => {
		this.collapsed = !open;
		if (browser) localStorage.setItem(`mellon.rail.${this.key}`, this.collapsed ? '1' : '0');
	};

	constructor(
		private key: string,
		defaultCollapsed = false
	) {
		this.collapsed = defaultCollapsed;
	}
}

export const navRail = new Rail('nav', true);
export const postsRail = new Rail('posts');
export const photosRail = new Rail('photos');
export const editorRail = new Rail('editor');
export const photoRail = new Rail('photo');
export const tasksRail = new Rail('tasks');
