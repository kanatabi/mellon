import { DESTINATION_GROUPS } from './destinations.ts';

/**
 * The topbar's page context (owner QA call 2026-12-03, frames are the truth):
 * the desktop left zone names where you are, exactly as the exports do:
 *
 *   `/photos`          → Content / Photos
 *   `/tasks`           → Tasks / Family   (selected project)
 *   `/finance`         → Finance / Family (selected workspace)
 *   `/configs`         → Vault
 *   `/configs/vault`   → Vault            (the in-page crumb owns app/env)
 *   `/configs/compare` → Vault / lumen / production
 *   `/`                → Dashboard
 *
 * There is NO `Tools /` or `Control plane /` prefix: those are rail group
 * labels, not topbar copy. Content and Admin keep the section the frames show;
 * Settings keeps `Settings / <page>`.
 *
 * The trail is CONTEXT, not a second h1: no page title is repeated and no
 * router is re-derived. `current` marks the segment that IS the page (it
 * carries `aria-current="page"` and the ink emphasis); trailing context
 * (project, workspace, app/env) stays muted.
 */
const CHILD_ROUTES = ['/tasks', '/finance', '/configs/compare'] as const;

export interface CrumbSegment {
	label: string;
	/** The page itself — ink emphasis + `aria-current="page"`. */
	current: boolean;
}

interface CrumbRoute {
	/** Longest-prefix match against the pathname. */
	prefix: string;
	/** Destination id whose GROUP names the section, when the frame shows one. */
	section?: string;
	/** The trail's page label — the frames' crumb, not the in-page title. */
	page: string;
}

const ROUTES: CrumbRoute[] = [
	{ prefix: '/posts', section: 'go.posts', page: 'Posts' },
	{ prefix: '/photos', section: 'go.photos', page: 'Photos' },
	{ prefix: '/tags', section: 'go.tags', page: 'Tags' },
	// Tasks and Finance are page-first trails in the frames: no section slug.
	{ prefix: '/tasks', page: 'Tasks' },
	{ prefix: '/finance', page: 'Finance' },
	{ prefix: '/admin/users', section: 'go.users', page: 'Users' }
];

/** Settings is an account-menu destination, not a rail door; its section and
 *  page names are static here (the frames show `Settings / Profile`). */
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

function sectionLabel(destinationId: string | undefined): string {
	if (!destinationId) return '';
	const group = DESTINATION_GROUPS.find((g) => g.items.some((item) => item.id === destinationId));
	return group?.label ?? '';
}

function cleanChild(child: readonly string[] | undefined): string[] {
	return (child ?? []).map((part) => part.trim()).filter((part) => part !== '');
}

function takesChild(pathname: string): boolean {
	return CHILD_ROUTES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function under(pathname: string, prefix: string): boolean {
	return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function settingsCrumb(pathname: string): CrumbSegment[] {
	const rest = pathname.slice('/settings'.length).replace(/^\/+/, '');
	if (rest === '') return [{ label: 'Settings', current: true }];
	if (rest === 'themes/edit' || rest.startsWith('themes/edit/')) {
		return [
			{ label: 'Settings', current: false },
			{ label: 'Theme editor', current: true }
		];
	}
	const page = SETTINGS_PAGES[rest];
	return page
		? [
				{ label: 'Settings', current: false },
				{ label: page, current: true }
			]
		: [{ label: 'Settings', current: true }];
}

/**
 * Map a pathname to the topbar trail. An empty array renders no crumb (the
 * shell keeps the brand mark below `lg`); an unknown route never invents one.
 */
export function topbarCrumb(pathname: string, child: readonly string[] = []): CrumbSegment[] {
	const path = normalize(pathname);
	if (path === '/') return [{ label: 'Dashboard', current: true }];
	if (under(path, '/settings')) return settingsCrumb(path);

	// The Vault surface is one door. Browse and Values keep the topbar to
	// `Vault`; their path lives in the page (Browse's filter / Values' crumb).
	// Compare puts the whole trail in the topbar and carries no in-page crumb.
	if (under(path, '/configs/compare')) {
		const trail: CrumbSegment[] = [{ label: 'Vault', current: true }];
		trail.push(...cleanChild(child).map((label) => ({ label, current: false })));
		return trail;
	}
	if (under(path, '/configs')) return [{ label: 'Vault', current: true }];

	const route = ROUTES.filter((candidate) => under(path, candidate.prefix)).sort(
		(a, b) => b.prefix.length - a.prefix.length
	)[0];
	if (!route) return [];

	const section = sectionLabel(route.section);
	const trail: CrumbSegment[] = section
		? [
				{ label: section, current: false },
				{ label: route.page, current: true }
			]
		: [{ label: route.page, current: true }];
	if (takesChild(path)) {
		trail.push(...cleanChild(child).map((label) => ({ label, current: false })));
	}
	return trail;
}
