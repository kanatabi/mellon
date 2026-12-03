// The topbar trail against the frames (owner QA call 2026-12-03): the
// destination table's GROUP label plus the route's page label, with a child
// only where a page publishes real state. No fake labels, no second source.
import { describe, expect, it } from 'vitest';
import { topbarCrumb } from './topbar-crumb.ts';

describe('the topbar crumb mapping', () => {
	it('names the dashboard alone (the frame has no section slug)', () => {
		expect(topbarCrumb('/')).toEqual(['Dashboard']);
	});

	it('maps the Content desk from the destination table', () => {
		expect(topbarCrumb('/posts')).toEqual(['Content', 'Posts']);
		expect(topbarCrumb('/posts/new')).toEqual(['Content', 'Posts']);
		expect(topbarCrumb('/posts/a-slug/view')).toEqual(['Content', 'Posts']);
		expect(topbarCrumb('/photos')).toEqual(['Content', 'Photos']);
		expect(topbarCrumb('/photos/photo-1')).toEqual(['Content', 'Photos']);
		expect(topbarCrumb('/tags')).toEqual(['Content', 'Tags']);
	});

	it('maps Tools, Control plane and Admin from the same table', () => {
		expect(topbarCrumb('/tasks')).toEqual(['Tools', 'Tasks']);
		expect(topbarCrumb('/finance')).toEqual(['Tools', 'Finance']);
		expect(topbarCrumb('/configs')).toEqual(['Control plane', 'Vault']);
		expect(topbarCrumb('/admin/users')).toEqual(['Admin', 'Users']);
	});

	it('treats the whole Vault surface as one door', () => {
		expect(topbarCrumb('/configs/vault')).toEqual(['Control plane', 'Vault']);
		expect(topbarCrumb('/configs/compare')).toEqual(['Control plane', 'Vault']);
	});

	it('appends page-owned children only on the routes that carry them', () => {
		expect(topbarCrumb('/tasks', ['Family'])).toEqual(['Tools', 'Tasks', 'Family']);
		expect(topbarCrumb('/finance', ['Family'])).toEqual(['Tools', 'Finance', 'Family']);
		expect(topbarCrumb('/configs/vault', ['lumen', 'production'])).toEqual([
			'Control plane',
			'Vault',
			'lumen',
			'production'
		]);
		expect(topbarCrumb('/configs/compare', ['lumen', 'production'])).toEqual([
			'Control plane',
			'Vault',
			'lumen',
			'production'
		]);
	});

	it('never lets a stale child leak onto another route', () => {
		expect(topbarCrumb('/photos', ['Family'])).toEqual(['Content', 'Photos']);
		expect(topbarCrumb('/configs', ['lumen', 'production'])).toEqual(['Control plane', 'Vault']);
		expect(topbarCrumb('/', ['Family'])).toEqual(['Dashboard']);
	});

	it('drops empty child labels instead of painting blanks', () => {
		expect(topbarCrumb('/tasks', ['', '  '])).toEqual(['Tools', 'Tasks']);
		expect(topbarCrumb('/configs/vault', ['lumen', ''])).toEqual([
			'Control plane',
			'Vault',
			'lumen'
		]);
	});

	it('maps the Settings account pages', () => {
		expect(topbarCrumb('/settings')).toEqual(['Settings']);
		expect(topbarCrumb('/settings/profile')).toEqual(['Settings', 'Profile']);
		expect(topbarCrumb('/settings/appearance')).toEqual(['Settings', 'Appearance']);
		expect(topbarCrumb('/settings/editor')).toEqual(['Settings', 'Editor']);
		expect(topbarCrumb('/settings/security')).toEqual(['Settings', 'Security']);
		expect(topbarCrumb('/settings/scopes')).toEqual(['Settings', 'Scopes']);
		expect(topbarCrumb('/settings/themes/edit/abc')).toEqual(['Settings', 'Theme editor']);
	});

	it('invents nothing for an unknown route', () => {
		expect(topbarCrumb('/nowhere')).toEqual([]);
		expect(topbarCrumb('/settings/unknown')).toEqual(['Settings']);
	});
});
