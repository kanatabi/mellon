<script lang="ts">
	import type { FinanceView } from '#lib/finance/views.ts';

	/**
	 * The Finance view strip. One tab per readable `FinanceView`; the page owns
	 * the URL (`?view=`) and passes its current effective view down. The strip
	 * scrolls horizontally instead of wrapping, so the six labels never squeeze
	 * the page or leave a clipped primary action on a phone.
	 *
	 * Shape: 40px visible tab (the inner span) inside a 44px hit button.
	 * Active state is ink text plus the underline shape, not accent alone.
	 */
	interface Props {
		items: Array<{ id: FinanceView; label: string }>;
		active: FinanceView | null;
		onSelect: (id: FinanceView) => void;
	}

	let { items, active, onSelect }: Props = $props();

	let strip = $state<HTMLElement | null>(null);

	// A narrow screen can only show part of the strip; keep the active tab in
	// view when the URL lands on Budget or Settings directly.
	$effect(() => {
		const current = active;
		if (!current) return;
		const tab = strip?.querySelector<HTMLElement>('[aria-current="page"]');
		tab?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	});
</script>

<nav
	bind:this={strip}
	aria-label="Finance views"
	class="flex min-w-0 [scrollbar-width:none] items-center gap-0.5 overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden"
>
	{#each items as item (item.id)}
		<button
			type="button"
			aria-current={active === item.id ? 'page' : undefined}
			class="group inline-flex h-11 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			onclick={() => onSelect(item.id)}
		>
			<span
				class="flex h-10 items-center border-b-2 px-2.5 text-[13px] whitespace-nowrap transition-colors motion-reduce:transition-none {active ===
				item.id
					? 'border-foreground font-medium text-foreground'
					: 'border-transparent text-muted-foreground group-hover:text-foreground'}"
			>
				{item.label}
			</span>
		</button>
	{/each}
</nav>
