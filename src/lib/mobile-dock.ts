/**
 * The global five-slot mobile dock (DESIGN-PORTAL §5.1): Home, Posts,
 * Finance, Tasks, More. The rail's long tail (Photos, Tags, Vault, Users,
 * Settings) lives under More; the dock never grows a sixth slot.
 *
 * This module is the route contract only — icons and labels live with the
 * component so the node tests can pin the active map without a DOM.
 */

export type MobileDockSlot = 'home' | 'posts' | 'finance' | 'tasks' | 'more';

/** Trailing slashes are SvelteKit's `trailingSlash: 'never'` default, but a
 *  hand-typed URL must not fall out of the active map on the way to the
 *  redirect. */
export function normalizeDockPath(pathname: string): string {
	if (pathname.length > 1 && pathname.endsWith('/')) {
		return pathname.replace(/\/+$/, '') || '/';
	}
	return pathname;
}

function isAtOrBelow(path: string, base: string): boolean {
	return path === base || path.startsWith(`${base}/`);
}

/**
 * Focus screens own the whole viewport: the Compose route, the editor and
 * the pending diff. The shell hides the dock there and relies on each
 * screen's own back control (DESIGN-PORTAL §5.4).
 */
export function isMobileDockHidden(pathname: string): boolean {
	const path = normalizeDockPath(pathname);
	return path === '/posts/new' || /^\/posts\/[^/]+(?:\/diff)?$/.test(path);
}

/**
 * The single active slot. A route outside the map stays neutral: the dock
 * is still usable, but nothing is lit (legacy redirects and future routes
 * do not invent a sixth door).
 */
export function activeMobileDockSlot(pathname: string): MobileDockSlot | null {
	const path = normalizeDockPath(pathname);
	if (path === '/') return 'home';
	if (isAtOrBelow(path, '/posts')) return 'posts';
	if (isAtOrBelow(path, '/finance')) return 'finance';
	if (isAtOrBelow(path, '/tasks')) return 'tasks';
	if (
		isAtOrBelow(path, '/photos') ||
		isAtOrBelow(path, '/tags') ||
		isAtOrBelow(path, '/configs') ||
		isAtOrBelow(path, '/admin/users') ||
		isAtOrBelow(path, '/settings')
	) {
		return 'more';
	}
	return null;
}
