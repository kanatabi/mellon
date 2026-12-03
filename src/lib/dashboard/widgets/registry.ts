import type { Component } from 'svelte';
import { FileText, Images, ListChecks, ListTodo, Tag } from 'lucide-svelte';

/**
 * The widget registry — the plugin seam of the dashboard home (the RBAC
 * round's app-center direction). EVERY widget is a prebuilt card body that
 * plugs in with ONE folder + ONE entry: the dashboard's layout store, grid,
 * drag/resize and persistence all read this registry and nothing else.
 *
 * `scope` gates the widget at MOUNT — an unheld scope means the body never
 * mounts and its data calls never fire (lumen's truth over the browser's
 * memory). `scopes` is the ANY-OF form for multi-scope apps (the tasks
 * trio): held when the principal holds at least one. Both absent = any
 * authenticated user. When both are set, `scopes` wins.
 *
 * Future widgets (home monitoring, budget summaries) land as one folder +
 * one entry here; user-defined widgets would be GENERIC KINDS (iframe /
 * link / notes bodies with user config), never runtime-compiled Svelte.
 */
export interface WidgetDef {
	id: string;
	title: string;
	description: string;
	/** The "see all" door — the desk this widget summarizes. */
	href?: string;
	/** The single required scope. */
	scope?: string;
	/** ANY-OF scopes (multi-scope apps); takes precedence over `scope`. */
	scopes?: string[];
	defaultSpan: { col: number; row: number };
	minSpan: { col: number; row: number };
	/** The picker's STATIC preview icon (no fetches — the real body never
	 *  mounts in the panel). */
	icon?: typeof import('lucide-svelte').FileText;
	/** The card's inner component — self-contained, fetches its own data.
	 *  `preview` renders the REAL structure with placeholder content and
	 *  never fetches (the picker's rows — the contract: every body
	 *  honors it). */
	body: Component<{ preview?: boolean }>;
}

import NeedsYouBody from './needs-you/body.svelte';
import RecentPostsBody from './recent-posts/body.svelte';
import RecentPhotosBody from './recent-photos/body.svelte';
import RecentTagsBody from './recent-tags/body.svelte';
import TasksBody from './tasks/body.svelte';

/**
 * The ONE mount-gate rule, shared by the layout store, the canvas and the
 * picker: `scopes` is any-of, `scope` is the single requirement, neither
 * means any authenticated user. Callers pass their per-principal `held`.
 */
export function widgetHeld(def: WidgetDef, held: (scope: string) => boolean): boolean {
	if (def.scopes?.length) return def.scopes.some(held);
	return def.scope !== undefined ? held(def.scope) : true;
}

/**
 * The default spans set the Home rhythm (DESIGN-PORTAL §9): Needs-you
 * full width above everything, the desk widgets at half width — a 2-up
 * grid at every md+ viewport (1024 reads 2×2, 1440 two readable
 * columns, never four cramped quarters). Stored layouts win over these
 * defaults; they only seed a first run and size a picker re-add.
 */
export const WIDGETS: WidgetDef[] = [
	{
		id: 'needs-you',
		title: 'Needs you',
		description: 'drafts, overdue tasks and config drift, one row each',
		// No href on purpose: the rows ARE the doors (/posts, /tasks,
		// /configs) — a single "see all" would invent one truth.
		// ANY-OF across the three families (the data probe): the card
		// mounts for whoever holds at least one; each row fetches only
		// under its own scope.
		scopes: ['content:manage', 'tasks:create', 'tasks:update', 'tasks:manage', 'secrets:admin'],
		// Four rows is the tightest span that holds three 44px rows plus
		// the badge line under the shared card chrome (3-row span = 98px
		// body, 4-row = 158px; content = 148px). Stored taller/shorter
		// spans still win — reconcile never rewrites a stored entry.
		defaultSpan: { col: 24, row: 4 },
		minSpan: { col: 12, row: 3 },
		icon: ListChecks,
		body: NeedsYouBody
	},
	{
		id: 'recent-posts',
		title: 'Recent posts',
		description: 'the freshest posts, newest first',
		href: '/posts',
		scope: 'content:manage',
		defaultSpan: { col: 12, row: 6 },
		minSpan: { col: 2, row: 2 },
		icon: FileText,
		body: RecentPostsBody
	},
	{
		id: 'recent-photos',
		title: 'Recent photos',
		description: 'the latest additions to the library',
		href: '/photos',
		scope: 'content:manage',
		defaultSpan: { col: 12, row: 6 },
		minSpan: { col: 2, row: 2 },
		icon: Images,
		body: RecentPhotosBody
	},
	{
		id: 'recent-tags',
		title: 'Newest tags',
		description: "the tag desk's newest vocabulary",
		href: '/tags',
		scope: 'content:manage',
		defaultSpan: { col: 12, row: 6 },
		minSpan: { col: 2, row: 2 },
		icon: Tag,
		body: RecentTagsBody
	},
	{
		id: 'tasks',
		title: 'Tasks',
		description: 'what is due, at a glance',
		href: '/tasks',
		// the tasks app's three scopes are GRANULAR: any one opens the desk
		// (and this widget), the same any-of rule the nav section uses.
		scopes: ['tasks:create', 'tasks:update', 'tasks:manage'],
		defaultSpan: { col: 12, row: 5 },
		minSpan: { col: 2, row: 2 },
		icon: ListTodo,
		body: TasksBody
	}
];

export function widgetFor(id: string): WidgetDef | undefined {
	return WIDGETS.find((w) => w.id === id);
}
