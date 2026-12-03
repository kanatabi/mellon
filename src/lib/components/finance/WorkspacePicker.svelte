<script lang="ts">
	import { Check, ChevronDown, Plus, Settings } from 'lucide-svelte';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import WorkspaceSheet from '#lib/components/finance/WorkspaceSheet.svelte';

	/**
	 * The workspace chip. At desktop it opens the anchored context popover from
	 * the Finance frame; below `lg` the same chip opens the bottom sheet, so
	 * one trigger size never has to become a drawer at a desk.
	 */
	interface Workspace {
		id: string;
		name: string;
		role?: string;
	}

	interface Props {
		workspaces: Workspace[];
		currentId: string | null;
		onSelect: (id: string) => void;
		onSettings: () => void;
		onNewWorkspace: () => void;
		canCreate?: boolean;
	}

	let {
		workspaces,
		currentId,
		onSelect,
		onSettings,
		onNewWorkspace,
		canCreate = true
	}: Props = $props();

	let menuOpen = $state(false);
	let sheetOpen = $state(false);

	const current = $derived(workspaces.find((workspace) => workspace.id === currentId) ?? null);

	function initials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return '·';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
	}

	function pick(id: string) {
		onSelect(id);
		menuOpen = false;
		sheetOpen = false;
	}

	function openSettings() {
		menuOpen = false;
		sheetOpen = false;
		onSettings();
	}

	function openCreate() {
		menuOpen = false;
		sheetOpen = false;
		onNewWorkspace();
	}

	// Shared chip body: the 36px control the desktop trigger and the mobile
	// dialog trigger both paint.
	const chipClass =
		'inline-flex h-9 max-w-56 items-center gap-2 rounded-lg border border-border bg-card px-2 transition-colors group-hover:bg-accent/60 motion-reduce:transition-none';
</script>

{#snippet chipBody()}
	<span
		class="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[10px] font-semibold"
		aria-hidden="true">{current ? initials(current.name) : '·'}</span
	>
	<span class="min-w-0 truncate text-xs font-medium">{current?.name ?? 'Workspace'}</span>
	<ChevronDown size={13} class="shrink-0 text-muted-foreground" aria-hidden="true" />
{/snippet}

<Popover.Root bind:open={menuOpen}>
	<Popover.Trigger
		class="group hidden h-11 shrink-0 items-center rounded-lg focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:inline-flex"
		aria-label={`Workspace: ${current?.name ?? 'none'}`}
	>
		<span class={chipClass}>
			{@render chipBody()}
		</span>
	</Popover.Trigger>
	<Popover.Content
		align="end"
		sideOffset={8}
		class="w-72 gap-0 rounded-lg border border-border bg-popover p-0 shadow-lg ring-0"
	>
		<div class="flex items-center justify-between px-3 pt-3 pb-1.5">
			<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
				>Workspaces</span
			>
			<span class="text-[10px] text-muted-foreground">switch context</span>
		</div>
		<ul class="flex flex-col gap-0.5 px-1.5 pb-1.5" aria-label="Your workspaces">
			{#each workspaces as workspace (workspace.id)}
				{@const active = workspace.id === currentId}
				<li>
					<button
						type="button"
						aria-current={active ? 'true' : undefined}
						class="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none {active
							? 'bg-accent'
							: 'hover:bg-accent/60'}"
						onclick={() => pick(workspace.id)}
					>
						<span
							class="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold"
							aria-hidden="true">{initials(workspace.name)}</span
						>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="truncate text-xs font-medium">{workspace.name}</span>
							{#if workspace.role}
								<span class="text-[10px] text-muted-foreground">your role: {workspace.role}</span>
							{/if}
						</span>
						{#if active}
							<Check size={14} class="shrink-0 text-brand" aria-hidden="true" />
						{/if}
					</button>
				</li>
			{:else}
				<li class="px-2 py-2 text-xs text-muted-foreground">No workspaces yet.</li>
			{/each}
		</ul>
		<div class="flex flex-col gap-0.5 border-t border-border px-1.5 py-1.5">
			{#if canCreate}
				<button
					type="button"
					class="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
					onclick={openCreate}
				>
					<span
						class="grid size-7 shrink-0 place-items-center rounded-full bg-accent"
						aria-hidden="true"><Plus size={14} /></span
					>
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="text-xs font-medium">New workspace</span>
						<span class="text-[10px] text-muted-foreground">name only</span>
					</span>
				</button>
			{/if}
			<button
				type="button"
				class="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
				onclick={openSettings}
			>
				<span class="grid size-7 shrink-0 place-items-center" aria-hidden="true"
					><Settings size={15} /></span
				>
				Workspace settings
			</button>
		</div>
	</Popover.Content>
</Popover.Root>

<button
	type="button"
	aria-haspopup="dialog"
	aria-expanded={sheetOpen}
	aria-label={`Workspace: ${current?.name ?? 'none'}`}
	class="group inline-flex h-11 shrink-0 items-center rounded-lg focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none lg:hidden"
	onclick={() => (sheetOpen = true)}
>
	<span class={chipClass}>
		{@render chipBody()}
	</span>
</button>

<WorkspaceSheet
	bind:open={sheetOpen}
	{workspaces}
	{currentId}
	onSelect={pick}
	onSettings={openSettings}
	onNewWorkspace={openCreate}
	{canCreate}
/>
