<script lang="ts">
	import { Check, ChevronRight, Plus, Settings } from 'lucide-svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';

	/**
	 * The workspace switcher as a mobile bottom sheet. It is the avatar cap's
	 * only surface: switching, the workspace settings door, and creation all
	 * start here so the dock never grows a second row.
	 */
	interface Workspace {
		id: string;
		name: string;
		role?: string;
	}

	interface Props {
		open?: boolean; // $bindable
		workspaces: Workspace[];
		currentId: string | null;
		onSelect: (id: string) => void;
		onSettings: () => void;
		onNewWorkspace: () => void;
		onClose?: () => void;
		canCreate?: boolean;
	}

	let {
		open = $bindable(false),
		workspaces,
		currentId,
		onSelect,
		onSettings,
		onNewWorkspace,
		onClose,
		canCreate = true
	}: Props = $props();

	function initials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return '·';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
	}

	function pick(id: string) {
		onSelect(id);
		open = false;
	}

	function close() {
		open = false;
	}
</script>

<Sheet.Root bind:open onOpenChange={(next) => !next && onClose?.()}>
	<Sheet.Content
		side="bottom"
		class="max-h-[80dvh] gap-0 border-border bg-card pb-[calc(1rem+env(safe-area-inset-bottom))]"
	>
		<Sheet.Header class="px-5 pt-3 pb-2">
			<Sheet.Title class="font-sans text-lg font-semibold tracking-tight">Workspaces</Sheet.Title>
			<Sheet.Description class="font-sans text-xs leading-relaxed text-muted-foreground">
				Switch the privacy boundary for plans, budgets and expenses.
			</Sheet.Description>
		</Sheet.Header>

		<div class="min-h-0 grow overflow-y-auto overscroll-contain px-3">
			<ul class="flex flex-col gap-1" aria-label="Your workspaces">
				{#each workspaces as workspace (workspace.id)}
					{@const current = workspace.id === currentId}
					<li>
						<button
							type="button"
							aria-current={current ? 'true' : undefined}
							class="flex w-full items-center gap-3 rounded-xl border-2 px-2.5 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none {current
								? 'border-brand bg-accent'
								: 'border-transparent hover:bg-accent/60'}"
							onclick={() => pick(workspace.id)}
						>
							<span
								class="grid size-9 shrink-0 place-items-center rounded-full bg-background text-[11px] font-semibold tracking-wide ring-1 ring-border"
								aria-hidden="true">{initials(workspace.name)}</span
							>
							<span class="flex min-w-0 flex-col">
								<span class="truncate text-sm font-medium">{workspace.name}</span>
								{#if workspace.role}
									<span class="text-[11px] text-muted-foreground">your role: {workspace.role}</span>
								{/if}
							</span>
							<span class="ml-auto shrink-0">
								{#if current}
									<Check size={16} class="text-brand" aria-hidden="true" />
								{:else}
									<ChevronRight size={15} class="text-muted-foreground" aria-hidden="true" />
								{/if}
							</span>
						</button>
					</li>
				{:else}
					<li class="px-2.5 py-3 text-xs text-muted-foreground">No workspaces yet.</li>
				{/each}
			</ul>
		</div>

		<Sheet.Footer
			class="mt-0 flex-col gap-1.5 border-t border-border bg-card/95 backdrop-blur sm:flex-row"
		>
			<button
				type="button"
				class="flex flex-1 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
				onclick={() => {
					close();
					onSettings();
				}}
			>
				<Settings size={16} aria-hidden="true" />
				Workspace settings
			</button>
			{#if canCreate}
				<button
					type="button"
					class="flex flex-1 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
					onclick={() => {
						close();
						onNewWorkspace();
					}}
				>
					<Plus size={16} aria-hidden="true" />
					New workspace
				</button>
			{/if}
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
