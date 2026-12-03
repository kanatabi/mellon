<script lang="ts">
	import { Check, ListChecks, MessageSquare } from 'lucide-svelte';
	import type { TaskItem } from '#lib/api/types.ts';
	import { dueLabel, fullDateLabel, isOverdue } from '#lib/tasks/dates.ts';
	import PriorityBadge from './PriorityBadge.svelte';

	interface Props {
		task: TaskItem;
		/** A toggle is in flight — the box dims, the row stays readable. */
		busy: boolean;
		/** tasks:update. Without it the box is a status glyph, not a door. */
		canEdit: boolean;
		/** The loaded view mixes projects (no project filter): name the row's
		 *  project, because the band headers no longer do. */
		showProject?: boolean;
		onopen: () => void;
		ontoggle: () => void;
	}

	let { task, busy, canEdit, showProject = false, onopen, ontoggle }: Props = $props();

	const overdue = $derived(isOverdue(task));
	const due = $derived(dueLabel(task.dueAt));
	const initial = $derived(task.assigneeName?.slice(0, 1).toUpperCase() ?? '');
	const dueTone = $derived(
		task.done ? 'text-muted-foreground/60' : overdue ? 'text-accent-amber' : 'text-muted-foreground'
	);
</script>

<div
	class="group relative flex items-start gap-3 border-b border-border/60 px-3 py-2.5 transition-colors last:border-b-0 focus-within:bg-accent/30 hover:bg-accent/30 md:items-center"
	data-done={task.done ? 'true' : undefined}
>
	{#if canEdit}
		<button
			type="button"
			role="checkbox"
			aria-checked={task.done}
			aria-label={task.done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
			disabled={busy}
			onclick={ontoggle}
			class="touch-target relative z-10 mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none disabled:opacity-50 md:mt-0 {task.done
				? 'border-brand bg-brand text-primary-foreground'
				: 'border-muted-foreground/50 text-transparent hover:border-brand/60 hover:text-brand/50'} {busy
				? 'animate-pulse'
				: ''}"
		>
			<Check class="size-3" aria-hidden="true" />
		</button>
	{:else}
		<span
			class="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[5px] border md:mt-0 {task.done
				? 'border-brand/50 text-brand'
				: 'border-muted-foreground/50 text-transparent'}"
			aria-hidden="true"
		>
			<Check class="size-3" />
		</span>
		<span class="sr-only">{task.done ? 'done' : 'open'}</span>
	{/if}

	<div class="min-w-0 flex-1">
		<div class="flex items-start justify-between gap-3">
			<button
				type="button"
				onclick={onopen}
				class="block min-w-0 truncate text-left text-sm leading-5 font-medium after:absolute after:inset-0 after:content-[''] focus-visible:underline focus-visible:outline-none {task.done
					? 'text-muted-foreground line-through'
					: 'text-foreground'}"
			>
				{task.title}
			</button>
			<span
				class="shrink-0 font-mono text-[11px] {dueTone} md:hidden"
				title={fullDateLabel(task.dueAt)}
			>
				{due}
			</span>
		</div>

		<div
			class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-muted-foreground"
		>
			<PriorityBadge priority={task.priority} />
			<span class="inline-flex items-center gap-1 md:hidden" title="{task.commentCount} comments">
				{task.commentCount}
				{task.commentCount === 1 ? 'comment' : 'comments'}
			</span>
			<span class="hidden items-center gap-1 md:inline-flex" title="{task.commentCount} comments">
				<MessageSquare class="size-3" aria-hidden="true" />
				<span class="sr-only">comments</span>
				{task.commentCount}
			</span>
			<span
				class="inline-flex items-center gap-1"
				title="{task.subtaskDone} of {task.subtaskCount} checklist items done"
			>
				<ListChecks class="size-3" aria-hidden="true" />
				<span class="sr-only">checklist done</span>
				{task.subtaskDone}/{task.subtaskCount}
			</span>
			{#if showProject}
				<span class="max-w-40 truncate">{task.projectName}</span>
			{/if}
			{#if task.assigneeName}
				<span class="inline-flex items-center gap-1 md:hidden">{task.assigneeName}</span>
			{/if}
		</div>
	</div>

	<div class="hidden shrink-0 items-center gap-3 font-mono text-[10px] md:flex">
		<span class="font-mono text-[11px] {dueTone}" title={fullDateLabel(task.dueAt)}>{due}</span>
		{#if task.assigneeName}
			<span
				class="grid size-5 place-items-center rounded-full bg-brand/15 text-[9px] font-bold text-brand uppercase"
				title={task.assigneeName}
			>
				{initial}<span class="sr-only">{task.assigneeName}</span>
			</span>
		{/if}
	</div>
</div>
