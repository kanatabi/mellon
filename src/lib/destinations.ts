import {
	FileText,
	GitCompareArrows,
	House,
	Images,
	KeyRound,
	LayoutGrid,
	ListTodo,
	Tag,
	Users,
	Wallet
} from 'lucide-svelte';
import type { Command } from './commands.ts';
import { FINANCE_SCOPES } from './finance/scopes.ts';

/**
 * The destination table — ONE truth for the rail AND the palette.
 *
 * Before this module the rail owned `SCOPED_NAV` inline and the palette kept a
 * hand-copied route list in `commands.ts`; the copies drifted (the palette
 * offered Users at a dead `/settings/users`, and Vault/Compare/Users to
 * principals the rail correctly hid). The shell now derives BOTH views from
 * this table — the palette from the full filtered groups, the rail from the
 * same groups minus palette-only rows — so scope gates cannot disagree
 * because there is one gate.
 *
 * Rail E (DESIGN-PORTAL §4.1) is not the whole sitemap: Configs and Compare
 * stay in the palette and inside the Vault surface, and Vault's rail door is
 * the combined `/configs` while its palette row keeps `/configs/vault`.
 */
export interface Destination {
	/** Stable palette id (`go.*`); never derived from the href, so a route
	 *  move does not orphan recent-command habits. */
	id: string;
	/** Palette target. */
	href: string;
	/** Rail link when it differs from the palette target (Vault: rail
	 *  `/configs`, palette `/configs/vault`). Falls back to `href`. */
	railHref?: string;
	/** Show this door in the rail. Defaults to true; Configs and Compare are
	 *  palette/Vault internals, never rail slots (DESIGN-PORTAL §4.1). */
	rail?: boolean;
	icon: typeof House;
	label: string;
	/** Palette search text when the rail's label is terser than the door
	 *  (`Vault · edit values`). Falls back to `label`. */
	paletteTitle?: string;
	/** ANY-OF requirement for THIS row. The group gate (if any) still
	 *  applies; a group whose rows all fail is dropped. */
	scopes?: string[];
	hue: string;
	/** Display-only today (no sequence handler exists) — kept for the rows
	 *  that already advertise one. */
	shortcut?: string;
}

export interface DestinationGroup {
	label: string;
	/** The historical single-scope requirement. */
	scope?: string;
	/** ANY-OF requirement (the tasks trio). */
	scopes?: string[];
	items: Destination[];
}

export const DESTINATION_GROUPS: DestinationGroup[] = [
	// The DASHBOARD is the home (the widget-home round): every authenticated
	// user gets it — it renders widgets for whatever scopes they hold.
	// Order is DESIGN-PORTAL §4.1's rail order (Home, Content, Tools, Control
	// plane, Admin); the palette takes the same order so one table reads one
	// way in both consumers.
	{
		label: 'Home',
		items: [
			{
				id: 'go.dashboard',
				href: '/',
				icon: House,
				label: 'Home',
				// The rail door is Home; the palette's page directory calls the
				// same place by the name the page itself carries (DESIGN frame:
				// "Jump to a page…" lists Dashboard).
				paletteTitle: 'Dashboard',
				hue: 'var(--brand)',
				shortcut: 'g d'
			}
		]
	},
	{
		label: 'Content',
		scope: 'content:manage',
		items: [
			{
				id: 'go.posts',
				href: '/posts',
				icon: FileText,
				label: 'Posts',
				hue: 'var(--accent-blue)',
				shortcut: 'g p'
			},
			{
				id: 'go.photos',
				href: '/photos',
				icon: Images,
				label: 'Photos',
				hue: 'var(--accent-teal)'
			},
			{ id: 'go.tags', href: '/tags', icon: Tag, label: 'Tags', hue: 'var(--accent-slate)' }
		]
	},
	{
		label: 'Tools',
		items: [
			{
				id: 'go.tasks',
				href: '/tasks',
				icon: ListTodo,
				label: 'Tasks',
				hue: 'var(--accent-teal)',
				// any of the three grants opens the workspace door; the page's
				// own 403 stays the page's business (courtesy gate only).
				scopes: ['tasks:create', 'tasks:update', 'tasks:manage']
			},
			{
				id: 'go.finance',
				href: '/finance',
				icon: Wallet,
				label: 'Finance',
				hue: 'var(--accent-teal)',
				// ANY finance scope opens the app shell; the granular reads and
				// writes are enforced by lumen per route.
				scopes: [...FINANCE_SCOPES]
			}
		]
	},
	{
		label: 'Control plane',
		scope: 'secrets:admin',
		items: [
			{
				id: 'go.configs',
				href: '/configs',
				icon: LayoutGrid,
				label: 'Configs',
				// Vault internals: a palette door, not a rail slot.
				rail: false,
				hue: 'var(--accent-amber)'
			},
			{
				id: 'go.vault',
				href: '/configs/vault',
				railHref: '/configs',
				icon: KeyRound,
				label: 'Vault',
				// the one rail door for the whole Vault surface
				rail: true,
				paletteTitle: 'Vault · edit values',
				hue: 'var(--accent-amber)'
			},
			{
				id: 'go.compare',
				href: '/configs/compare',
				icon: GitCompareArrows,
				label: 'Compare',
				// Vault internals: a palette door, not a rail slot.
				rail: false,
				paletteTitle: 'Compare versions',
				hue: 'var(--accent-amber)'
			}
		]
	},
	{
		label: 'Admin',
		scope: 'users:manage',
		items: [
			{
				id: 'go.users',
				href: '/admin/users',
				icon: Users,
				label: 'Users',
				rail: true,
				paletteTitle: 'Users · roles & access',
				hue: 'var(--accent-teal)'
			}
		]
	}
];

/** Group visibility: no requirement = everyone; `scope` = that one scope;
 *  `scopes` = ANY of them (the tasks trio). */
export function groupHeld(group: DestinationGroup, held: (scope: string) => boolean): boolean {
	return group.scope !== undefined
		? held(group.scope)
		: group.scopes !== undefined
			? group.scopes.some(held)
			: true;
}

/** Row visibility inside a held group: no row requirement = everyone;
 *  `scopes` = ANY of them (finance's mixed read/write grants). */
export function itemHeld(item: Destination, held: (scope: string) => boolean): boolean {
	return item.scopes === undefined ? true : item.scopes.some(held);
}

/** The filtered table — the palette renders it, the rail derives from it.
 *  Groups are filtered first, then rows; a group with no visible row is
 *  dropped so neither consumer shows an empty section. */
export function visibleDestinationGroups(held: (scope: string) => boolean): DestinationGroup[] {
	return DESTINATION_GROUPS.filter((group) => groupHeld(group, held))
		.map((group) => ({ ...group, items: group.items.filter((item) => itemHeld(item, held)) }))
		.filter((group) => group.items.length > 0);
}

/** The rail's slice of the SAME filtered table: palette-only rows
 *  (`rail: false` — Configs, Compare) are removed after scope filtering.
 *  A group that loses every row is dropped, so the rail never shows an empty
 *  section; the palette still renders the full groups above. */
export function visibleRailGroups(held: (scope: string) => boolean): DestinationGroup[] {
	return visibleDestinationGroups(held)
		.map((group) => ({
			...group,
			items: group.items.filter((item) => item.rail !== false)
		}))
		.filter((group) => group.items.length > 0);
}

/** The palette's `go to` rows: one per visible destination, scope-gated by
 *  construction (the caller passes groups already filtered through `held`).
 *  Rows navigate to the PALETTE target (`href`) — the rail's `railHref` is a
 *  rail-only consolidation. Navigation is injected so this module stays pure
 *  (node-testable) — the shell passes `goto`, the test passes a spy. */
export function destinationCommands(
	groups: DestinationGroup[],
	navigate: (href: string) => void
): Command[] {
	return groups.flatMap((group) =>
		group.items.map((item) => ({
			id: item.id,
			title: item.paletteTitle ?? item.label,
			group: 'go to' as const,
			...(item.shortcut ? { shortcut: item.shortcut } : {}),
			run: () => navigate(item.href)
		}))
	);
}
