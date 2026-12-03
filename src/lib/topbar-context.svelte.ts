import { getContext, setContext } from 'svelte';
import { page } from '$app/state';

/**
 * The topbar's PAGE-OWNED context (owner QA call 2026-12-03). The shell knows
 * the stateless route trail; only the page knows which project or workspace
 * the user has selected. Pages register that label here — one registration,
 * cleared on unmount — so the topbar names real state and never calls the API
 * a second time. (Vault Compare's app/env come from the page load instead,
 * because they exist at SSR; the shell reads them directly.)
 *
 * Same seam as the dock FAB (dock-fab.svelte.ts): the registry is per shell
 * render (per client navigation), so one request's labels can never leak into
 * the next SSR render.
 */

export interface TopbarContextEntry {
	path: string;
	child: string[];
}

export class TopbarContextRegistry {
	// Raw state: entries are replaced as units and `clear` compares by
	// IDENTITY, exactly like DockFabRegistry — a deep `$state` proxy would
	// make the cleanup's identity check silently fail.
	#entry = $state.raw<TopbarContextEntry | null>(null);

	/** Publish the current page's child labels, scoped to the live pathname. */
	set(child: readonly string[]): TopbarContextEntry {
		const entry: TopbarContextEntry = {
			path: page.url.pathname,
			child: child.map((part) => part.trim()).filter((part) => part !== '')
		};
		this.#entry = entry;
		return entry;
	}

	/** Only the registration that is still current may clear (a newer page
	 *  that mounted during the old page's teardown keeps its labels). */
	clear(entry: TopbarContextEntry): void {
		if (this.#entry === entry) this.#entry = null;
	}

	/** The labels for THIS pathname — a stale entry is never rendered. */
	childFor(pathname: string): string[] {
		const entry = this.#entry;
		return entry !== null && entry.path === pathname ? entry.child : [];
	}
}

const TOPBAR_CONTEXT_KEY = Symbol('mellon-topbar-context');

export function setTopbarContext(): TopbarContextRegistry {
	return setContext(TOPBAR_CONTEXT_KEY, new TopbarContextRegistry());
}

export function useTopbarContext(): TopbarContextRegistry {
	const registry = getContext<TopbarContextRegistry | undefined>(TOPBAR_CONTEXT_KEY);
	if (!registry) throw new Error('useTopbarContext must be called inside the (app) shell');
	return registry;
}

/**
 * Register a page's child labels. Call during component initialization; the
 * effect re-reads real page state (project / workspace change) and clears the
 * registration on unmount. An empty array is still a registration: switching
 * back to "All projects" must empty the topbar's last segment.
 */
export function registerTopbarContext(
	child: () => readonly string[]
): TopbarContextRegistry | null {
	// Pages are routinely rendered outside the shell (component fixtures, an
	// isolated preview): chrome context is advisory, so a missing registry is
	// a quiet no-op, never a page crash.
	const registry = getContext<TopbarContextRegistry | undefined>(TOPBAR_CONTEXT_KEY);
	if (!registry) return null;
	$effect(() => {
		const entry = registry.set(child());
		return () => registry.clear(entry);
	});
	return registry;
}
