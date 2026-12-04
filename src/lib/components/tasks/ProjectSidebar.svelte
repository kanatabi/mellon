<script lang="ts">
	import { Layers, MoreHorizontal, Plus } from 'lucide-svelte';
	import { Skeleton } from '#lib/components/ui/skeleton/index.js';
	import type { TaskProject } from '#lib/api/types.ts';
	import { flash } from '#lib/flash.svelte.ts';
	import NewProjectDialog from './NewProjectDialog.svelte';
	import ProjectSettingsDialog from './ProjectSettingsDialog.svelte';

	/**
	 * The projects rail (the Tasks frames): a card on desktop, a horizontal
	 * chip strip below `lg`. It carries the project filter, the new-project
	 * door (tasks:create) and the per-project settings menu (tasks:manage +
	 * project admin). The dialog owns the write; this rail owns the flash and
	 * the selection.
	 */
	interface Props {
		projects: TaskProject[];
		selectedId: string | null;
		/** Bindable so an empty-state button can open the create dialog. */
		creating?: boolean;
		/** The first workspace read is still in flight. */
		loading: boolean;
		canCreate: boolean;
		canManage: boolean;
		/** The signed-in principal (the roster's "you" marker). */
		viewerId: string;
		onselect: (id: string | null) => void;
		onChanged: () => void;
		onDeleted: (id: string) => void;
	}

	let {
		projects,
		selectedId,
		creating = $bindable(false),
		loading,
		canCreate,
		canManage,
		viewerId,
		onselect,
		onChanged,
		onDeleted
	}: Props = $props();

	let settingsId = $state<string | null>(null);

	const settingsProject = $derived(projects.find((p) => p.id === settingsId) ?? null);
	const totals = $derived(
		projects.reduce(
			(acc, p) => ({ open: acc.open + p.openCount, tasks: acc.tasks + p.taskCount }),
			{ open: 0, tasks: 0 }
		)
	);

	// A role can change under the dialog (self-demotion, or another admin's
	// edit landing on the next refresh). The door closes with the grant.
	$effect(() => {
		if (settingsProject && settingsProject.role !== 'admin') settingsId = null;
	});

	function projectCreated(created: TaskProject) {
		creating = false;
		flash({
			kind: 'ok',
			title: 'Project created',
			description: canManage
				? `${created.name} — invite the people who share the work`
				: created.name
		});
		onselect(created.id);
	}

	function projectDeleted(id: string) {
		settingsId = null;
		onDeleted(id);
	}

	// Phones: the strip scrolls sideways, so every chip sizes to its label
	// (shrink-0). A `flex-1` chip there collapsed long names into "Pers…" —
	// the width belongs to the text, not to the viewport. The chip box is a
	// definite 36px (`max-lg:h-9`, the filter-chip contract) and the strip's
	// py-1 keeps the 44px touch-target frame inside the scrollport instead
	// of clipping it. Desktop: the row fills the card minus the settings
	// door (lg:flex-1 + min-w-0); a `w-full` row plus a 28px door overflowed
	// the card's padding box.
	const row =
		'flex max-lg:h-9 shrink-0 items-center gap-2 rounded-md border px-3 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:min-w-0 lg:px-2 lg:py-1.5';
	const selected = 'border-brand bg-accent text-foreground';
	const idle =
		'border-border text-muted-foreground hover:border-muted-foreground hover:text-foreground lg:border-transparent lg:hover:border-transparent lg:hover:bg-muted/60';
</script>

<aside class="min-w-0 shrink-0 lg:w-64" aria-label="Projects">
	<div
		class="-mx-1 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-1 py-1 lg:mx-0 lg:h-full lg:flex-col lg:gap-0.5 lg:overflow-visible lg:rounded-lg lg:border lg:border-border lg:bg-card lg:p-2 lg:px-2 [&::-webkit-scrollbar]:hidden"
		role="group"
		aria-label="Filter by project"
	>
		<div class="hidden items-center justify-between gap-2 px-1 pb-1 lg:flex">
			<p class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
				projects
			</p>
			{#if canCreate && !loading}
				<button
					type="button"
					class="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
					onclick={() => (creating = true)}
				>
					<Plus class="size-3" aria-hidden="true" />
					New
				</button>
			{/if}
		</div>

		{#if loading && projects.length === 0}
			<div class="flex gap-1.5" aria-busy="true" aria-label="Loading projects">
				{#each [0, 1, 2] as i (i)}
					<Skeleton class="h-9 w-24 shrink-0 rounded-md lg:h-9 lg:w-full" />
				{/each}
			</div>
		{:else}
			<button
				type="button"
				aria-current={selectedId === null ? 'true' : undefined}
				onclick={() => onselect(null)}
				class="{row} max-lg:touch-target lg:w-full lg:flex-none {selectedId === null
					? selected
					: idle}"
			>
				<Layers
					class="size-4 shrink-0 {selectedId === null ? 'text-brand' : 'text-muted-foreground'}"
					aria-hidden="true"
				/>
				<span class="truncate text-sm lg:min-w-0 lg:flex-1">All projects</span>
				<span
					class="shrink-0 font-mono text-[10px] tabular-nums {selectedId === null
						? 'text-brand'
						: 'text-muted-foreground'}"
				>
					{totals.open}/{totals.tasks}
				</span>
			</button>

			{#each projects as project (project.id)}
				<div class="flex shrink-0 items-center gap-0.5 lg:w-full lg:min-w-0">
					<button
						type="button"
						aria-current={selectedId === project.id ? 'true' : undefined}
						onclick={() => onselect(project.id)}
						class="{row} max-lg:touch-target lg:flex-1 {selectedId === project.id
							? selected
							: idle}"
						title="{project.openCount} open of {project.taskCount} tasks"
					>
						<Layers
							class="size-4 shrink-0 {selectedId === project.id
								? 'text-brand'
								: 'text-muted-foreground'}"
							aria-hidden="true"
						/>
						<span class="lg:min-w-0 lg:flex-1">
							<span class="block truncate text-sm">{project.name}</span>
							<span class="hidden truncate font-mono text-[10px] text-muted-foreground lg:block">
								{project.openCount}/{project.taskCount} · {project.role}{project.completedAt
									? ' · completed'
									: ''}
							</span>
						</span>
						<span
							class="shrink-0 font-mono text-[10px] tabular-nums lg:hidden {selectedId ===
							project.id
								? 'text-brand'
								: 'text-muted-foreground'}"
						>
							{project.openCount}/{project.taskCount}
						</span>
					</button>
					{#if canManage && project.role === 'admin'}
						<button
							type="button"
							aria-label="Project settings for {project.name}"
							title="Project settings"
							class="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none max-lg:touch-target lg:size-7"
							onclick={() => (settingsId = project.id)}
						>
							<MoreHorizontal class="size-3.5" aria-hidden="true" />
						</button>
					{/if}
				</div>
			{/each}

			{#if canCreate && !loading}
				<button
					type="button"
					class="flex shrink-0 items-center gap-1 rounded-md border border-dashed border-border px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none max-lg:touch-target max-lg:h-9 lg:mt-1 lg:border-0 lg:px-2 lg:text-xs"
					onclick={() => (creating = true)}
				>
					<Plus class="size-3" aria-hidden="true" />
					New project
				</button>
			{/if}
		{/if}

		<p
			class="mt-auto hidden px-1 pt-3 text-[10px] leading-relaxed text-muted-foreground/70 lg:block"
		>
			projects are the privacy boundary; members and tasks live inside.
		</p>
	</div>

	{#if projects.length === 0 && !loading}
		<p class="mt-1 text-xs leading-relaxed text-muted-foreground/70">
			no projects yet{canCreate ? ' — start one above' : ' — an admin can invite you to one'}
		</p>
	{/if}
</aside>

{#if creating}
	<NewProjectDialog onClose={() => (creating = false)} onCreated={projectCreated} />
{/if}

{#if settingsProject}
	<ProjectSettingsDialog
		project={settingsProject}
		{viewerId}
		onClose={() => (settingsId = null)}
		{onChanged}
		onDeleted={projectDeleted}
	/>
{/if}
