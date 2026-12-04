<script lang="ts">
	import { Plus } from 'lucide-svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { TaskItem, TaskMember, TaskPriority, TaskProject } from '#lib/api/types.ts';
	import { PRIORITIES } from '#lib/tasks/labels.ts';
	import { memberLabels } from '#lib/tasks/people.ts';
	import { dueAtFromDate } from '#lib/tasks/dates.ts';
	import TaskDuePicker from './TaskDuePicker.svelte';

	/**
	 * The inline add-task row (DESIGN-PORTAL §14.4, the Tasks frames): the
	 * title is the only field the server insists on. Desktop keeps the four
	 * compact pickers the reference shows (project, priority, due, assignee);
	 * below `md` the row is the input and Add, as on the phone, and the
	 * defaults (the selected project, no priority, no due, unassigned) are
	 * edited later in the drawer. Every failure renders lumen's copy.
	 */
	interface Props {
		projects: TaskProject[];
		/** The page's selected project, or null for the whole workspace. */
		projectId: string | null;
		onCreated: (task: TaskItem) => void;
	}

	let { projects, projectId, onCreated }: Props = $props();

	// The default project follows the page's filter; a vanished filter falls
	// back to the first project (the same honest order lumen returned). A
	// pick in the row overrides it until the row unmounts.
	const defaultProject = $derived(
		projects.some((p) => p.id === projectId) ? (projectId as string) : (projects[0]?.id ?? '')
	);
	let chosenOverride = $state<string | null>(null);
	const chosenProject = $derived(chosenOverride ?? defaultProject);

	let title = $state('');
	let priority = $state<TaskPriority>('none');
	let due = $state('');
	let assignee = $state('unassigned');
	let busy = $state(false);
	let error = $state<string | null>(null);

	let members = $state<TaskMember[]>([]);
	let membersError = $state<string | null>(null);
	let membersGen = 0;

	const assigneeItems = $derived.by(() => {
		const labels = memberLabels(members);
		return [
			{ value: 'unassigned', label: 'Unassigned' },
			...members.map((member) => ({
				value: member.userId,
				label: labels.get(member.userId) ?? member.name
			}))
		];
	});

	async function loadMembers(pid: string) {
		const gen = ++membersGen;
		membersError = null;
		try {
			const rows = await client.taskMembers(pid);
			if (gen !== membersGen) return;
			members = rows;
		} catch (e) {
			if (gen !== membersGen) return;
			members = [];
			membersError = errorText(e);
		}
	}

	// Roster follows the chosen project; a fast switch can never paint the
	// previous project's people (the generation guard).
	$effect(() => {
		const pid = chosenProject;
		assignee = 'unassigned';
		if (!pid) {
			members = [];
			return;
		}
		void loadMembers(pid);
	});

	async function submit() {
		const nextTitle = title.trim();
		if (!nextTitle || !chosenProject || busy) return;
		busy = true;
		error = null;
		try {
			const task = await client.taskCreate({
				projectId: chosenProject,
				title: nextTitle,
				priority,
				dueAt: due ? dueAtFromDate(due) : null,
				assignedTo: assignee === 'unassigned' ? null : assignee
			});
			title = '';
			onCreated(task);
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}

	const trigger =
		'h-8 w-auto shrink-0 gap-1.5 rounded-md border-border bg-card px-2.5 text-xs text-foreground hover:border-muted-foreground';
	const field = 'text-[10px] tracking-widest text-muted-foreground uppercase';
</script>

<div class="flex shrink-0 flex-col gap-1.5">
	<form
		class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 focus-within:border-brand/60"
		onsubmit={(e) => {
			e.preventDefault();
			void submit();
		}}
	>
		<Plus class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
		<Input
			bind:value={title}
			aria-label="New task title"
			placeholder="Add a task title…"
			autocomplete="off"
			class="h-8 min-w-40 flex-1 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
		/>

		<!-- The frame's four compact pickers are a desktop affordance; the phone
		     row is the title and Add. -->
		<div class="hidden items-center gap-1.5 md:flex">
			<Select.Root
				type="single"
				items={projects.map((p) => ({
					value: p.id,
					label: p.completedAt ? `${p.name} · completed` : p.name
				}))}
				value={chosenProject}
				onValueChange={(next) => (chosenOverride = next)}
			>
				<Select.Trigger aria-label="Project for the new task" class="{trigger} max-w-40">
					<Select.Value />
				</Select.Trigger>
				<Select.Content>
					{#each projects as project (project.id)}
						<Select.Item
							value={project.id}
							label={project.completedAt ? `${project.name} · completed` : project.name}
						/>
					{/each}
				</Select.Content>
			</Select.Root>

			<Select.Root
				type="single"
				items={PRIORITIES}
				value={priority}
				onValueChange={(next) => (priority = next as TaskPriority)}
			>
				<Select.Trigger aria-label="Priority for the new task" class={trigger}>
					<span class={field}>Priority</span>
					<Select.Value />
				</Select.Trigger>
				<Select.Content>
					{#each PRIORITIES as option (option.value)}
						<Select.Item value={option.value} label={option.label} />
					{/each}
				</Select.Content>
			</Select.Root>

			<div class="w-36 shrink-0">
				<TaskDuePicker
					value={due}
					label="Due date for the new task"
					compact={true}
					onchange={(next) => (due = next)}
				/>
			</div>

			<Select.Root
				type="single"
				items={assigneeItems}
				value={assignee}
				onValueChange={(next) => (assignee = next)}
			>
				<Select.Trigger aria-label="Assignee for the new task" class="{trigger} max-w-36">
					<Select.Value />
				</Select.Trigger>
				<Select.Content>
					{#each assigneeItems as option (option.value)}
						<Select.Item value={option.value} label={option.label} />
					{/each}
				</Select.Content>
			</Select.Root>
		</div>

		<Button
			type="submit"
			variant="primary"
			size="mobile"
			class="ml-auto h-8 shrink-0 bg-foreground px-4 text-background hover:bg-foreground/90"
			disabled={!title.trim() || !chosenProject || busy}
		>
			{busy ? 'Adding…' : 'Add'}
		</Button>
	</form>

	{#if error}
		<p class="px-1 font-mono text-[11px] break-words text-danger" role="alert">{error}</p>
	{:else if membersError}
		<p class="px-1 font-mono text-[10px] break-words text-muted-foreground/70">
			roster unavailable — {membersError} · the task can still be added unassigned
		</p>
	{/if}
</div>
