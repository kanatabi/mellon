// The Home page (the fidelity round): the kit PageHeader, the seeded
// 2-up rhythm — Needs-you full width above the half-width desks — and
// the placed-or-absent rule: a STORED layout always wins over the new
// defaults. The client is mocked; $app/state is the project stub with a
// principal tacked on (the fixture pattern).
import { render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import HomePage from './+page.svelte';
import {
	cardBodyHeightPx,
	columnLeftStyle,
	columnWidthStyle,
	spanHeightPx
} from '#lib/dashboard/layout.ts';
import { NEED_BADGE_HEIGHT_PX, NEED_ROW_HEIGHT_PX } from '#lib/dashboard/widgets/needs-you/rows.ts';

const api = vi.hoisted(() => ({
	listPosts: vi.fn(),
	listPhotos: vi.fn(),
	listNewestTags: vi.fn(),
	tasksWorkspace: vi.fn(),
	estateSummary: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		readonly status = 0;
	}
	return { client: api, ApiError };
});

function principal(username: string, scopes: string[]) {
	(page as unknown as { data: unknown }).data = { principal: { username, scopes } };
}

function entry(c: { container: HTMLElement }, id: string): HTMLElement {
	return c.container.querySelector<HTMLElement>(`[data-widget-id="${id}"]`)!;
}

beforeEach(() => {
	localStorage.clear();
	api.listPosts
		.mockReset()
		.mockImplementation((opts?: { status?: string }) =>
			Promise.resolve(
				opts?.status === 'draft'
					? { total: 2, items: [], page: 1, pageSize: 20 }
					: { total: 3, items: [], page: 1, pageSize: 20 }
			)
		);
	api.listPhotos.mockResolvedValue({ total: 0, items: [], page: 1, pageSize: 24 });
	api.listNewestTags.mockResolvedValue([]);
	api.tasksWorkspace.mockResolvedValue({
		projects: [],
		tasks: [
			{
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
				dueAt: '2026-11-27T10:00:00Z',
				done: false,
				doneAt: null,
				createdAt: '2026-11-20T10:00:00Z',
				updatedAt: '2026-11-20T10:00:00Z',
				commentCount: 0,
				subtaskCount: 0,
				subtaskDone: 0
			}
		],
		stats: { open: 5, dueToday: 2, completedWeek: 7, overdue: 1 }
	});
	api.estateSummary.mockResolvedValue([
		{ app: 'lumen', env: 'production', version: 14, pinnedVersion: 13, keys: 14, emptyKeys: 0 }
	]);
});

afterEach(() => {
	delete (page as unknown as { data?: unknown }).data;
	localStorage.clear();
});

describe('the Home page', () => {
	it('opens on the kit header: Inter title, the estate line, one Add Widget action', () => {
		principal('home-full', ['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(HomePage);
		const heading = c.getByRole('heading', { level: 1 });
		expect(heading.textContent?.trim()).toBe('Dashboard');
		expect(heading.className).toContain('text-2xl');
		expect(c.getByText('Your estate at a glance: the work, the content, the state.')).toBeTruthy();
		expect(c.getByRole('button', { name: /Add Widget/ })).toBeTruthy();
		// the ONE-action rule: Compose stays on the rail, never here
		expect(c.queryByRole('link', { name: /New post/i })).toBeNull();
	});

	it('seeds the 2-up rhythm: Needs-you full width above the half-width desks', async () => {
		principal('home-full-2', ['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(HomePage);

		await waitFor(() => expect(entry(c, 'needs-you')).toBeTruthy());
		const needsYou = entry(c, 'needs-you');
		expect(needsYou.style.left).toBe(columnLeftStyle(0));
		expect(needsYou.style.width).toBe(columnWidthStyle(24));
		// the default span is the four-row fit (224px): three 44px rows
		// plus the badge line need 148px of body, which the 3-row span's
		// 98px cannot hold under the shared card chrome
		expect(needsYou.style.height).toBe(`${spanHeightPx(4)}px`);

		// the desks land BELOW the summary, half width, side by side
		const posts = entry(c, 'recent-posts');
		const photos = entry(c, 'recent-photos');
		expect(posts.style.width).toBe(columnWidthStyle(12));
		expect(photos.style.width).toBe(columnWidthStyle(12));
		expect(photos.style.left).toBe(columnLeftStyle(12));
		expect(Number.parseInt(posts.style.top, 10)).toBeGreaterThan(
			Number.parseInt(needsYou.style.top, 10)
		);
	});

	it('the Needs-you card renders its honest rows with real doors', async () => {
		principal('home-full-3', ['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(HomePage);

		await waitFor(() => {
			expect(c.container.querySelectorAll('[data-slot="needs-you-row"]')).toHaveLength(3);
		});
		const copy = c.container.textContent ?? '';
		expect(copy).toContain('2 drafts unpublished');
		expect(copy).toContain('1 task overdue: Invoice reconciliation');
		expect(copy).toContain('Config pinned at v13, head v14 in lumen production');
		expect(c.container.querySelector('[data-slot="needs-you-count"]')?.textContent?.trim()).toBe(
			'3 rows need attention'
		);
		const doors = [
			...c.container.querySelectorAll<HTMLAnchorElement>('[data-slot="needs-you-row"]')
		].map((a) => a.getAttribute('href'));
		expect(doors).toEqual(['/posts', '/tasks', '/configs']);
	});

	it('all three 44px rows plus the badge fit the four-row card body — no clipping, no scrollbar', async () => {
		principal('home-fit-3', ['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(HomePage);

		const rows = await waitFor(() => {
			const found = [...c.container.querySelectorAll<HTMLElement>('[data-slot="needs-you-row"]')];
			expect(found).toHaveLength(3);
			return found;
		});
		const badge = c.container.querySelector<HTMLElement>('[data-slot="needs-you-count"]')!;
		expect(badge.textContent?.trim()).toBe('3 rows need attention');

		// the card's footprint is the four-row span
		const card = entry(c, 'needs-you');
		expect(card.style.height).toBe(`${spanHeightPx(4)}px`);

		// every interactive row renders at the 44px touch floor; the badge
		// line is 16px. Their DOM-measured sum is the content the card
		// body must accommodate.
		const rowHeights = rows.map((r) => Number.parseFloat(r.style.height));
		expect(rowHeights).toEqual([NEED_ROW_HEIGHT_PX, NEED_ROW_HEIGHT_PX, NEED_ROW_HEIGHT_PX]);
		expect(Number.parseFloat(badge.style.height)).toBe(NEED_BADGE_HEIGHT_PX);
		const content =
			rowHeights.reduce((sum, h) => sum + h, 0) + Number.parseFloat(badge.style.height);
		expect(content).toBe(3 * NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX);
		expect(content).toBeLessThanOrEqual(cardBodyHeightPx(4));

		// the links are present and not inert
		for (const row of rows) {
			expect(row.getAttribute('href')).toMatch(/^\/(posts|tasks|configs)$/);
		}
	});

	it('a two-row card keeps the four-row footprint; the phone stack releases its height instead', async () => {
		// only drafts + tasks are available (no config drift, no secrets)
		principal('home-fit-2', ['content:manage', 'tasks:update']);
		const c = render(HomePage);

		const rows = await waitFor(() => {
			const found = [...c.container.querySelectorAll<HTMLElement>('[data-slot="needs-you-row"]')];
			expect(found).toHaveLength(2);
			return found;
		});
		// desktop keeps the shared grid span (the card never resizes itself
		// with the data); the stacked phone layout is height:auto (pinned
		// in stacked-layout.test.ts) so it hugs the two rows there
		const card = entry(c, 'needs-you');
		expect(card.style.height).toBe(`${spanHeightPx(4)}px`);
		const content =
			rows.reduce((sum, r) => sum + Number.parseFloat(r.style.height), 0) +
			Number.parseFloat(
				c.container.querySelector<HTMLElement>('[data-slot="needs-you-count"]')!.style.height
			);
		expect(content).toBe(2 * NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX);
		expect(content).toBeLessThanOrEqual(cardBodyHeightPx(4));
		expect(api.estateSummary).not.toHaveBeenCalled();
	});

	it('an existing STORED layout wins over the new defaults — nothing is re-seeded', () => {
		principal('home-stored', ['content:manage', 'tasks:update', 'secrets:admin']);
		localStorage.setItem(
			'mellon.dashboard.home-stored',
			JSON.stringify({ version: 4, entries: [{ id: 'recent-posts', x: 3, y: 0, w: 8, h: 5 }] })
		);
		const c = render(HomePage);

		// placed-or-absent: the stored canvas keeps its one card and its
		// chosen span; the new needs-you default never barges in
		expect(c.container.querySelector('[data-widget-id="needs-you"]')).toBeNull();
		const posts = entry(c, 'recent-posts');
		expect(posts.style.width).toBe(columnWidthStyle(8));
		expect(posts.style.left).toBe(columnLeftStyle(3));
	});

	it('a stored five-row Needs-you span is NOT rewritten by the four-row default', () => {
		principal('home-stored-span', ['content:manage', 'tasks:update', 'secrets:admin']);
		localStorage.setItem(
			'mellon.dashboard.home-stored-span',
			JSON.stringify({ version: 4, entries: [{ id: 'needs-you', x: 0, y: 0, w: 24, h: 5 }] })
		);
		const c = render(HomePage);

		// stored-layout-wins: the new four-row default only seeds a first
		// run and sizes a picker re-add — never an existing span
		const card = entry(c, 'needs-you');
		expect(card.style.height).toBe(`${spanHeightPx(5)}px`);
	});
});
