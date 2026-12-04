import { describe, expect, it } from 'vitest';
import {
	activeMobileDockSlot,
	isMobileDockHidden,
	normalizeDockPath,
	visibleMobileDockSlots
} from './mobile-dock.ts';
import type { DestinationGroup } from './destinations.ts';

describe('the mobile dock door set', () => {
	it('keeps Home and More even when no destination is open', () => {
		expect(visibleMobileDockSlots([])).toEqual(['home', 'more']);
	});

	it('maps the destination rows to doors in fixed order', () => {
		const groups = [
			{
				label: 'Fixture',
				items: [{ href: '/tasks' }, { href: '/posts' }, { href: '/finance' }]
			}
		] as unknown as DestinationGroup[];
		expect(visibleMobileDockSlots(groups)).toEqual(['home', 'posts', 'finance', 'tasks', 'more']);
	});
});

describe('the mobile dock active map', () => {
	it.each([
		['/', 'home'],
		['/posts', 'posts'],
		['/posts/draft-one', 'posts'],
		['/finance', 'finance'],
		['/finance/overview', 'finance'],
		['/tasks', 'tasks'],
		['/tasks/one', 'tasks'],
		['/photos', 'more'],
		['/photos/one', 'more'],
		['/tags', 'more'],
		['/tags/one', 'more'],
		['/configs', 'more'],
		['/configs/vault', 'more'],
		['/configs/compare', 'more'],
		['/admin/users', 'more'],
		['/admin/users/one', 'more'],
		['/settings', 'more'],
		['/settings/profile', 'more']
	])('%s lights %s', (path, slot) => {
		expect(activeMobileDockSlot(path)).toBe(slot);
	});

	it('stays neutral on routes with no dock slot', () => {
		expect(activeMobileDockSlot('/login')).toBeNull();
		expect(activeMobileDockSlot('/api/healthz')).toBeNull();
		expect(activeMobileDockSlot('/posts-old')).toBeNull();
	});

	it('normalizes a trailing slash without turning a path into a prefix', () => {
		expect(normalizeDockPath('/posts/')).toBe('/posts');
		expect(normalizeDockPath('/')).toBe('/');
		expect(activeMobileDockSlot('/posts/')).toBe('posts');
		expect(activeMobileDockSlot('/posts-old')).toBeNull();
	});
});

describe('the mobile dock focus screens', () => {
	it.each(['/posts/new', '/posts/hello', '/posts/hello/diff', '/posts/new/'])(
		'hides the dock on %s',
		(path) => {
			expect(isMobileDockHidden(path)).toBe(true);
		}
	);

	it.each([
		'/',
		'/posts',
		'/finance',
		'/tasks',
		'/photos',
		'/tags',
		'/configs',
		'/configs/vault',
		'/admin/users',
		'/settings'
	])('shows the dock on %s', (path) => {
		expect(isMobileDockHidden(path)).toBe(false);
	});

	it('treats /posts/newest as an editor slug, not the list', () => {
		expect(isMobileDockHidden('/posts/newest')).toBe(true);
		// The pattern is one segment, so a second path segment only matches
		// the diff suffix; /posts/<slug>/edit is not a route and never hides.
		expect(isMobileDockHidden('/posts/one/edit')).toBe(false);
	});
});
