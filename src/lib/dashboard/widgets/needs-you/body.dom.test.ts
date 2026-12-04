// The Needs-you widget body (the data probe, 2026-12-03): three calls,
// each fired ONLY under its own scope; the badge counts the AVAILABLE
// rows (never a hardcoded 3); the config row renders only pin-vs-head
// or key-shape drift — a clean estate renders no row and the mock's
// `v12 → v14` never appears, because that signal does not exist. The
// client is mocked — the wire lives in api.test.ts.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import type { EstateRow, Paged, TaskItem, TaskWorkspace } from '#lib/api/types.ts';
import { ApiError } from '#lib/api/client.ts';
import NeedsYouBody from './body.svelte';
import { NEED_BADGE_HEIGHT_PX, NEED_ROW_HEIGHT_PX } from './rows.ts';

const api = vi.hoisted(() => ({
	listPosts: vi.fn(),
	tasksWorkspace: vi.fn(),
	estateSummary: vi.fn()
}));

vi.mock('#lib/api/client.ts', () => {
	class MockApiError extends Error {
		readonly status: number;
		constructor(status: number, message: string) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
		}
	}
	return { client: api, ApiError: MockApiError };
});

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
		dueAt: '2026-11-27T10:00:00Z',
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

function workspace(tasks: TaskItem[], overdue: number): TaskWorkspace {
	return {
		projects: [],
		tasks,
		stats: { open: 5, dueToday: 2, completedWeek: 7, overdue }
	};
}

const draftsPage = (total: number): Paged<TaskItem> =>
	({
		total,
		items: [],
		page: 1,
		pageSize: 20
	}) as unknown as Paged<TaskItem>;

const estate = (rows: Partial<EstateRow>[]): EstateRow[] =>
	rows.map((r) => ({
		app: 'lumen',
		env: 'production',
		version: 14,
		pinnedVersion: null,
		keys: 14,
		emptyKeys: 0,
		...r
	}));

function principal(scopes: string[]) {
	(page as unknown as { data: unknown }).data = { principal: { username: 'probe', scopes } };
}

function rows(c: { container: HTMLElement }): HTMLElement[] {
	return [...c.container.querySelectorAll<HTMLElement>('[data-slot="needs-you-row"]')];
}

beforeEach(() => {
	api.listPosts.mockReset();
	api.tasksWorkspace.mockReset();
	api.estateSummary.mockReset();
});

afterEach(() => {
	delete (page as unknown as { data?: unknown }).data;
});

describe('the Needs-you widget body', () => {
	it('renders one row per signal, each with its real door, and the badge counts them', async () => {
		principal(['content:manage', 'tasks:update', 'secrets:admin']);
		api.listPosts.mockResolvedValue(draftsPage(2));
		api.tasksWorkspace.mockResolvedValue(workspace([task()], 1));
		api.estateSummary.mockResolvedValue(estate([{ version: 14, pinnedVersion: 13 }]));

		const c = render(NeedsYouBody);
		const body = await waitFor(() => {
			expect(c.container.querySelector('[data-slot="needs-you-count"]')).toBeTruthy();
			return c.container;
		});

		// three calls, each once, in the probe's exact shapes
		expect(api.listPosts).toHaveBeenCalledWith({ status: 'draft' });
		expect(api.tasksWorkspace).toHaveBeenCalledTimes(1);
		expect(api.tasksWorkspace).toHaveBeenCalledWith({ view: 'today' });
		expect(api.estateSummary).toHaveBeenCalledTimes(1);

		const rendered = rows(c);
		expect(rendered).toHaveLength(3);
		// the shared row rhythm the three-row card budget was computed on
		expect(rendered.map((r) => Number.parseFloat(r.style.height))).toEqual([
			NEED_ROW_HEIGHT_PX,
			NEED_ROW_HEIGHT_PX,
			NEED_ROW_HEIGHT_PX
		]);
		expect(
			Number.parseFloat(
				c.container.querySelector<HTMLElement>('[data-slot="needs-you-count"]')!.style.height
			)
		).toBe(NEED_BADGE_HEIGHT_PX);
		expect(body.textContent).toContain('2 drafts unpublished');
		expect(body.textContent).toContain('1 task overdue: Invoice reconciliation');
		expect(body.textContent).toContain('Config pinned at v13, head v14 in lumen production');
		expect(c.container.querySelector('[data-slot="needs-you-count"]')?.textContent?.trim()).toBe(
			'3 rows need attention'
		);

		expect(rendered[0].getAttribute('href')).toBe('/posts');
		expect(rendered[0].textContent).toContain('Posts');
		expect(rendered[1].getAttribute('href')).toBe('/tasks');
		expect(rendered[1].textContent).toMatch(/due \d+ \w+/);
		expect(rendered[2].getAttribute('href')).toBe('/configs');
		expect(rendered[2].textContent).toContain('Vault');
	});

	it('pluralizes honestly: one draft, two tasks', async () => {
		principal(['content:manage', 'tasks:create', 'secrets:admin']);
		api.listPosts.mockResolvedValue(draftsPage(1));
		api.tasksWorkspace.mockResolvedValue(workspace([task()], 2));
		api.estateSummary.mockResolvedValue(estate([]));

		const c = render(NeedsYouBody);
		await waitFor(() => expect(rows(c)).toHaveLength(2));
		expect(c.container.textContent).toContain('1 draft unpublished');
		expect(c.container.textContent).toContain('2 tasks overdue: Invoice reconciliation');
	});

	it('gates each row on its own scope: an unheld family never fetches, never renders', async () => {
		principal(['content:manage']);
		api.listPosts.mockResolvedValue(draftsPage(2));

		const c = render(NeedsYouBody);
		await waitFor(() => expect(rows(c)).toHaveLength(1));
		expect(api.tasksWorkspace).not.toHaveBeenCalled();
		expect(api.estateSummary).not.toHaveBeenCalled();
		expect(c.container.textContent).not.toContain('overdue');
		expect(c.container.querySelector('[data-slot="needs-you-count"]')?.textContent?.trim()).toBe(
			'1 row needs attention'
		);
	});

	it('renders the shape-drift story when the pin is clean but keys trail a sibling', async () => {
		principal(['secrets:admin']);
		api.estateSummary.mockResolvedValue(
			estate([
				{ env: 'production', keys: 14 },
				{ env: 'staging', keys: 11 }
			])
		);

		const c = render(NeedsYouBody);
		await waitFor(() => expect(rows(c)).toHaveLength(1));
		expect(c.container.textContent).toContain('Config shape drift in lumen staging, 11 of 14 keys');
		expect(rows(c)[0].getAttribute('href')).toBe('/configs');
	});

	it('omits the config row on a clean estate — the deployed-vs-head drift is never faked', async () => {
		principal(['content:manage', 'tasks:manage', 'secrets:admin']);
		api.listPosts.mockResolvedValue(draftsPage(0));
		api.tasksWorkspace.mockResolvedValue(workspace([], 0));
		api.estateSummary.mockResolvedValue(
			estate([
				{ env: 'production', keys: 14 },
				{ env: 'staging', keys: 14 }
			])
		);

		const c = render(NeedsYouBody);
		await waitFor(() =>
			expect(c.container.querySelector('[data-slot="needs-you-empty"]')).toBeTruthy()
		);
		expect(rows(c)).toHaveLength(0);
		expect(c.container.querySelector('[data-slot="needs-you-count"]')).toBeNull();
		// the honest silence: no synthesized version story, no arrow meta
		expect(c.container.textContent).not.toContain('→');
		expect(c.container.textContent).toContain('Nothing needs you right now.');
	});

	it('drops a silent row when its count is zero — the badge follows', async () => {
		principal(['content:manage', 'tasks:update', 'secrets:admin']);
		api.listPosts.mockResolvedValue(draftsPage(0));
		api.tasksWorkspace.mockResolvedValue(workspace([task({ dueAt: null })], 0));
		api.estateSummary.mockResolvedValue(estate([{ version: 14, pinnedVersion: 13 }]));

		const c = render(NeedsYouBody);
		await waitFor(() => expect(rows(c)).toHaveLength(1));
		expect(c.container.textContent).toContain('Config pinned at v13');
		expect(c.container.querySelector('[data-slot="needs-you-count"]')?.textContent?.trim()).toBe(
			'1 row needs attention'
		);
	});

	it('shows lumen’s error copy verbatim and recovers through Retry', async () => {
		principal(['content:manage', 'tasks:update', 'secrets:admin']);
		api.listPosts.mockRejectedValueOnce(new ApiError(503, 'the admin plane is unreachable'));
		api.tasksWorkspace.mockResolvedValue(workspace([task()], 1));
		api.estateSummary.mockResolvedValue(estate([{ version: 14, pinnedVersion: 13 }]));

		const c = render(NeedsYouBody);
		const alert = await waitFor(() => {
			const el = c.container.querySelector<HTMLElement>('[role="alert"]');
			expect(el).toBeTruthy();
			return el!;
		});
		expect(alert.textContent).toContain('the admin plane is unreachable');
		// the healthy rows still render — one failure never kills the card
		expect(rows(c)).toHaveLength(2);

		api.listPosts.mockResolvedValueOnce(draftsPage(2));
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(rows(c)).toHaveLength(3));
		expect(c.container.querySelector('[role="alert"]')).toBeNull();
		expect(api.listPosts).toHaveBeenCalledTimes(2);
	});

	it('preview renders the real structure with placeholders and NEVER fetches', async () => {
		principal(['content:manage', 'tasks:update', 'secrets:admin']);
		const c = render(NeedsYouBody, { props: { preview: true } });
		await tick();
		expect(c.container.querySelector('[data-slot="needs-you-preview"]')).toBeTruthy();
		const previewRows = [
			...c.container.querySelectorAll<HTMLElement>('[data-slot="needs-you-preview-row"]')
		];
		expect(previewRows).toHaveLength(3);
		expect(previewRows.map((r) => Number.parseFloat(r.style.height))).toEqual([
			NEED_ROW_HEIGHT_PX,
			NEED_ROW_HEIGHT_PX,
			NEED_ROW_HEIGHT_PX
		]);
		expect(rows(c)).toHaveLength(0);
		expect(api.listPosts).not.toHaveBeenCalled();
		expect(api.tasksWorkspace).not.toHaveBeenCalled();
		expect(api.estateSummary).not.toHaveBeenCalled();
	});
});
