import { DESTINATION_GROUPS } from './destinations.ts';

/**
 * The topbar's page context (owner QA call 2026-12-03): the desktop left zone
 * names where you are the way the frames do — the destination table's GROUP
 * label (`Content`, `Tools`, `Control plane`, …) plus the page itself, and a
 * page-owned child where the page already carries one (Tasks project, Finance
 * workspace, Vault app/env).
 *
 * This is CONTEXT, not a second h1: no page title is repeated, no router is
 * re-derived, and nothing is invented. The section label comes from the ONE
 * destination table the rail and palette already read.
 *
 * Child labels are only accepted on the routes below — a stale registration
 * from a page that just unmounted can never leak into another route's crumb.
 */
const CHILD_ROUTES = ['/tasks', '/finance', '/configs/vault', '/configs/compare'] as const;

interface CrumbRoute {
	/** Longest-prefix match against the pathname. */
	prefix: string;
	/** Destination id whose GROUP names the section (the table is the truth). */
	destination: string;
	/** The trail's page label — the frames' crumb, not the in-page title. */
	page: string;
}

const ROUTES: CrumbRoute[] = [
	{ prefix: '/posts', destination: 'go.posts', page: 'Posts' },
	{ prefix: '/photos', destination: 'go.photos', page: 'Photos' },
	{ prefix: '/tags', destination: 'go.tags', page: 'Tags' },
	{ prefix: '/tasks', destination: 'go.tasks', page: 'Tasks' },
	{ prefix: '/finance', destination: 'go.finance', page: 'Finance' },
	// The whole Vault surface is one door (DESIGN-PORTAL §4.4): Browse,
	// Values and Compare all read `Vault`, whatever their destination row.
	{ prefix: '/configs', destination: 'go.configs', page: 'Vault' },
	{ prefix: '/admin/users', destination: 'go.users', page: 'Users' }
];

/** Settings is an account-menu destination, not a rail door, so it has no
 *  destination row; its section label and page names are static here. */
const SETTINGS_PAGES: Record<string, string> = {
	profile: 'Profile',
	appearance: 'Appearance',
	editor: 'Editor',
	security: 'Security',
	scopes: 'Scopes'
};

function normalize(pathname: string): string {
	return pathname.replace(/\/+$/, '') || '/';
}

function sectionLabel(destinationId: string): string {
	const group = DESTINATION_GROUPS.find((g) => g.items.some((item) => item.id === destinationId));
	return group?.label ?? '';
}

function cleanChild(child: readonly string[] | undefined): string[] {
	return (child ?? []).map((part) => part.trim()).filter((part) => part !== '');
}

function takesChild(pathname: string): boolean {
	return CHILD_ROUTES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function settingsCrumb(pathname: string): string[] {
	const rest = pathname.slice('/settings'.length).replace(/^\/+/, '');
	if (rest === '') return ['Settings'];
	if (rest === 'themes/edit' || rest.startsWith('themes/edit/')) {
		return ['Settings', 'Theme editor'];
	}
	const page = SETTINGS_PAGES[rest];
	return page ? ['Settings', page] : ['Settings'];
}

/**
 * Map a pathname to the topbar trail. An empty array renders no crumb (the
 * shell keeps the brand mark below `lg`); an unknown route never invents one.
 */
export function topbarCrumb(pathname: string, child: readonly string[] = []): string[] {
	const path = normalize(pathname);
	if (path === '/') return ['Dashboard'];
	if (path === '/settings' || path.startsWith('/settings/')) return settingsCrumb(path);

	const route = ROUTES.filter(
		(candidate) => path === candidate.prefix || path.startsWith(`${candidate.prefix}/`)
	).sort((a, b) => b.prefix.length - a.prefix.length)[0];
	if (!route) return [];

	const section = sectionLabel(route.destination);
	const trail = section ? [section, route.page] : [route.page];
	if (takesChild(path)) trail.push(...cleanChild(child));
	return trail;
}
