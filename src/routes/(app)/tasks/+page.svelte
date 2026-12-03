<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { SvelteSet } from 'svelte/reactivity';
	import { MediaQuery } from 'svelte/reactivity';
	import {
		ArrowUpDown,
		ChevronDown,
		CircleDot,
		Flag,
		ListTodo,
		Plus,
		Search,
		SlidersHorizontal,
		User,
		X
	} from 'lucide-svelte';
	import { client, ApiError, errorText } from '#lib/api/client.ts';
	import type { Principal, TaskInvite, TaskItem, TaskView, TaskWorkspace } from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Skeleton } from '#lib/components/ui/skeleton/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import InviteBanner from '#lib/components/tasks/InviteBanner.svelte';
	import ProjectSidebar from '#lib/components/tasks/ProjectSidebar.svelte';
	import TaskComposer from '#lib/components/tasks/TaskComposer.svelte';
	import TaskDrawer from '#lib/components/tasks/TaskDrawer.svelte';
	import TaskFilters from '#lib/components/tasks/TaskFilters.svelte';
	import TaskRow from '#lib/components/tasks/TaskRow.svelte';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import { registerTopbarContext } from '#lib/topbar-context.svelte.ts';
	import { taskCommands } from '#lib/tasks/commands.ts';
	import { dueDayOffset } from '#lib/tasks/dates.ts';
	import { tasksSections } from '#lib/sections.svelte.ts';
	import { flash } from '#lib/flash.svelte.ts';
	import {
		DEFAULT_TASK_SORT,
		TASK_SORTS,
		assigneeOptions,
		filterTasks,
		groupTasksByDue,
		sortTasks,
		taskFilterActive,
		type TaskAssigneeFilter,
		type TaskPriorityFilter,
		type TaskSort,
		type TaskStatusFilter
	} from '#lib/tasks/list.ts';

	/**
	 * The tasks workspace — the app-center's first real application. All
	 * data rides client.* through the same-origin relay; the browser client
	 * already sends X-Client-Timezone, so every "today" here is lumen's
	 * answer in the reader's zone. The page is deliberately client-rendered
	 * (no server load): the layout gates auth, and a 403 or an empty
	 * membership must render as a quiet state, not a 500.
	 */
	const VIEWS: { id: TaskView; label: string }[] = [
		{ id: 'today', label: 'My day' },
		{ id: 'upcoming', label: 'Upcoming' },
		{ id: 'all', label: 'All' }
	];

	const principal = $derived((page.data.principal ?? null) as Principal | null);
	const held = (scope: string) => principal?.scopes?.includes(scope) ?? false;
	const canCreate = $derived(held('tasks:create'));
	const canUpdate = $derived(held('tasks:update'));
	const canManage = $derived(held('tasks:manage'));

	let view = $state<TaskView>('today');
	let projectId = $state<string | null>(null);
	let sort = $state<TaskSort>(DEFAULT_TASK_SORT);
	let status = $state<TaskStatusFilter>('all');
	let assignee = $state<TaskAssigneeFilter>('all');
	let priority = $state<TaskPriorityFilter>('all');
	let query = $state('');
	let newProjectOpen = $state(false);

	let workspace = $state<TaskWorkspace | null>(null);
	let loading = $state(true);
	let refreshing = $state(false);
	let loadError = $state<string | null>(null);
	let loadStatus = $state<number | null>(null);
	let refreshError = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	const toggling = new SvelteSet<string>();
	let loadGen = 0;

	let invites = $state<TaskInvite[]>([]);
	let invitesLoadError = $state<string | null>(null);
	let inviteActionError = $state<string | null>(null);
	let inviteBusyId = $state<string | null>(null);
	let invitesGen = 0;
	let filtersSheet = $state(false);
	let filtersTrigger = $state<HTMLElement | null>(null);

	let drawerId = $state<string | null>(null);
	let listEl = $state<HTMLDivElement | null>(null);
	// Collapsed bands (the frame's chevrons are real controls). A Set of band
	// ids; a new view keeps the reader's choices, as a filter would.
	const collapsedBands = new SvelteSet<string>();
	const narrow = new MediaQuery('(max-width: 767px)');

	const projects = $derived(workspace?.projects ?? []);
	const tasks = $derived(workspace?.tasks ?? []);
	const trimmedQuery = $derived(query.trim());
	const selectedProject = $derived(projects.find((p) => p.id === projectId) ?? null);
	// The topbar names the project the reader is actually looking at
	// (`Tasks / Family`, the frame's crumb). The tasks workspace is
	// client-loaded (no server load), so this registration is the first point
	// the project exists: first paint is `Tasks`, then the child lands with
	// the workspace. "All projects" publishes no child — real state, never a
	// placeholder.
	registerTopbarContext(() => (selectedProject ? [selectedProject.name] : []));
	const adminProjectIds = $derived(
		projects.filter((project) => project.role === 'admin').map((project) => project.id)
	);
	const assignees = $derived(assigneeOptions(tasks));
	const filterActive = $derived(
		taskFilterActive({ query: trimmedQuery, status, assignee, priority })
	);
	const filterCount = $derived(
		Number(status !== 'all') + Number(assignee !== 'all') + Number(priority !== 'all')
	);
	const sortedTasks = $derived(sortTasks(tasks, sort));
	const visibleTasks = $derived(
		filterTasks(sortedTasks, { query: trimmedQuery, status, assignee, priority })
	);
	const bands = $derived(groupTasksByDue(visibleTasks));
	const openLoaded = $derived(visibleTasks.filter((task) => !task.done).length);
	const doneToday = $derived(
		visibleTasks.filter((task) => task.done && dueDayOffset(task.doneAt) === 0).length
	);
	// A row in a mixed-project view names its project (the band header no
	// longer does).
	const mixedProjects = $derived(new Set(tasks.map((task) => task.projectId)).size > 1);

	const viewLabel = $derived(VIEWS.find((option) => option.id === view)?.label ?? 'Tasks');
	// The phone reference titles the page with the active view; desktop keeps
	// the section name. 390 shows "My day", 1440 shows "Tasks".
	const title = $derived(narrow.current ? viewLabel : 'Tasks');
	const scopeName = $derived(selectedProject?.name ?? 'All projects');
	const subtitle = $derived.by(() => {
		if (loadError) return 'the workspace is unavailable';
		if (!workspace) return 'reading the workspace…';
		if (view === 'today')
			return `${scopeName} · ${openLoaded} open · ${doneToday} done today · the project is the privacy boundary`;
		if (view === 'upcoming')
			return `${scopeName} · ${tasks.length} upcoming · grouped by when it's due`;
		return `${scopeName} · ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} · ${
			selectedProject ? 'everything in this project' : 'everything in your workspace'
		}, grouped by when it's due`;
	});

	const emptyMessage = $derived.by(() => {
		if (trimmedQuery) return `nothing matches “${trimmedQuery}”`;
		if (status !== 'all' || assignee !== 'all' || priority !== 'all')
			return 'nothing matches these filters';
		if (selectedProject) return `nothing in ${selectedProject.name} for this view`;
		if (view === 'today') return 'nothing due today — the day is yours';
		if (view === 'upcoming') return 'nothing upcoming';
		return 'no tasks yet — create one to get started';
	});

	async function loadWorkspace(v: TaskView, p: string | null, silent = false) {
		const gen = ++loadGen;
		if (silent) refreshing = true;
		else {
			loading = true;
			loadError = null;
			loadStatus = null;
			refreshError = null;
		}
		try {
			const next = await client.tasksWorkspace({ view: v, projectId: p ?? undefined });
			if (gen !== loadGen) return;
			workspace = next;
			loadError = null;
			loadStatus = null;
			refreshError = null;
			// A selected project that vanished between reads is not a filter
			// with zero results — it is gone; return to the whole workspace.
			if (p && !next.projects.some((project) => project.id === p)) {
				projectId = null;
			}
			// The same rule for an assignee filter: a person with no task in
			// the new view is not a zero-result filter — the option is gone.
			if (
				assignee !== 'all' &&
				assignee !== 'unassigned' &&
				!next.tasks.some((task) => task.assignedTo === assignee)
			) {
				assignee = 'all';
			}
		} catch (e) {
			if (gen !== loadGen) return;
			if (e instanceof ApiError && e.status === 404 && p) {
				flash({
					kind: 'warn',
					title: 'That project is gone',
					description: 'showing every project again'
				});
				projectId = null;
				return;
			}
			if (e instanceof ApiError && e.status === 403) {
				// A revoked scope is never papered over with stale data.
				loadError = errorText(e);
				loadStatus = 403;
			} else if (silent) {
				refreshError = errorText(e);
			} else {
				loadError = errorText(e);
				loadStatus = e instanceof ApiError ? e.status : null;
			}
		} finally {
			if (gen === loadGen) {
				loading = false;
				refreshing = false;
			}
		}
	}

	async function loadInvites() {
		const gen = ++invitesGen;
		try {
			const rows = await client.taskInvites();
			if (gen !== invitesGen) return;
			invites = rows;
			invitesLoadError = null;
		} catch (e) {
			if (gen !== invitesGen) return;
			invitesLoadError = errorText(e);
		}
	}

	$effect(() => tasksSections.init());

	$effect(() => {
		const v = view;
		const p = projectId;
		void loadWorkspace(v, p);
	});

	// A new view/project is a new list: the scroll container returns to the
	// top instead of stranding the reader halfway down yesterday's rows.
	// The local filter/sort are list-shaping too, so they count.
	$effect(() => {
		void view;
		void projectId;
		void trimmedQuery;
		void sort;
		void status;
		void assignee;
		void priority;
		if (listEl) listEl.scrollTop = 0;
	});

	// The bell's click-through carries /tasks?task=<id>. The route keeps this
	// component mounted across same-route query navigations, so the deep link
	// must be watched, not read once at mount. Closing the drawer clears the
	// param (closeDrawer), which re-arms the next notification for the same id.
	let seenTaskParam: string | null = null;
	$effect(() => {
		const linked = page.url.searchParams.get('task');
		if (linked && linked !== seenTaskParam) {
			seenTaskParam = linked;
			drawerId = linked;
		} else if (!linked) {
			seenTaskParam = null;
		}
	});

	// The palette's tasks verbs (DESIGN §7): registered while this page is the
	// mounted context, cleared on leave. The same store the editor uses — a
	// 403 panel registers nothing, and a scope-less account never sees a verb
	// it cannot run.
	$effect(() => {
		if (!principal || loadError || !workspace) {
			setPageCommands([]);
			return;
		}
		setPageCommands(
			taskCommands({
				view,
				projectId,
				sort,
				status,
				assignee,
				priority,
				assignees,
				filterActive,
				projects,
				tasks: visibleTasks,
				canCreate,
				inviteCount: invites.length,
				setView: (next) => (view = next),
				setProject: (next) => (projectId = next),
				setSort: (next) => (sort = next),
				setStatus: (next) => (status = next),
				setAssignee: (next) => (assignee = next),
				setPriority: (next) => (priority = next),
				clearFilters,
				openTask: (id) => (drawerId = id),
				newTask: () => focusComposer(),
				newProject: () => (newProjectOpen = true),
				reviewInvites: () =>
					document
						.getElementById('task-invites')
						?.scrollIntoView({ behavior: 'smooth', block: 'center' })
			})
		);
		return () => setPageCommands([]);
	});

	onMount(() => {
		void loadInvites();
	});

	function focusComposer() {
		document.querySelector<HTMLInputElement>('[aria-label="New task title"]')?.focus();
	}

	function clearFilters() {
		query = '';
		status = 'all';
		assignee = 'all';
		priority = 'all';
	}

	function closeDrawer() {
		drawerId = null;
		// The bell's click-through lands on /tasks?task=…; closing the drawer
		// clears the claim so a reload does not resurrect a dismissed sheet.
		if (page.url.searchParams.has('task')) {
			const next = new URL(page.url.href);
			next.searchParams.delete('task');
			void replaceState(next, page.state);
		}
	}

	function toggleBand(band: string) {
		if (collapsedBands.has(band)) collapsedBands.delete(band);
		else collapsedBands.add(band);
	}

	async function toggleTask(task: TaskItem) {
		if (!canUpdate || toggling.has(task.id)) return;
		actionError = null;
		toggling.add(task.id);
		try {
			await client.taskToggle(task.id);
			await loadWorkspace(view, projectId, true);
		} catch (e) {
			actionError = errorText(e);
		} finally {
			toggling.delete(task.id);
		}
	}

	async function acceptInvite(invite: TaskInvite) {
		if (inviteBusyId) return;
		inviteBusyId = invite.id;
		inviteActionError = null;
		try {
			const accepted = await client.taskInviteAccept(invite.id);
			flash({
				kind: 'ok',
				title: 'Invitation accepted',
				description: `${accepted.projectName} joined — its tasks are here now`
			});
			// Land in the new project; the view/project effect refetches.
			projectId = accepted.projectId;
			await loadInvites();
		} catch (e) {
			inviteActionError = errorText(e);
			// An expired invite is consumed by the failed accept — re-read the
			// inbox so the row that answered 410 does not linger.
			await loadInvites();
		} finally {
			inviteBusyId = null;
		}
	}

	async function declineInvite(invite: TaskInvite) {
		if (inviteBusyId) return;
		inviteBusyId = invite.id;
		inviteActionError = null;
		try {
			await client.taskInviteDecline(invite.id);
			flash({ kind: 'ok', title: 'Invitation declined' });
			await loadInvites();
		} catch (e) {
			inviteActionError = errorText(e);
			await loadInvites();
		} finally {
			inviteBusyId = null;
		}
	}

	function onProjectDeleted(id: string) {
		if (projectId === id) projectId = null;
		else void loadWorkspace(view, projectId, true);
		void loadInvites();
	}

	function onTaskCreated(task: TaskItem) {
		flash({
			kind: 'ok',
			title: 'Task created',
			description: `${task.title} — ${task.projectName}`
		});
		// The drawer handoff (the retired NewTaskDialog pattern): a task that
		// falls outside the loaded view (My day + a due-less row) must still be
		// inspectable the moment it is created.
		drawerId = task.id;
		void loadWorkspace(view, projectId, true);
	}

	// The whole filter row shares ONE trigger anatomy: the 10px micro label and
	// the 12px value sit on the same baseline (items-center + leading-none), with
	// the same gap and padding — no trigger invents its own rhythm.
	const filterTrigger =
		'inline-flex h-7 w-auto shrink-0 items-center gap-1.5 rounded-md border-border bg-card px-2 text-[12px] leading-none text-foreground hover:border-muted-foreground';
	const filterLabel = 'text-[10px] leading-none tracking-wider text-muted-foreground uppercase';
</script>

<svelte:head>
	<title>Tasks · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 flex-col gap-4">
	<PageHeader {title} {subtitle} />

	{#if !loadError && (invites.length > 0 || invitesLoadError || inviteActionError)}
		<div id="task-invites">
			<InviteBanner
				{invites}
				busyId={inviteBusyId}
				error={inviteActionError}
				loadError={invitesLoadError}
				onretry={() => void loadInvites()}
				onaccept={(invite) => void acceptInvite(invite)}
				ondecline={(invite) => void declineInvite(invite)}
			/>
		</div>
	{/if}

	{#if loadError}
		<div
			class="flex min-h-52 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card p-8 text-center"
		>
			<ListTodo class="size-5 text-muted-foreground/60" aria-hidden="true" />
			{#if loadStatus === 403}
				<p class="text-sm text-foreground">Tasks isn't open to this account.</p>
				<p class="max-w-md text-xs leading-relaxed break-words text-muted-foreground">
					{loadError}
				</p>
				<p class="max-w-md text-xs leading-relaxed text-muted-foreground/70">
					ask an administrator for any of tasks:create · tasks:update · tasks:manage — the workspace
					is lumen's to open
				</p>
			{:else}
				<p class="text-sm text-foreground">couldn't load tasks</p>
				<p class="max-w-md text-xs leading-relaxed break-words text-muted-foreground">
					{loadError}
				</p>
			{/if}
			<Button
				type="button"
				variant="quiet"
				class="px-3 py-1.5"
				onclick={() => void loadWorkspace(view, projectId)}
			>
				Try again
			</Button>
		</div>
	{:else}
		<div class="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:items-stretch lg:gap-4">
			<ProjectSidebar
				{projects}
				selectedId={projectId}
				bind:creating={newProjectOpen}
				loading={loading && workspace === null}
				{canCreate}
				{canManage}
				viewerId={principal?.id ?? ''}
				onselect={(id) => (projectId = id)}
				onChanged={() => void loadWorkspace(view, projectId, true)}
				onDeleted={onProjectDeleted}
			/>

			<div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
				{#if canCreate && projects.length > 0}
					<TaskComposer {projects} {projectId} onCreated={onTaskCreated} />
				{/if}

				<div
					class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border"
				>
					<div class="flex items-center gap-4 self-end" role="group" aria-label="Task view">
						{#each VIEWS as option (option.id)}
							<!-- 40px visible underline inside a 44px hit button (DESIGN-PORTAL
							     §6.1); the visible span owns the underline so the buttons
							     still meet the section's bottom rule. -->
							<button
								type="button"
								onclick={() => (view = option.id)}
								aria-pressed={view === option.id}
								class="touch-target -mb-px inline-flex h-10 items-center border-b-2 px-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none {view ===
								option.id
									? 'border-foreground font-medium text-foreground'
									: 'border-transparent text-muted-foreground hover:text-foreground'}"
							>
								<span
									class="-mb-px flex h-10 items-center border-b-2 text-sm transition-colors {view ===
									option.id
										? 'border-foreground font-medium text-foreground'
										: 'border-transparent text-muted-foreground hover:text-foreground'}"
								>
									{option.label}
								</span>
							</button>
						{/each}
					</div>

					<!-- Desktop: the frame's compact filter row. -->
					<div class="hidden items-center gap-1.5 pb-1 lg:flex">
						<div class="relative w-36">
							<Search
								class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground/60"
								aria-hidden="true"
							/>
							<Input
								type="search"
								bind:value={query}
								aria-label="Find a task"
								placeholder="find a task"
								autocomplete="off"
								class="h-7 w-full py-1 pr-7 pl-7 text-[11px] placeholder:text-muted-foreground/60"
							/>
							{#if query}
								<Button
									type="button"
									variant="soft"
									class="absolute top-1/2 right-1 grid size-5 -translate-y-1/2 place-items-center rounded-full"
									aria-label="Clear the task filter"
									title="Clear filter"
									onclick={() => (query = '')}
								>
									<X class="size-3" aria-hidden="true" />
								</Button>
							{/if}
						</div>

						<Select.Root
							type="single"
							items={[
								{ value: 'all', label: 'anyone' },
								{ value: 'unassigned', label: 'unassigned' },
								...assignees.map((option) => ({ value: option.id, label: option.label }))
							]}
							value={assignee}
							onValueChange={(next) => (assignee = next)}
						>
							<Select.Trigger aria-label="Filter by assignee" class="{filterTrigger} max-w-40">
								<User class="size-3.5 text-muted-foreground" aria-hidden="true" />
								<span class={filterLabel}>Assignee</span>
								<Select.Value />
							</Select.Trigger>
							<Select.Content>
								<Select.Item value="all" label="anyone" />
								<Select.Item value="unassigned" label="unassigned" />
								{#each assignees as option (option.id)}
									<Select.Item value={option.id} label={option.label} />
								{/each}
							</Select.Content>
						</Select.Root>

						<Select.Root
							type="single"
							items={[
								{ value: 'all', label: 'any' },
								{ value: 'high', label: 'high' },
								{ value: 'medium', label: 'medium' },
								{ value: 'low', label: 'low' },
								{ value: 'none', label: 'none' }
							]}
							value={priority}
							onValueChange={(next) => (priority = next as TaskPriorityFilter)}
						>
							<Select.Trigger aria-label="Filter by priority" class={filterTrigger}>
								<Flag class="size-3.5 text-muted-foreground" aria-hidden="true" />
								<span class={filterLabel}>Priority</span>
								<Select.Value />
							</Select.Trigger>
							<Select.Content>
								<Select.Item value="all" label="any" />
								<Select.Item value="high" label="high" />
								<Select.Item value="medium" label="medium" />
								<Select.Item value="low" label="low" />
								<Select.Item value="none" label="none" />
							</Select.Content>
						</Select.Root>

						<Select.Root
							type="single"
							items={[
								{ value: 'all', label: 'any' },
								{ value: 'open', label: 'open' },
								{ value: 'done', label: 'done' }
							]}
							value={status}
							onValueChange={(next) => (status = next as TaskStatusFilter)}
						>
							<Select.Trigger aria-label="Filter by status" class={filterTrigger}>
								<CircleDot class="size-3.5 text-muted-foreground" aria-hidden="true" />
								<span class={filterLabel}>Status</span>
								<Select.Value />
							</Select.Trigger>
							<Select.Content>
								<Select.Item value="all" label="any" />
								<Select.Item value="open" label="open" />
								<Select.Item value="done" label="done" />
							</Select.Content>
						</Select.Root>

						<Select.Root
							type="single"
							items={TASK_SORTS.map((option) => ({ value: option.value, label: option.label }))}
							value={sort}
							onValueChange={(next) => (sort = next as TaskSort)}
						>
							<Select.Trigger aria-label="Sort the tasks" class={filterTrigger}>
								<ArrowUpDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
								<span class={filterLabel}>Sort</span>
								<Select.Value />
							</Select.Trigger>
							<Select.Content>
								{#each TASK_SORTS as option (option.value)}
									<Select.Item value={option.value} label={option.label} />
								{/each}
							</Select.Content>
						</Select.Root>

						{#if filterActive}
							<button
								type="button"
								class="px-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
								onclick={clearFilters}
							>
								Clear
							</button>
						{/if}
					</div>

					<!-- Below lg the filters arrive as the posts/photos bottom sheet. -->
					<Button
						type="button"
						variant="soft"
						class="relative mb-1 h-9 w-11 shrink-0 rounded-md border bg-card transition-colors active:scale-[0.98] lg:hidden {filterCount
							? 'border-brand bg-accent text-foreground'
							: 'border-border text-muted-foreground hover:text-foreground'}"
						bind:ref={filtersTrigger}
						onclick={() => (filtersSheet = true)}
						aria-haspopup="dialog"
						aria-expanded={filtersSheet}
						aria-label={filterCount ? `Open filters, ${filterCount} active` : 'Open filters'}
						title="Filters"
					>
						<SlidersHorizontal class="size-4" />
						{#if filterCount}
							<span
								class="absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 font-mono text-[9px] text-primary-foreground"
								>{filterCount}</span
							>
						{/if}
					</Button>
				</div>

				{#if refreshError}
					<p class="font-mono text-[11px] break-words text-muted-foreground" role="status">
						couldn't refresh — {refreshError} · the list below is the last good read
					</p>
				{/if}
				{#if actionError}
					<p class="font-mono text-[11px] break-words text-danger" role="alert">{actionError}</p>
				{/if}
				{#if refreshing || (loading && workspace !== null)}
					<span
						class="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground"
					>
						<Spinner class="size-3" aria-label="Refreshing tasks" />
						updating
					</span>
				{/if}

				<div
					class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card"
				>
					<div bind:this={listEl} class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
						{#if loading && workspace === null}
							<div
								class="flex flex-col gap-3 p-3"
								role="status"
								aria-busy="true"
								aria-label="Loading tasks"
							>
								{#each [0, 1, 2] as group (group)}
									<div class="flex flex-col gap-2">
										<Skeleton class="h-4 w-32" />
										<Skeleton class="h-10 w-full" />
										<Skeleton class="h-10 w-full" />
									</div>
								{/each}
							</div>
						{:else if projects.length === 0}
							<div class="flex min-h-52 flex-col items-center justify-center gap-3 p-8 text-center">
								<ListTodo class="size-5 text-muted-foreground/60" aria-hidden="true" />
								<div>
									<p class="text-sm text-foreground">No projects yet.</p>
									<p class="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
										{canCreate
											? canManage
												? 'create the first project — then invite the people who share the work.'
												: 'create the first project — tasks live inside it.'
											: 'nothing has been shared with you yet — ask a project admin for an invite.'}
									</p>
								</div>
								{#if canCreate}
									<Button
										type="button"
										variant="primary"
										class="gap-1.5"
										onclick={() => (newProjectOpen = true)}
									>
										<Plus class="size-3.5" aria-hidden="true" />
										New project
									</Button>
								{/if}
							</div>
						{:else if bands.length === 0}
							<div class="flex min-h-40 flex-col items-center justify-center gap-3 p-8 text-center">
								<p class="font-mono text-sm text-muted-foreground">{emptyMessage}</p>
								{#if canCreate && !trimmedQuery}
									<Button
										type="button"
										variant="quiet"
										class="gap-1.5 px-3 py-1.5"
										onclick={() => focusComposer()}
									>
										<Plus class="size-3.5" aria-hidden="true" />
										New task
									</Button>
								{/if}
							</div>
						{:else}
							{#each bands as band (band.band)}
								<section aria-label={band.label}>
									<h2 class="sticky top-0 z-10 bg-muted">
										<button
											type="button"
											aria-expanded={!collapsedBands.has(band.band)}
											onclick={() => toggleBand(band.band)}
											class="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-muted/80 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
										>
											<ChevronDown
												class="size-3.5 shrink-0 text-muted-foreground transition-transform {collapsedBands.has(
													band.band
												)
													? '-rotate-90'
													: ''}"
												aria-hidden="true"
											/>
											<span
												class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
											>
												{band.label}
											</span>
											<span class="ml-auto font-mono text-[10px] text-muted-foreground/80">
												{band.tasks.length}
											</span>
										</button>
									</h2>
									{#if !collapsedBands.has(band.band)}
										<div class="flex flex-col">
											{#each band.tasks as task (task.id)}
												<TaskRow
													{task}
													busy={toggling.has(task.id)}
													canEdit={canUpdate}
													showProject={mixedProjects}
													onopen={() => (drawerId = task.id)}
													ontoggle={() => void toggleTask(task)}
												/>
											{/each}
										</div>
									{/if}
								</section>
							{/each}
						{/if}
					</div>

					<div
						class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 font-mono text-[10px] text-muted-foreground"
					>
						<span>
							{#if view === 'today' && workspace}
								{openLoaded} open · {doneToday} done today
							{:else if workspace}
								showing {visibleTasks.length} of {tasks.length}
							{:else}
								reading the workspace…
							{/if}
						</span>
						<span>
							{#if selectedProject}
								{selectedProject.name} · project tasks
							{:else}
								all projects · filters narrow the loaded view
							{/if}
						</span>
					</div>
				</div>
			</div>
		</div>
	{/if}
</section>

<!-- Phones/tablets: the same filter body in a bottom sheet. -->
<RailDrawer label="Task filters" bind:open={filtersSheet} bind:trigger={filtersTrigger}>
	<TaskFilters
		movable={false}
		{status}
		{assignee}
		{priority}
		{sort}
		{assignees}
		active={filterActive}
		onstatus={(next) => (status = next)}
		onassignee={(next) => (assignee = next)}
		onpriority={(next) => (priority = next)}
		onsort={(next) => (sort = next)}
		onclear={clearFilters}
	/>
</RailDrawer>

<TaskDrawer
	taskId={drawerId}
	canEdit={canUpdate}
	{adminProjectIds}
	viewerId={principal?.id ?? ''}
	onClose={closeDrawer}
	onChanged={() => void loadWorkspace(view, projectId, true)}
/>
