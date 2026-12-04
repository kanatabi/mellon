<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * The page header (DESIGN-PORTAL §3.2/§4.3): the title block every screen
	 * opens with. The optional `crumb` and `eyebrow` sit ABOVE the title row
	 * (the 390 crumb ref: crumb at the top, title and its verb below), never
	 * beside the action. `lead` is the inline variant: a real control that
	 * opens the title row itself (the photo detail's parent hop, framed
	 * inline with the headline). The title row is a row at every width: left
	 * column (min-w-0) carries the 24/34 Inter 600 title and subtitle, right
	 * zone (shrink-0) carries the actions. Below `sm` the action zone
	 * top-aligns with the title; from `sm` it bottom-aligns with the copy
	 * block (§11.2). The title is the page's single h1. Fraunces is reserved
	 * for the wordmark and the login/setup headings (§11.2).
	 */
	interface Props {
		title: string;
		subtitle?: string;
		/** Quiet group label above the title row (a real label, not decoration). */
		eyebrow?: string;
		/** The in-page parent crumb (sub-pages only). */
		crumb?: Snippet;
		/** Inline lead control inside the title row (the photo detail's back hop). */
		lead?: Snippet;
		/** Right-side actions: real controls, keyboard-reachable at the call site. */
		actions?: Snippet;
		class?: string;
	}

	let { title, subtitle, eyebrow, crumb, lead, actions, class: className }: Props = $props();
</script>

<header data-slot="page-header" class={cn('flex flex-col gap-2', className)}>
	{#if crumb || eyebrow}
		<div data-slot="page-header-meta" class="flex min-w-0 flex-col gap-0.5">
			{#if crumb}
				<div class="min-w-0">
					{@render crumb()}
				</div>
			{/if}
			{#if eyebrow}
				<p
					class="text-[11px] leading-[15px] font-medium tracking-widest text-muted-foreground uppercase"
				>
					{eyebrow}
				</p>
			{/if}
		</div>
	{/if}
	<div
		data-slot="page-header-row"
		class="flex flex-row items-start justify-between gap-3 sm:items-end sm:gap-4"
	>
		<div class="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
			{#if lead}
				<div data-slot="page-header-lead" class="shrink-0">
					{@render lead()}
				</div>
			{/if}
			<div class="flex min-w-0 flex-col gap-1">
				<h1 class="text-2xl leading-[34px] font-semibold tracking-tight text-foreground">
					{title}
				</h1>
				{#if subtitle}
					<p class="max-w-2xl text-[13px] leading-[18px] text-muted-foreground">{subtitle}</p>
				{/if}
			</div>
		</div>
		{#if actions}
			<div
				data-slot="page-header-actions"
				class="flex shrink-0 flex-wrap items-center justify-end gap-2"
			>
				{@render actions()}
			</div>
		{/if}
	</div>
</header>
