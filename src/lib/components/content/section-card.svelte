<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * The house card shell (DESIGN-PORTAL §3.3/§6.4): 8px radius, `bg/card`
	 * and a 1px `border` hairline, flat (no shadow). An optional header holds
	 * the 14px section title, an 11px muted description and right-side
	 * actions; the children render in the body. A titled card labels itself
	 * for assistive tech; an untitled card is a plain shell. Padding follows
	 * the 16px inner gutter; the card owns no hover or decorative chrome.
	 */
	interface Props {
		title?: string;
		description?: string;
		/** Header-right actions: real controls, keyboard-reachable at the call site. */
		actions?: Snippet;
		children?: Snippet;
		class?: string;
	}

	let { title, description, actions, children, class: className }: Props = $props();

	const uid = $props.id();
	const titleId = `section-card-${uid}-title`;
	const hasHeader = $derived(Boolean(title || description || actions));
</script>

<section
	data-slot="section-card"
	aria-labelledby={title ? titleId : undefined}
	class={cn('rounded-lg border border-border bg-card', className)}
>
	{#if hasHeader}
		<header class="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-3">
			<div class="flex min-w-0 flex-col gap-0.5">
				{#if title}
					<h2 id={titleId} class="text-sm leading-5 font-semibold text-foreground">
						{title}
					</h2>
				{/if}
				{#if description}
					<p class="text-[11px] leading-[15px] text-muted-foreground">{description}</p>
				{/if}
			</div>
			{#if actions}
				<div class="flex shrink-0 flex-wrap items-center gap-2">
					{@render actions()}
				</div>
			{/if}
		</header>
	{/if}
	{#if children}
		<div class={hasHeader ? 'px-4 pb-4' : 'p-4'}>
			{@render children()}
		</div>
	{/if}
</section>
