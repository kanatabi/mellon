<script lang="ts">
	import { Plus } from 'lucide-svelte';

	interface AppTabItem {
		id: string;
		label: string;
		/** Icon-only tabs: the label stays the accessible name. */
		icon?: typeof Plus;
	}

	interface Props {
		items: AppTabItem[];
		active: string;
		onSelect: (id: string) => void;
		fabLabel?: string;
		onFab?: () => void;
		/** The workspace avatar is the dock's left cap. */
		workspaceLabel?: string;
		workspaceInitials?: string;
		onWorkspace?: () => void;
	}

	let {
		items,
		active,
		onSelect,
		fabLabel,
		onFab,
		workspaceLabel,
		workspaceInitials,
		onWorkspace
	}: Props = $props();

	const activeIndex = $derived(items.findIndex((item) => item.id === active));
	const columns = $derived(Math.max(items.length, 1));
	const showAvatar = $derived(Boolean(onWorkspace && workspaceInitials));
</script>

<nav
	aria-label="App sections"
	class="fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)] lg:hidden"
>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-background via-background/90 to-transparent"
	></div>
	<div class="relative z-10 mx-auto flex max-w-md items-center justify-center gap-2 px-2 pb-3">
		<div
			data-dock
			class="flex min-w-0 items-center gap-1 rounded-3xl border border-border/80 bg-card/95 p-1.5 shadow-xl backdrop-blur-md"
		>
			{#if showAvatar}
				<button
					type="button"
					aria-label={`Workspace: ${workspaceLabel ?? 'workspace'}`}
					class="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold tracking-wide text-foreground ring-1 ring-border transition-colors hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none motion-reduce:transition-none"
					onclick={onWorkspace}
				>
					{workspaceInitials}
				</button>
			{/if}

			{#if items.length > 0}
				{#if showAvatar}
					<span data-dock-divider aria-hidden="true" class="mx-0.5 h-7 w-px shrink-0 bg-border"
					></span>
				{/if}
				<div
					class="relative grid items-center"
					style={`grid-template-columns: repeat(${columns}, minmax(0, 1fr))`}
				>
					<!-- The active pill slides between equal-width icon slots; it is a
					     shape cue, so the active tab stays legible without color. A view
					     with no dock slot (Settings) has no index and paints nothing. -->
					{#if activeIndex >= 0}
						<span
							data-active-pill
							aria-hidden="true"
							class="pointer-events-none absolute inset-0 rounded-full bg-accent shadow-inner transition-transform duration-300 ease-out motion-reduce:transition-none"
							style={`width: ${100 / columns}%; transform: translateX(${activeIndex * 100}%)`}
						></span>
					{/if}
					{#each items as item, index (item.id)}
						<button
							type="button"
							aria-label={item.label}
							class="relative z-10 grid size-11 place-items-center rounded-full text-muted-foreground transition-[color,transform] duration-200 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none motion-reduce:transition-none {activeIndex ===
							index
								? 'scale-110 text-brand'
								: ''}"
							aria-current={activeIndex === index ? 'page' : undefined}
							onclick={() => onSelect(item.id)}
						>
							{#if item.icon}
								<item.icon size={20} strokeWidth={1.75} />
							{:else}
								<span class="text-[10px]">{item.label}</span>
							{/if}
							<span
								data-active-dot
								aria-hidden="true"
								class="absolute bottom-1 size-1 rounded-full transition-colors {activeIndex ===
								index
									? 'bg-brand'
									: 'bg-transparent'}"
							></span>
						</button>
					{/each}
				</div>
			{/if}
		</div>

		{#if onFab && fabLabel}
			<!-- A separate FAB, not a notch in the dock: the two never overlap. -->
			<button
				type="button"
				data-fab
				aria-label={fabLabel}
				class="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-primary-foreground shadow-xl transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none motion-reduce:transform-none motion-reduce:transition-none"
				onclick={onFab}
			>
				<Plus size={22} strokeWidth={2} />
			</button>
		{/if}
	</div>
</nav>
