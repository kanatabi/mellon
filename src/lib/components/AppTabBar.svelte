<script lang="ts">
	import { Plus } from 'lucide-svelte';

	interface AppTabItem {
		id: string;
		label: string;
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
		class="relative mx-auto grid max-w-lg"
		style={`grid-template-columns: repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))`}
	>
		{#if onFab && fabLabel}
			<button
				type="button"
				aria-label={fabLabel}
				class="absolute -top-6 right-3 grid size-12 place-items-center rounded-full bg-brand text-white shadow-lg focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
				onclick={onFab}
			>
				<Plus size={22} strokeWidth={2} />
			</button>
		{/if}
		{#each items as item (item.id)}
			<button
				type="button"
				class="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[10px] leading-tight {active ===
				item.id
					? 'font-medium text-brand'
					: 'text-muted-foreground'}"
				aria-current={active === item.id ? 'page' : undefined}
				onclick={() => onSelect(item.id)}
			>
				{item.label}
			</button>
		{/each}
	</div>
</nav>
