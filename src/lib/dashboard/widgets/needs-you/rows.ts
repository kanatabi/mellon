/**
 * The Needs-you derivations — pure and node-tested (the data probe,
 * 2026-12-03). Every row the Home card can honestly render comes from a
 * call the portal already makes: the draft count from one `listPosts`
 * page's `total`, the overdue row from the SAME `view=today` workspace
 * the Tasks widget reads, the config row from `estateSummary()`.
 *
 * The mock's third meta — `v12 → v14`, a deployed-vs-head version — has
 * NO wire signal: lumen's §9 surface carries head, pin and key counts
 * only, so this module never synthesizes one. Pin-vs-head (an operator
 * lock trailing the head) and key-shape drift (an env trailing the
 * widest sibling of its app) are the two real signals; neither true =
 * no row, because silence is the honest output.
 */
import { isOverdue } from '#lib/tasks/dates.ts';
import { orderEnvs } from '#lib/secrets-diff.ts';
import type { EstateRow, TaskItem, TaskStats } from '#lib/api/types.ts';

/** The card's vertical rhythm, mirrored by the body's inline heights so
 *  the fit test measures the same numbers the browser lays out. Rows are
 *  44px — the touch floor the frame's phone rows use — and the badge line
 *  is 16px. Three rows plus the badge is 148px, which fits the 158px body
 *  a 4-row card offers under the shared shell chrome (the 3-row span only
 *  leaves 98px, so the default span is 4; stored spans still win). */
export const NEED_ROW_HEIGHT_PX = 44;
export const NEED_BADGE_HEIGHT_PX = 16;

/** The body content height for `rows` signals (badge included once any
 *  row exists). The fit contract: <= cardBodyHeightPx(4) at the default
 *  span, so three rows render without scrolling. */
export function needsYouBodyHeightPx(rows: number): number {
	return rows <= 0 ? 0 : rows * NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX;
}

/** The overdue row: lumen's own count (`stats.overdue`, computed in the
 * caller's zone) plus the first overdue task of the SAME `view=today`
 * workspace — lumen's My day is "due today + open overdue", so the row
 * is always in that list. A count without a row (defensive) still
 * renders: the count is lumen's truth, the title is garnish. */
export interface OverdueNeed {
	count: number;
	title: string;
	dueAt: string | null;
}

export function overdueNeed(tasks: TaskItem[], stats: TaskStats): OverdueNeed | null {
	if (stats.overdue <= 0) return null;
	const first = tasks.find((t) => isOverdue(t)) ?? null;
	return { count: stats.overdue, title: first?.title ?? '', dueAt: first?.dueAt ?? null };
}

/** The ONE config row the estate honestly offers. Pin rows first (the
 * rarer, operator-made signal), then shape rows; apps alphabetical, envs
 * in the estate's ranked order — the same reading order as the
 * `/configs` matrix, so the card and the matrix name the same cell. */
export interface ConfigNeed {
	kind: 'pin' | 'shape';
	app: string;
	env: string;
	/** Pin rows: the recorded pin and the head it trails. */
	pinnedVersion: number;
	version: number;
	/** Shape rows: this env's key count against the widest sibling. */
	keys: number;
	appMax: number;
}

export function configNeed(rows: EstateRow[]): ConfigNeed | null {
	const apps = [...new Set(rows.map((r) => r.app))].sort((a, b) => a.localeCompare(b));
	for (const app of apps) {
		const appRows = rows.filter((r) => r.app === app);
		const appMax = Math.max(0, ...appRows.map((r) => r.keys));
		for (const env of orderEnvs(appRows.map((r) => r.env))) {
			const r = appRows.find((x) => x.env === env)!;
			if (r.pinnedVersion !== null && r.pinnedVersion !== r.version) {
				return {
					kind: 'pin',
					app,
					env: r.env,
					pinnedVersion: r.pinnedVersion,
					version: r.version,
					keys: r.keys,
					appMax
				};
			}
		}
		for (const env of orderEnvs(appRows.map((r) => r.env))) {
			const r = appRows.find((x) => x.env === env)!;
			if (r.keys < appMax) {
				return {
					kind: 'shape',
					app,
					env: r.env,
					pinnedVersion: r.pinnedVersion ?? 0,
					version: r.version,
					keys: r.keys,
					appMax
				};
			}
		}
	}
	return null;
}

/** The overdue row's meta: `due 28 Nov` — the year appears only when it
 * differs from the reader's, the same grammar `dueLabel` uses for far
 * dates. An overdue row without a due instant (defensive: isOverdue
 * requires one) hides the meta rather than inventing a date. */
export function dueMeta(iso: string | null, now: number = Date.now()): string {
	if (!iso) return '';
	const due = new Date(iso);
	if (Number.isNaN(due.getTime())) return '';
	const sameYear = due.getFullYear() === new Date(now).getFullYear();
	return `due ${due.toLocaleDateString('en-GB', {
		month: 'short',
		day: 'numeric',
		...(sameYear ? {} : { year: 'numeric' })
	})}`;
}
