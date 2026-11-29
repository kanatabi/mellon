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
	}

	let { items, active, onSelect, fabLabel, onFab }: Props = $props();
</script>

<nav
	aria-label="App sections"
	class="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
>
	<div
		class="relative mx-auto grid max-w-lg pt-6"
		style={`grid-template-columns: repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))`}
	>
		{#if onFab && fabLabel}
			<button
				type="button"
				aria-label={fabLabel}
				class="absolute -top-6 left-1/2 grid size-12 -translate-x-1/2 place-items-center rounded-full bg-brand text-primary-foreground shadow-lg focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
				onclick={onFab}
			>
				<Plus size={22} strokeWidth={2} />
			</button>
		{/if}
		{#each items as item (item.id)}
			<button
				type="button"
				aria-label={item.label}
				class="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 leading-tight {active ===
				item.id
					? 'font-medium text-brand'
					: 'text-muted-foreground'}"
				aria-current={active === item.id ? 'page' : undefined}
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
					class="mt-0.5 size-1 rounded-full {active === item.id ? 'bg-brand' : 'bg-transparent'}"
				></span>
			</button>
		{/each}
	</div>
</nav>
