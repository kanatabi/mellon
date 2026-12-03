// The Home page (the fidelity round): the kit PageHeader, the seeded
// 2-up rhythm — Needs-you full width above the half-width desks — and
// the placed-or-absent rule: a STORED layout always wins over the new
// defaults. The client is mocked; $app/state is the project stub with a
// principal tacked on (the fixture pattern).
import { render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import HomePage from './+page.svelte';
import { columnLeftStyle, columnWidthStyle } from '#lib/dashboard/layout.ts';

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
	it('opens on the kit header: Inter title, the estate line, one Add widget action', () => {
		principal('home-full', ['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(HomePage);
		const heading = c.getByRole('heading', { level: 1 });
		expect(heading.textContent?.trim()).toBe('Dashboard');
		expect(heading.className).toContain('text-2xl');
		expect(c.getByText('Your estate at a glance: the work, the content, the state.')).toBeTruthy();
		expect(c.getByRole('button', { name: /Add widget/ })).toBeTruthy();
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
});
