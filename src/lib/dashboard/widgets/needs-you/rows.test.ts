// The Needs-you derivations (the data probe, 2026-12-03): every row the
// card can render must come from a real wire signal. The headline pin is
// the NO-FAKE-DRIFT rule — the mock's `v12 → v14` deployed-vs-head meta
// has no signal on lumen's §9 surface, so a clean estate renders NO
// config row at all, never a synthesized version story.
import { describe, expect, it } from 'vitest';
import {
	configNeed,
	dueMeta,
	NEED_BADGE_HEIGHT_PX,
	NEED_ROW_HEIGHT_PX,
	needsYouBodyHeightPx,
	overdueNeed
} from './rows.ts';
import { cardBodyHeightPx } from '#lib/dashboard/layout.ts';
import type { EstateRow, TaskItem, TaskStats } from '#lib/api/types.ts';

function task(o: Partial<TaskItem> = {}): TaskItem {
	return {
		id: 't1',
		projectId: 'p1',
		projectName: 'Home',
		creatorId: 'u1',
		creatorName: 'admin',
		assignedTo: 'u1',
		assigneeName: 'admin',
		title: 'Invoice reconciliation',
		notes: '',
		priority: 'high',
		dueAt: null,
		done: false,
		doneAt: null,
		createdAt: '2026-11-20T10:00:00Z',
		updatedAt: '2026-11-20T10:00:00Z',
		commentCount: 0,
		subtaskCount: 0,
		subtaskDone: 0,
		...o
	};
}

/** A local instant `days` from today at noon — day-math that survives
 * any test-runner timezone. */
function localNoon(days: number): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	d.setHours(12, 0, 0, 0);
	return d.toISOString();
}

const stats = (overdue: number): TaskStats => ({
	open: 5,
	dueToday: 2,
	completedWeek: 7,
	overdue
});

const row = (o: Partial<EstateRow> = {}): EstateRow => ({
	app: 'lumen',
	env: 'production',
	version: 14,
	pinnedVersion: null,
	keys: 14,
	emptyKeys: 0,
	...o
});

describe("overdueNeed — lumen's count plus the same workspace's row", () => {
	it('stays silent when lumen says nothing is overdue', () => {
		expect(overdueNeed([task({ dueAt: localNoon(-2) })], stats(0))).toBeNull();
	});

	it('pairs the count with the first overdue row of the view', () => {
		const need = overdueNeed(
			[
				task({ id: 'a', dueAt: localNoon(1) }),
				task({ id: 'b', dueAt: localNoon(-2) }),
				task({ id: 'c', dueAt: localNoon(-5) })
			],
			stats(2)
		)!;
		expect(need.count).toBe(2);
		expect(need.title).toBe('Invoice reconciliation'); // task b, the first in list order
		expect(need.dueAt).toBeTruthy();
	});

	it('counts only OPEN work past its local day — the isOverdue rule', () => {
		const need = overdueNeed(
			[task({ done: true, doneAt: '2026-11-20T10:00:00Z', dueAt: localNoon(-2) })],
			stats(1)
		)!;
		// lumen's count is the truth; the done row is not the named example
		expect(need.count).toBe(1);
		expect(need.title).toBe('');
		expect(need.dueAt).toBeNull();
	});
});

describe('configNeed — only the two real signals, never a deployed-vs-head story', () => {
	it('renders the pin-vs-head lock when pin trails the head', () => {
		const need = configNeed([row({ version: 14, pinnedVersion: 13 })])!;
		expect(need.kind).toBe('pin');
		expect(need.app).toBe('lumen');
		expect(need.env).toBe('production');
		expect(need.pinnedVersion).toBe(13);
		expect(need.version).toBe(14);
	});

	it('a pin AT head is operator intent, not a row', () => {
		expect(configNeed([row({ version: 14, pinnedVersion: 14 })])).toBeNull();
	});

	it('renders key-shape drift against the widest sibling env', () => {
		const need = configNeed([
			row({ env: 'production', keys: 14 }),
			row({ env: 'staging', keys: 11 })
		])!;
		expect(need.kind).toBe('shape');
		expect(need.env).toBe('staging');
		expect(need.keys).toBe(11);
		expect(need.appMax).toBe(14);
	});

	it('a clean estate renders NO row — the mock’s v12 → v14 drift is not observable', () => {
		expect(
			configNeed([
				row({ env: 'production', keys: 14 }),
				row({ env: 'staging', keys: 14 }),
				row({ env: 'dev', keys: 14 })
			])
		).toBeNull();
	});

	it('scans apps alphabetically and envs in the estate’s ranked order', () => {
		const need = configNeed([
			row({ app: 'zeta', env: 'dev', keys: 3 }),
			row({ app: 'alpha', env: 'shared', keys: 10 }),
			row({ app: 'alpha', env: 'production', keys: 14 }),
			row({ app: 'alpha', env: 'staging', keys: 14 }),
			row({ app: 'alpha', env: 'dev', keys: 14 })
		])!;
		expect(need.app).toBe('alpha'); // alpha beats zeta regardless of row order
		expect(need.kind).toBe('shape');
		expect(need.env).toBe('shared'); // ranked first among alpha's drifted envs
		expect(need.keys).toBe(10);
		expect(need.appMax).toBe(14);
	});

	it('a pin row outranks a shape row within the same app', () => {
		const need = configNeed([
			row({ env: 'staging', keys: 9 }),
			row({ env: 'production', version: 15, pinnedVersion: 12 })
		])!;
		expect(need.kind).toBe('pin');
		expect(need.env).toBe('production');
	});
});

describe('dueMeta — the overdue row’s right-hand date', () => {
	it('reads `due 28 Nov`, day-first, no year in the same year', () => {
		const now = new Date(2026, 11, 3, 9, 0, 0).getTime();
		expect(dueMeta(new Date(2026, 10, 28, 12, 0, 0).toISOString(), now)).toBe('due 28 Nov');
	});

	it('carries the year only when it differs from the reader’s', () => {
		const now = new Date(2026, 11, 3, 9, 0, 0).getTime();
		expect(dueMeta(new Date(2025, 10, 28, 12, 0, 0).toISOString(), now)).toBe('due 28 Nov 2025');
	});

	it('hides when the wire has no due instant — never invents a date', () => {
		expect(dueMeta(null)).toBe('');
	});
});

describe('the card fit — the four-row span must hold the badge plus every 44px row', () => {
	it('measures the body at the same 44px rows and 16px badge it renders', () => {
		expect(NEED_ROW_HEIGHT_PX).toBe(44);
		expect(NEED_BADGE_HEIGHT_PX).toBe(16);
		expect(needsYouBodyHeightPx(0)).toBe(0); // empty state: no badge
		expect(needsYouBodyHeightPx(1)).toBe(NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX);
		expect(needsYouBodyHeightPx(3)).toBe(3 * NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX);
	});

	it('a full three-row body fits the default four-row card without scrolling', () => {
		const body = needsYouBodyHeightPx(3);
		const available = cardBodyHeightPx(4);
		expect(body).toBe(148);
		expect(available).toBe(158);
		expect(body).toBeLessThanOrEqual(available); // no clipping / no scrollbar
	});

	it('the old three-row span could not hold 44px rows — hence the four-row default', () => {
		const content = needsYouBodyHeightPx(3);
		expect(cardBodyHeightPx(3)).toBe(98);
		expect(content).toBeGreaterThan(cardBodyHeightPx(3)); // 148 > 98: clipped
		expect(cardBodyHeightPx(4) - content).toBe(10); // four rows: 10px breathing room
	});
});
