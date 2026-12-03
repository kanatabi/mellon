// The Tasks desk's shape at the two reference viewports: the page header and
// subtitle, the project rail, the add-task row, the due-date bands and the
// detail drawer. The client is mocked; the REAL page, row, composer, sidebar
// and drawer mount.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '#lib/api/client.ts';
import type { TaskDetail, TaskItem, TaskWorkspace } from '#lib/api/types.ts';
import Fixture from './tasks-page-fixture.svelte';

function dayIso(offset: number, hour = 9): string {
	const d = new Date();
	d.setDate(d.getDate() + offset);
	d.setHours(hour, 0, 0, 0);
	return d.toISOString();
}

function makeTask(over: Partial<TaskItem> & { id: string; title: string }): TaskItem {
	return {
		projectId: 'p-family',
		projectName: 'Family',
		creatorId: 'u-probe',
		creatorName: 'Probe',
		assignedTo: null,
		assigneeName: null,
		notes: '',
		priority: 'none',
		dueAt: null,
		done: false,
		doneAt: null,
		createdAt: dayIso(-2),
		updatedAt: dayIso(-1),
		commentCount: 0,
		subtaskCount: 0,
		subtaskDone: 0,
		...over
	};
}

const project = {
	id: 'p-family',
	name: 'Family',
	role: 'admin' as const,
	creatorId: 'u-probe',
	completedAt: null,
	createdAt: dayIso(-30),
	updatedAt: dayIso(-1),
	taskCount: 3,
	openCount: 2
};

// A second, longer shelf label: the phone strip must show it whole (the QA
// report's clipped "Pers…" chips) instead of shrinking the label box.
const personal = {
	id: 'p-personal',
	name: 'Personal',
	role: 'admin' as const,
	creatorId: 'u-probe',
	completedAt: null,
	createdAt: dayIso(-12),
	updatedAt: dayIso(-2),
	taskCount: 4,
	openCount: 1
};

const workspace: TaskWorkspace = {
	projects: [project, personal],
	tasks: [
		makeTask({
			id: 't-over',
			title: 'Invoice reconciliation',
			dueAt: dayIso(-1),
			priority: 'high'
		}),
		makeTask({ id: 't-today', title: 'Publish the November post', dueAt: dayIso(0) }),
		makeTask({ id: 't-done', title: 'Clear the inbox', done: true, doneAt: dayIso(0) })
	],
	stats: { open: 2, dueToday: 1, completedWeek: 1, overdue: 1 }
};

const detail: TaskDetail = {
	task: workspace.tasks[1],
	subtasks: [],
	comments: [],
	activity: []
};

vi.mock('#lib/api/client.ts', () => {
	class ApiError extends Error {
		status = 0;
	}
	return {
		ApiError,
		errorText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
		client: {
			tasksWorkspace: vi.fn(),
			taskInvites: vi.fn(async () => []),
			taskGet: vi.fn(),
			taskMembers: vi.fn(async () => []),
			taskToggle: vi.fn(),
			taskCreate: vi.fn(),
			taskProjectCreate: vi.fn(),
			taskInviteAccept: vi.fn(),
			taskInviteDecline: vi.fn(),
			taskInviteRevoke: vi.fn()
		}
	};
});

const originalMatchMedia = window.matchMedia;

/** Class-list tokens (variant-prefixed classes count as distinct tokens). */
const classTokens = (el: Element): string[] => el.className.split(/\s+/).filter(Boolean);

/** happy-dom ignores CSS breakpoints; the JS-driven MediaQuery reads this. */
function setViewport(width: number) {
	window.matchMedia = ((query: string) => ({
		matches: query.includes('max-width: 767px') ? width < 768 : false,
		media: query,
		onchange: null,
		addEventListener: () => {},
		removeEventListener: () => {},
		addListener: () => {},
		removeListener: () => {},
		dispatchEvent: () => false
	})) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
	vi.mocked(client.tasksWorkspace).mockResolvedValue(workspace);
	vi.mocked(client.taskGet).mockResolvedValue(detail);
	vi.mocked(client.taskCreate).mockResolvedValue(
		makeTask({ id: 't-new', title: 'Book the chimney sweep' })
	);
});

afterEach(() => {
	window.matchMedia = originalMatchMedia;
	vi.clearAllMocks();
});

describe('the Tasks desk', () => {
	it('desktop 1440: header, add row, bands and the footer read as the frame', async () => {
		setViewport(1440);
		render(Fixture);

		expect(await screen.findByRole('heading', { level: 1, name: 'Tasks' })).toBeTruthy();
		expect(screen.getByText(/the project is the privacy boundary/)).toBeTruthy();

		// add-task row (the frame's inline composer)
		expect(screen.getByPlaceholderText('Add a task title…')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();

		// view switch
		expect(screen.getByRole('button', { name: 'My day' }).getAttribute('aria-pressed')).toBe(
			'true'
		);

		// project rail
		expect(screen.getByRole('button', { name: /All projects/ })).toBeTruthy();
		expect(screen.getAllByRole('button', { name: /^Family/ }).length).toBeGreaterThan(0);

		// due-date bands, in frame order
		const bands = await screen.findAllByRole('heading', { level: 2 });
		expect(bands.map((band) => band.textContent?.trim())).toEqual([
			expect.stringContaining('Overdue'),
			expect.stringContaining('Today'),
			expect.stringContaining('Completed')
		]);

		expect(screen.getByText('2 open · 1 done today')).toBeTruthy();
		expect(screen.getByText('all projects · filters narrow the loaded view')).toBeTruthy();
	});

	it('phone 390: the title is the active view and Add stays reachable', async () => {
		setViewport(390);
		render(Fixture);

		expect(await screen.findByRole('heading', { level: 1, name: 'My day' })).toBeTruthy();
		expect(screen.getByPlaceholderText('Add a task title…')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
		// the project filter is a chip strip, not the card
		expect(screen.getByRole('button', { name: /All projects/ })).toBeTruthy();
	});

	it('hands a newly created task to the drawer (the My day gap)', async () => {
		setViewport(390);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'My day' });
		await fireEvent.input(screen.getByPlaceholderText('Add a task title…'), {
			target: { value: 'Book the chimney sweep' }
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Add' }));

		await waitFor(() =>
			expect(client.taskCreate).toHaveBeenCalledWith(
				expect.objectContaining({ title: 'Book the chimney sweep', projectId: 'p-family' })
			)
		);
		// the task may sit outside My day's loaded rows; the drawer still opens
		expect(await screen.findByRole('dialog')).toBeTruthy();
		expect(client.taskGet).toHaveBeenCalledWith('t-new');
	});

	it('desktop: the view switch is a 40px underline inside a 44px hit', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		for (const label of ['My day', 'Upcoming', 'All']) {
			const tab = screen.getByRole('button', { name: label });
			expect(tab.className).toContain('touch-target');
			expect(tab.className).toContain('h-10');
			expect(tab.className).toContain('items-center');
			expect(tab.className).toContain('border-b-2');
		}
	});

	it('desktop: the composer row shares one 32px control height', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		const controls = [
			screen.getByRole('textbox', { name: 'New task title' }),
			screen.getByRole('combobox', { name: 'Project for the new task' }),
			screen.getByRole('combobox', { name: 'Priority for the new task' }),
			screen.getByRole('button', { name: 'Due date for the new task' }),
			screen.getByRole('combobox', { name: 'Assignee for the new task' }),
			screen.getByRole('button', { name: 'Add' })
		];
		for (const control of controls) {
			expect(control.className).toContain('h-8');
			expect(control.className).not.toContain('h-9');
		}
	});

	it('opens the task drawer with its tabs and footer', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		await fireEvent.click(screen.getByRole('button', { name: 'Publish the November post' }));
		const drawer = await screen.findByRole('dialog');
		await waitFor(() =>
			expect(within(drawer).getByRole('tab', { name: /Checklist/ })).toBeTruthy()
		);
		// the drawer's section tabs share the 40/44 underline grammar
		for (const tab of within(drawer).getAllByRole('tab')) {
			expect(tab.className).toContain('touch-target');
			expect(tab.className).toContain('h-10');
			expect(tab.className).toContain('border-b-2');
		}
		expect(within(drawer).getByRole('button', { name: /Delete task/ })).toBeTruthy();
		expect(within(drawer).getByRole('button', { name: 'Save' })).toBeTruthy();
		expect(client.taskGet).toHaveBeenCalledWith('t-today');
	});

	it('desktop: the drawer priority/due grid shares one 36px row height', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		await fireEvent.click(screen.getByRole('button', { name: 'Publish the November post' }));
		const drawer = await screen.findByRole('dialog');
		await waitFor(() =>
			expect(within(drawer).getByRole('combobox', { name: 'Task priority' })).toBeTruthy()
		);

		const row = [
			within(drawer).getByRole('combobox', { name: 'Task priority' }),
			within(drawer).getByRole('button', { name: 'Task due date' }),
			within(drawer).getByRole('combobox', { name: 'Task assignee' })
		];
		for (const control of row) {
			expect(control.className).toContain('h-9');
			expect(control.className).not.toContain('h-8');
		}
	});

	it('opens project settings and the create-project dialog', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		await fireEvent.click(screen.getByRole('button', { name: 'Project settings for Family' }));
		const settings = await screen.findByRole('dialog');
		await waitFor(() =>
			expect(within(settings).getByText('The shelf label; tasks are untouched.')).toBeTruthy()
		);
		expect(within(settings).getByText('members')).toBeTruthy();
	});

	it('opens the create-project dialog from the rail', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		await fireEvent.click(screen.getByRole('button', { name: 'New' }));
		const create = await screen.findByRole('dialog');
		expect(
			await within(create).findByText('A project is its own task set and its own privacy boundary.')
		).toBeTruthy();
		expect(within(create).getByRole('button', { name: 'Create project' })).toBeTruthy();
	});

	it('phone 390: the drawer stacks every section instead of tabs', async () => {
		setViewport(390);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'My day' });
		await fireEvent.click(screen.getByRole('button', { name: 'Clear the inbox' }));
		const drawer = await screen.findByRole('dialog');
		await waitFor(() => expect(within(drawer).getByText('checklist')).toBeTruthy());
		expect(within(drawer).getByText('comments')).toBeTruthy();
		expect(within(drawer).getByText('activity')).toBeTruthy();
		expect(within(drawer).queryByRole('tablist')).toBeNull();
	});

	it('desktop: the projects card is full-height but its rows stay compact', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		const rail = screen.getByRole('group', { name: 'Filter by project' });
		// The card is the frame's full-height column; only the ROWS stay content-height.
		expect(rail.classList.contains('lg:h-full')).toBe(true);
		expect(rail.classList.contains('lg:h-fit')).toBe(false);
		const all = screen.getByRole('button', { name: /All projects/ });
		expect(all.classList.contains('lg:flex-none')).toBe(true);
		expect(all.classList.contains('lg:w-full')).toBe(true);
		const footnote = screen.getByText(/projects are the privacy boundary/);
		expect(footnote.classList.contains('mt-auto')).toBe(true);
	});

	it('desktop: every filter trigger wears the same inline baseline', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		const triggers = [
			screen.getByRole('combobox', { name: 'Filter by assignee' }),
			screen.getByRole('combobox', { name: 'Filter by priority' }),
			screen.getByRole('combobox', { name: 'Filter by status' }),
			screen.getByRole('combobox', { name: 'Sort the tasks' })
		];
		// The one shared trigger class: inline baseline, 12px value, 7px height,
		// the same gap/padding. Only the assignee caps its width.
		for (const trigger of triggers) {
			for (const token of [
				'inline-flex',
				'items-center',
				'leading-none',
				'text-[12px]',
				'h-7',
				'gap-1.5',
				'px-2'
			]) {
				expect(trigger.classList.contains(token)).toBe(true);
			}
		}
		const anatomy = triggers.map((trigger) =>
			trigger.className.replace(' max-w-40', '').replace(/\s+/g, ' ').trim()
		);
		expect(new Set(anatomy).size).toBe(1);

		// The micro label is 10px and sits on the same leading-none baseline.
		for (const [trigger, label] of [
			[triggers[0], 'Assignee'],
			[triggers[1], 'Priority'],
			[triggers[2], 'Status'],
			[triggers[3], 'Sort']
		] as const) {
			const span = within(trigger).getByText(label);
			expect(span.classList.contains('text-[10px]')).toBe(true);
			expect(span.classList.contains('leading-none')).toBe(true);
		}
	});

	it('desktop: the project row action stays inside the card content width', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		const rail = screen.getByRole('group', { name: 'Filter by project' });
		// The card never clips the rows (the QA overflow report).
		expect(classTokens(rail)).toContain('lg:overflow-visible');

		const chip = screen.getAllByRole('button', { name: /^Family/ })[0];
		const row = chip.parentElement as HTMLElement;
		// The row shares the width with the 28px settings door: it fills the
		// leftover space (lg:flex-1) instead of claiming 100% (lg:w-full).
		expect(classTokens(row)).toContain('lg:w-full');
		expect(classTokens(row)).toContain('lg:min-w-0');
		expect(classTokens(row)).toContain('items-center');
		expect(classTokens(chip)).toContain('lg:flex-1');
		expect(classTokens(chip)).toContain('lg:min-w-0');
		expect(classTokens(chip)).not.toContain('lg:w-full');

		const door = within(row).getByRole('button', { name: 'Project settings for Family' });
		// The door is a sibling INSIDE the row, not an overlay drifting out.
		expect(door.parentElement).toBe(row);
		expect(classTokens(door)).toContain('shrink-0');
		expect(classTokens(door)).toContain('lg:size-7');
		expect(classTokens(door)).not.toContain('absolute');
	});

	it('phone 390: project chips keep their full labels and a 44px hit frame', async () => {
		setViewport(390);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'My day' });
		const strip = screen.getByRole('group', { name: 'Filter by project' });
		// A sideways-scrolling strip, not a shrink-to-fit row.
		expect(classTokens(strip)).toContain('overflow-x-auto');
		// The scrollport is 36px chip + 4px + 4px, so the 44px hit frame is
		// not clipped by the strip's overflow.
		expect(classTokens(strip)).toContain('py-1');

		const family = screen.getAllByRole('button', { name: /^Family/ })[0];
		const personal = screen.getByRole('button', { name: /^Personal/ });
		for (const chip of [family, personal]) {
			// Content-sized chips: no basis-0/grow (that collapsed "Personal"
			// into "Pers…"), the 36px chip box, and the invisible 44px hit.
			expect(classTokens(chip)).toContain('shrink-0');
			expect(classTokens(chip)).toContain('max-lg:h-9');
			expect(classTokens(chip)).toContain('max-lg:touch-target');
			expect(classTokens(chip)).not.toContain('flex-1');
			expect(classTokens(chip)).not.toContain('w-full');
		}
		// The full label (and its count) is inside the chip.
		expect(personal.textContent).toContain('Personal');
		expect(personal.textContent).toContain('1/4');
		expect(classTokens(personal.parentElement as HTMLElement)).toContain('shrink-0');

		// The label box takes its intrinsic width on phones (the desktop
		// ellipsis box is `lg:`-scoped), so the text is never squeezed.
		const label = personal.querySelector('span.block.truncate') as HTMLElement;
		expect(label.textContent).toBe('Personal');
		expect(classTokens(label)).not.toContain('flex-1');
		expect(classTokens(label.parentElement as HTMLElement)).not.toContain('flex-1');
		expect(classTokens(label.parentElement as HTMLElement)).toContain('lg:flex-1');

		const door = screen.getByRole('button', { name: 'Project settings for Personal' });
		expect(classTokens(door)).toContain('size-9');
		expect(classTokens(door)).toContain('max-lg:touch-target');
	});

	it('desktop: My day / Upcoming / All are 40px tabs with a 44px hit frame', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		const tabs = ['My day', 'Upcoming', 'All'].map((name) => screen.getByRole('button', { name }));
		for (const tab of tabs) {
			const tokens = classTokens(tab);
			expect(tokens).toContain('h-10'); // 40px visible
			expect(tokens).toContain('inline-flex');
			expect(tokens).toContain('items-center');
			expect(tokens).toContain('px-1'); // one padding rhythm on every tab
			expect(tokens).toContain('border-b-2'); // reserved in BOTH states
			expect(tokens).toContain('touch-target'); // 44px invisible hit frame
			expect(tokens).not.toContain('pt-1'); // the old 32px box
			expect(tokens).not.toContain('pb-2');
		}
		// Active ink underline vs transparent track: same box, no layout shift.
		expect(classTokens(tabs[0])).toContain('border-foreground');
		expect(classTokens(tabs[0])).toContain('font-medium');
		expect(classTokens(tabs[2])).toContain('border-transparent');
	});

	it('desktop: the drawer tabs keep the same 40/44 tab anatomy', async () => {
		setViewport(1440);
		render(Fixture);

		await screen.findByRole('heading', { level: 1, name: 'Tasks' });
		await fireEvent.click(screen.getByRole('button', { name: 'Publish the November post' }));
		const drawer = await screen.findByRole('dialog');
		await waitFor(() => expect(within(drawer).getAllByRole('tab')).toHaveLength(4));

		const drawerTabs = within(drawer).getAllByRole('tab');
		for (const tab of drawerTabs) {
			const tokens = classTokens(tab);
			for (const token of ['h-10', 'inline-flex', 'items-center', 'px-1', 'border-b-2']) {
				expect(tokens).toContain(token);
			}
			expect(tokens).toContain('touch-target');
			expect(tokens).not.toContain('pt-1');
			expect(tokens).not.toContain('pb-2');
		}
		expect(classTokens(drawerTabs[0])).toContain('border-foreground');
		expect(classTokens(drawerTabs[3])).toContain('border-transparent');
	});
});
