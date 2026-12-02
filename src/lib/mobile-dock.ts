/**
 * The global mobile dock (DESIGN-PORTAL §5.1): up to five doors — Home,
 * Posts, Finance, Tasks, More. The rail's long tail (Photos, Tags, Vault,
 * Users, Settings) lives under More; the dock never grows a sixth slot.
 *
 * Posts, Finance and Tasks are the rail's own doors, so the dock takes the
 * shell's scope-filtered destination groups and paints only the ones the
 * principal can open. Home and More always remain. Icons and labels live
 * with the component so the node tests can pin the active map without a DOM.
 */

import type { DestinationGroup } from './destinations.ts';

export type MobileDockSlot = 'home' | 'posts' | 'finance' | 'tasks' | 'more';

/** The fixed dock order: the full five-door set for fixtures and anatomy. */
export const MOBILE_DOCK_SLOTS: MobileDockSlot[] = ['home', 'posts', 'finance', 'tasks', 'more'];

/** The three dock doors that are real destinations, in fixed order. The
 *  href is the destination table's palette target, so the scope gate stays
 *  in `destinations.ts` — this list only names the slot. */
const DESTINATION_DOORS: Array<{ slot: MobileDockSlot; href: string }> = [
	{ slot: 'posts', href: '/posts' },
	{ slot: 'finance', href: '/finance' },
	{ slot: 'tasks', href: '/tasks' }
];

/**
 * The visible dock doors, derived from the SAME filtered table the rail and
 * palette consume (`visibleDestinationGroups(held)`). Home and More are not
 * destinations in the dock's sense: Home's group is ungated and More opens
 * the sheet, so both always remain. A scoped-out door is absent, never a
 * dead link to a redirect or 403.
 */
export function visibleMobileDockSlots(groups: DestinationGroup[]): MobileDockSlot[] {
	const open = new Set(groups.flatMap((group) => group.items.map((item) => item.href)));
	return [
		'home',
		...DESTINATION_DOORS.filter((door) => open.has(door.href)).map((door) => door.slot),
		'more'
	];
}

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
