import { browser } from '$app/env';

/** The stored collapsed flag, or `undefined` when this browser has no key
 *  (or storage is blocked — private mode throws on read in some engines). */
function storedCollapsed(key: string): boolean | undefined {
	if (!browser) return undefined;
	try {
		const stored = localStorage.getItem(`mellon.rail.${key}`);
		return stored === null ? undefined : stored === '1';
	} catch {
		return undefined;
	}
}

/**
 * Collapsible-rail state (DESIGN §11.1): every sidebar — the left nav and the
 * right rails on posts/editor — folds to the side and remembers it. Pure
 * client preference (localStorage, not a cookie): nothing server-side reads
 * it, so it must not ride request state.
 *
 * The NAV rail starts COLLAPSED (DESIGN-PORTAL §4.1: the 1440 and 1024
 * screens are the 56px rail; expanded is a deliberate 240px state). The
 * other rails keep starting expanded.
 *
 * No flash on a full load (review round 2): the key is read in the
 * CONSTRUCTOR, which runs as the client bundle loads — before hydration —
 * so the first client render already matches the stored state. The SSR
 * markup still ships the collapsed default; AppSidebar carries a one-line
 * inline script that stamps the same stored state onto the block's
 * `data-state`/`data-collapsible` attributes during parsing, BEFORE first
 * paint. Hydration then finds the DOM already correct (both read the same
 * key, same guard), and later toggles are pure Svelte state.
 *
 * Lesson (2026-11-08): init/toggle are arrow-bound fields, NOT prototype
 * methods — the markup passes them by reference (`onclick={rail.toggle}`),
 * and a detached method call loses `this` and dies silently behind the click.
 */
export class Rail {
	collapsed = $state(false);

	/** Re-read on mount (the other rails' pages call this); the nav rail
	 *  already read the key at construction, so this is a same-value echo. */
	init = () => {
		const stored = storedCollapsed(this.key);
		if (stored !== undefined) this.collapsed = stored;
	};

	toggle = () => {
		this.collapsed = !this.collapsed;
		this.persist();
	};

	// Absolute setter for the sidebar block's Provider (S2): `onOpenChange`
	// hands us the OPEN value; the flip in `toggle` can't express "set to X".
	// THE NAME IS THE CONTRACT: the parameter is the OPEN value, this stores
	// its inverse. The layout wires it 1:1 (`navRail.setOpen(open)`) — wrap
	// it in another negation and the toggle inverts (the two-click bug, S2).
	// Same persistence, same key — an existing session's rail state survives.
	setOpen = (open: boolean) => {
		this.collapsed = !open;
		this.persist();
	};

	private persist = () => {
		if (!browser) return;
		try {
			localStorage.setItem(`mellon.rail.${this.key}`, this.collapsed ? '1' : '0');
		} catch {
			/* storage blocked: the session still works, it just won't remember */
		}
	};

	constructor(
		private key: string,
		defaultCollapsed = false
	) {
		// Synchronous client read — BEFORE hydration, not in a mount effect.
		this.collapsed = storedCollapsed(key) ?? defaultCollapsed;
	}
}

export const navRail = new Rail('nav', true);
export const postsRail = new Rail('posts');
export const photosRail = new Rail('photos');
export const editorRail = new Rail('editor');
export const photoRail = new Rail('photo');
export const tasksRail = new Rail('tasks');
