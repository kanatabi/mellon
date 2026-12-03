// The registry seam after the tasks + needs-you rounds: the any-of
// scope form, the 2-up default span rhythm (DESIGN-PORTAL §9), and the
// three content widgets untouched (single scope). `widgetHeld` is the
// ONE mount-gate rule the layout store, canvas and picker share —
// pinned here directly.
import { describe, expect, it } from 'vitest';
import { WIDGETS, widgetFor, widgetHeld } from './registry.ts';
import { cardBodyHeightPx } from '../layout.ts';
import { needsYouBodyHeightPx } from './needs-you/rows.ts';

const tasks = widgetFor('tasks')!;
const needsYou = widgetFor('needs-you')!;

describe('the widget registry — the tasks entry + the any-of gate', () => {
	it('registers Tasks with the tasks trio, the /tasks door and a sensible span', () => {
		expect(tasks.title).toBe('Tasks');
		expect(tasks.description).toContain('due');
		expect(tasks.href).toBe('/tasks');
		expect(tasks.scopes).toEqual(['tasks:create', 'tasks:update', 'tasks:manage']);
		expect(tasks.scope).toBeUndefined();
		expect(tasks.defaultSpan).toEqual({ col: 12, row: 5 });
		expect(tasks.minSpan).toEqual({ col: 2, row: 2 });
		expect(tasks.icon).toBeTruthy();
	});

	it('the any-of gate: ANY of the trio mounts it, none denies it', () => {
		for (const scope of tasks.scopes!) {
			expect(widgetHeld(tasks, (held) => held === scope)).toBe(true);
		}
		expect(widgetHeld(tasks, () => false)).toBe(false);
	});

	it('the existing three keep their single-scope semantics (no regression)', () => {
		const existing = WIDGETS.filter((w) => w.id !== 'tasks' && w.id !== 'needs-you');
		expect(existing.map((w) => w.id)).toEqual(['recent-posts', 'recent-photos', 'recent-tags']);
		for (const w of existing) {
			expect(w.scope).toBe('content:manage');
			expect(w.scopes).toBeUndefined();
			expect(widgetHeld(w, (held) => held === 'content:manage')).toBe(true);
			expect(widgetHeld(w, () => false)).toBe(false);
		}
	});

	it('neither requirement = any authenticated user; scopes wins when both are set', () => {
		const open: typeof tasks = {
			id: 'synthetic',
			title: 'Synthetic',
			description: '',
			defaultSpan: { col: 2, row: 2 },
			minSpan: { col: 2, row: 2 },
			body: tasks.body
		};
		expect(widgetHeld(open, () => false)).toBe(true);
		// scopes is the any-of authority — the single scope is not consulted
		expect(
			widgetHeld({ ...tasks, scope: 'content:manage' }, (held) => held === 'tasks:update')
		).toBe(true);
	});

	it('ids are unique', () => {
		expect(new Set(WIDGETS.map((w) => w.id)).size).toBe(WIDGETS.length);
	});
});

describe('the Needs-you entry (the data probe round)', () => {
	it('leads the registry — it seeds first and lands full width above the desks', () => {
		expect(WIDGETS[0].id).toBe('needs-you');
		expect(needsYou.title).toBe('Needs you');
		expect(needsYou.href).toBeUndefined(); // the rows ARE the doors
		expect(needsYou.defaultSpan).toEqual({ col: 24, row: 3 });
		expect(needsYou.minSpan).toEqual({ col: 12, row: 3 });
		expect(needsYou.icon).toBeTruthy();
	});

	it('mounts on ANY of the three scope families — content, tasks or secrets', () => {
		const families = [
			['content:manage'],
			['tasks:create'],
			['tasks:update'],
			['tasks:manage'],
			['secrets:admin']
		];
		for (const scopes of families) {
			expect(widgetHeld(needsYou, (held) => scopes.includes(held))).toBe(true);
		}
		expect(needsYou.scope).toBeUndefined();
		expect(widgetHeld(needsYou, () => false)).toBe(false);
	});

	it('sets the 2-up default rhythm: Needs-you full width, every desk at half', () => {
		const desks = WIDGETS.filter((w) => w.id !== 'needs-you');
		expect(desks.map((w) => w.defaultSpan.col)).toEqual([12, 12, 12, 12]);
		expect(needsYou.defaultSpan.col).toBe(24);
	});

	it('the default span hugs the three signals: badge + three rows fit, no stranded row', () => {
		const span = needsYou.defaultSpan.row;
		expect(span).toBe(3);
		expect(needsYouBodyHeightPx(3)).toBeLessThanOrEqual(cardBodyHeightPx(span));
		// a two-row body keeps the same footprint but no longer strands
		// a second full row of dead air
		expect(needsYouBodyHeightPx(2)).toBeLessThan(needsYouBodyHeightPx(3));
	});
});
