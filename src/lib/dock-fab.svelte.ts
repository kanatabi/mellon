import { getContext, setContext } from 'svelte';

/**
 * The dock's context FAB (DESIGN-PORTAL §5.1/§6.6). A route registers the
 * action it actually owns; the dock only paints what arrived — no
 * route→action table lives in the chrome, and no module-level singleton can
 * leak one request's action into the next SSR render.
 *
 * Scope: the (app) layout owns one registry per render (and per client
 * navigation). Pages register through `registerDockFab`, which runs during
 * component init (so SSR paints the FAB with the page) and keeps the
 * registry in sync through an effect afterwards.
 */

export type DockFabSpec =
	| { id: string; label: string; href: string; onclick?: never }
	| { id: string; label: string; onclick: () => void; href?: never };

export class DockFabRegistry {
	// Raw state: the spec is replaced as a unit, never mutated, and `clear`
	// compares by IDENTITY. A deep `$state` proxy would give the stored spec a
	// different identity from the caller's object, so the cleanup would
	// silently fail and a stale FAB would survive the route (caught live).
	#current = $state.raw<DockFabSpec | null>(null);

	get current(): DockFabSpec | null {
		return this.#current;
	}

	set(spec: DockFabSpec): void {
		this.#current = spec;
	}

	/** Identity, not id: a remounted page with the same action must not have
	 *  its registration erased by the previous instance's cleanup. */
	clear(spec: DockFabSpec): void {
		if (this.#current === spec) this.#current = null;
	}
}

const DOCK_FAB_KEY = Symbol('mellon-dock-fab');

export function setDockFab(): DockFabRegistry {
	return setContext(DOCK_FAB_KEY, new DockFabRegistry());
}

export function useDockFab(): DockFabRegistry {
	const registry = getContext<DockFabRegistry | undefined>(DOCK_FAB_KEY);
	if (!registry) throw new Error('useDockFab must be called inside the (app) shell');
	return registry;
}

/**
 * Register the route's FAB. Call during component initialization.
 *
 * - `enabled()` is read once for the server render (SSR never runs effects),
 *   so the first paint already shows the FAB the route will own.
 * - The effect re-checks it on the client (permission or workspace changes)
 *   and clears the registration on unmount.
 */
export function registerDockFab(spec: DockFabSpec, enabled: () => boolean): DockFabRegistry {
	const registry = useDockFab();
	if (enabled()) registry.set(spec);
	$effect(() => {
		if (!enabled()) {
			registry.clear(spec);
			return;
		}
		registry.set(spec);
		return () => registry.clear(spec);
	});
	return registry;
}
