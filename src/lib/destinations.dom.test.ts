import { describe, expect, it } from 'vitest';
import {
	destinationCommands,
	visibleDestinationGroups,
	visibleRailGroups
} from './destinations.ts';
import { FINANCE_SCOPES } from './finance/scopes.ts';

const nav = () => {};

const heldOf = (scopes: string[]) => (scope: string) => scopes.includes(scope);

/** Everything, so the full table is exercised. */
const FULL_SCOPES = [
	'content:manage',
	'tasks:create',
	'finance:plan.read',
	'secrets:admin',
	'users:manage'
];

const ids = (groups: ReturnType<typeof visibleDestinationGroups>) =>
	groups.flatMap((g) => g.items.map((i) => i.id));
const hrefs = (groups: ReturnType<typeof visibleDestinationGroups>) =>
	groups.flatMap((g) => g.items.map((i) => i.href));
const railTargets = (groups: ReturnType<typeof visibleDestinationGroups>) =>
	groups.flatMap((g) => g.items.map((i) => i.railHref ?? i.href));

describe('the destination table (rail + palette, one truth)', () => {
	it('offers Tasks when ANY of the tasks trio is held, and never otherwise', () => {
		for (const scope of ['tasks:create', 'tasks:update', 'tasks:manage']) {
			const groups = visibleDestinationGroups(heldOf([scope]));
			expect(groups.some((g) => g.items.some((i) => i.href === '/tasks'))).toBe(true);
		}
		const none = visibleDestinationGroups(heldOf([]));
		expect(none.some((g) => g.items.some((i) => i.href === '/tasks'))).toBe(false);
	});

	it('offers Finance when ANY finance scope is held, and never otherwise', () => {
		for (const scope of FINANCE_SCOPES) {
			const groups = visibleDestinationGroups(heldOf([scope]));
			expect(groups.some((g) => g.items.some((i) => i.href === '/finance'))).toBe(true);
		}
		const none = visibleDestinationGroups(heldOf([]));
		expect(none.some((g) => g.items.some((i) => i.href === '/finance'))).toBe(false);
	});

	it('gates each Tools row independently (tasks and finance never bleed)', () => {
		const tasksOnly = visibleDestinationGroups(heldOf(['tasks:create']));
		expect(tasksOnly.flatMap((g) => g.items).map((i) => i.href)).toEqual(['/', '/tasks']);
		const financeOnly = visibleDestinationGroups(heldOf(['finance:plan.read']));
		expect(financeOnly.flatMap((g) => g.items).map((i) => i.href)).toEqual(['/', '/finance']);
		const neither = visibleDestinationGroups(heldOf(['content:manage']));
		expect(neither.some((g) => g.label === 'Tools')).toBe(false);
	});

	it('gates the control plane and admin groups on their scopes', () => {
		const none = visibleDestinationGroups(heldOf([]));
		expect(none.map((g) => g.label)).toEqual(['Home']);
		const editor = visibleDestinationGroups(heldOf(['content:manage']));
		expect(editor.map((g) => g.label)).toEqual(['Home', 'Content']);
		const admin = visibleDestinationGroups(heldOf(['secrets:admin', 'users:manage']));
		expect(admin.map((g) => g.label)).toEqual(['Home', 'Control plane', 'Admin']);
	});

	it('points Users at the real route (the old palette said /settings/users)', () => {
		const admin = visibleDestinationGroups(heldOf(['users:manage']));
		const users = admin.flatMap((g) => g.items).find((i) => i.id === 'go.users');
		expect(users?.href).toBe('/admin/users');
	});

	it('derives palette rows from the SAME filtered groups, ids unique', () => {
		const held = heldOf(['tasks:create', 'content:manage', 'secrets:admin', 'users:manage']);
		const rows = destinationCommands(visibleDestinationGroups(held), nav);
		const ids = rows.map((r) => r.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(rows.find((r) => r.id === 'go.tasks')?.title).toBe('Tasks');
		expect(rows.find((r) => r.id === 'go.vault')?.title).toBe('Vault · edit values');
		expect(rows.every((r) => r.group === 'go to')).toBe(true);
	});

	it('drops every scoped row for a scope-less account', () => {
		const rows = destinationCommands(visibleDestinationGroups(heldOf([])), nav);
		expect(rows.map((r) => r.id)).toEqual(['go.dashboard']);
	});

	it('keeps ONE table order for both consumers: Home, Content, Tools, Control plane, Admin', () => {
		const expected = ['Home', 'Content', 'Tools', 'Control plane', 'Admin'];
		expect(visibleDestinationGroups(heldOf(FULL_SCOPES)).map((g) => g.label)).toEqual(expected);
		expect(visibleRailGroups(heldOf(FULL_SCOPES)).map((g) => g.label)).toEqual(expected);
	});

	it('renders rail E: Home, Posts, Photos, Tags, Tasks, Finance, Vault, Users', () => {
		const rail = visibleRailGroups(heldOf(FULL_SCOPES));
		expect(ids(rail)).toEqual([
			'go.dashboard',
			'go.posts',
			'go.photos',
			'go.tags',
			'go.tasks',
			'go.finance',
			'go.vault',
			'go.users'
		]);
		// Configs and Compare are Vault internals, never rail slots.
		expect(ids(rail)).not.toContain('go.configs');
		expect(ids(rail)).not.toContain('go.compare');
	});

	it('keeps the palette complete: Configs, Vault and Compare all remain searchable', () => {
		const palette = visibleDestinationGroups(heldOf(FULL_SCOPES));
		expect(ids(palette)).toContain('go.configs');
		expect(ids(palette)).toContain('go.vault');
		expect(ids(palette)).toContain('go.compare');
		expect(hrefs(palette)).toContain('/configs');
		expect(hrefs(palette)).toContain('/configs/vault');
		expect(hrefs(palette)).toContain('/configs/compare');
	});

	it('splits Vault targets: rail `/configs`, palette `/configs/vault`', () => {
		const paletteVault = visibleDestinationGroups(heldOf(FULL_SCOPES))
			.flatMap((g) => g.items)
			.find((i) => i.id === 'go.vault');
		const railVault = visibleRailGroups(heldOf(FULL_SCOPES))
			.flatMap((g) => g.items)
			.find((i) => i.id === 'go.vault');
		expect(paletteVault?.href).toBe('/configs/vault');
		expect(railVault?.href).toBe('/configs/vault');
		expect(railVault?.railHref).toBe('/configs');
		expect(railTargets(visibleRailGroups(heldOf(FULL_SCOPES)))).toContain('/configs');
		expect(railTargets(visibleRailGroups(heldOf(FULL_SCOPES)))).not.toContain('/configs/vault');
	});

	it('scope-filters the rail too and never emits an empty group', () => {
		expect(visibleRailGroups(heldOf([])).map((g) => g.label)).toEqual(['Home']);

		const secretsOnly = visibleRailGroups(heldOf(['secrets:admin']));
		expect(secretsOnly.map((g) => g.label)).toEqual(['Home', 'Control plane']);
		// the Control plane survives with its ONE rail door — the palette-only
		// Configs/Compare rows were removed without leaving an empty shell
		expect(ids(secretsOnly)).toEqual(['go.dashboard', 'go.vault']);

		expect(visibleRailGroups(heldOf(['users:manage'])).map((g) => g.label)).toEqual([
			'Home',
			'Admin'
		]);
		expect(visibleRailGroups(heldOf(['content:manage'])).map((g) => g.label)).toEqual([
			'Home',
			'Content'
		]);
	});
});
