// The topbar trail against the frames (owner QA call 2026-12-03): exact
// strings, no `Tools /` or `Control plane /` prefixes, and `current` on the
// segment that IS the page (never automatically on the tail).
import { describe, expect, it } from 'vitest';
import { topbarCrumb, type CrumbSegment } from './topbar-crumb.ts';

const labels = (segments: CrumbSegment[]) => segments.map((segment) => segment.label);
const current = (segments: CrumbSegment[]) =>
	segments.filter((segment) => segment.current).map((segment) => segment.label);

describe('the topbar crumb mapping', () => {
	it('names the dashboard alone and marks it current', () => {
		const trail = topbarCrumb('/');
		expect(labels(trail)).toEqual(['Dashboard']);
		expect(current(trail)).toEqual(['Dashboard']);
	});

	it('keeps the Content section the frames show', () => {
		expect(labels(topbarCrumb('/posts'))).toEqual(['Content', 'Posts']);
		expect(labels(topbarCrumb('/posts/new'))).toEqual(['Content', 'Posts']);
		expect(labels(topbarCrumb('/posts/a-slug/diff'))).toEqual(['Content', 'Posts']);
		expect(labels(topbarCrumb('/photos'))).toEqual(['Content', 'Photos']);
		expect(labels(topbarCrumb('/photos/photo-1'))).toEqual(['Content', 'Photos']);
		expect(labels(topbarCrumb('/tags'))).toEqual(['Content', 'Tags']);
	});

	it('marks the page, not the section, and not the tail context', () => {
		const photos = topbarCrumb('/photos');
		expect(photos).toEqual([
			{ label: 'Content', current: false },
			{ label: 'Photos', current: true }
		]);
		const tasks = topbarCrumb('/tasks', ['Family']);
		expect(tasks).toEqual([
			{ label: 'Tasks', current: true },
			{ label: 'Family', current: false }
		]);
		const vault = topbarCrumb('/configs/compare', ['lumen', 'production']);
		expect(vault).toEqual([
			{ label: 'Vault', current: true },
			{ label: 'lumen', current: false },
			{ label: 'production', current: false }
		]);
	});

	it('drops the rail-group prefixes the frames do not show', () => {
		expect(labels(topbarCrumb('/tasks', ['Family']))).toEqual(['Tasks', 'Family']);
		expect(labels(topbarCrumb('/finance', ['Family']))).toEqual(['Finance', 'Family']);
		expect(labels(topbarCrumb('/configs'))).toEqual(['Vault']);
		expect(labels(topbarCrumb('/configs/vault'))).toEqual(['Vault']);
		for (const trail of [
			topbarCrumb('/tasks'),
			topbarCrumb('/finance'),
			topbarCrumb('/configs'),
			topbarCrumb('/configs/vault')
		]) {
			expect(labels(trail)).not.toContain('Tools');
			expect(labels(trail)).not.toContain('Control plane');
		}
	});

	it('keeps the Admin and Settings sections', () => {
		expect(labels(topbarCrumb('/admin/users'))).toEqual(['Admin', 'Users']);
		expect(labels(topbarCrumb('/settings'))).toEqual(['Settings']);
		expect(labels(topbarCrumb('/settings/profile'))).toEqual(['Settings', 'Profile']);
		expect(labels(topbarCrumb('/settings/appearance'))).toEqual(['Settings', 'Appearance']);
		expect(labels(topbarCrumb('/settings/editor'))).toEqual(['Settings', 'Editor']);
		expect(labels(topbarCrumb('/settings/security'))).toEqual(['Settings', 'Security']);
		expect(labels(topbarCrumb('/settings/scopes'))).toEqual(['Settings', 'Scopes']);
		expect(labels(topbarCrumb('/settings/themes/edit/abc'))).toEqual(['Settings', 'Theme editor']);
	});

	it('appends app/env only on Compare, where the topbar owns the trail', () => {
		expect(labels(topbarCrumb('/configs/compare', ['lumen', 'production']))).toEqual([
			'Vault',
			'lumen',
			'production'
		]);
		// Values keeps its path in-page; Browse has no selected path.
		expect(labels(topbarCrumb('/configs/vault', ['lumen', 'production']))).toEqual(['Vault']);
		expect(labels(topbarCrumb('/configs', ['lumen', 'production']))).toEqual(['Vault']);
	});

	it('never lets a stale child leak onto another route', () => {
		expect(labels(topbarCrumb('/photos', ['Family']))).toEqual(['Content', 'Photos']);
		expect(labels(topbarCrumb('/admin/users', ['Family']))).toEqual(['Admin', 'Users']);
		expect(labels(topbarCrumb('/', ['Family']))).toEqual(['Dashboard']);
	});

	it('drops empty child labels instead of painting blanks', () => {
		expect(labels(topbarCrumb('/tasks', ['', '  ']))).toEqual(['Tasks']);
		expect(labels(topbarCrumb('/configs/compare', ['lumen', '']))).toEqual(['Vault', 'lumen']);
	});

	it('invents nothing for an unknown route', () => {
		expect(topbarCrumb('/nowhere')).toEqual([]);
		expect(labels(topbarCrumb('/settings/unknown'))).toEqual(['Settings']);
	});
});
