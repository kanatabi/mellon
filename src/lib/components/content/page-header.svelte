<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * The page header (DESIGN-PORTAL §3.2/§4.3): the title block every screen
	 * opens with. Title (24/34 Fraunces 600) and optional subtitle sit left;
	 * the action snippet owns the right edge and bottom-aligns with the block
	 * on desktop. Below `sm` the two stack (390 phone), so actions drop under
	 * the copy instead of squeezing it. `crumb` is the in-page parent crumb
	 * (SubCrumb) rendered above the title, never in the topbar (§11.1);
	 * `eyebrow` is the optional quiet group label above the title. Title is
	 * the page's single h1.
	 */
	interface Props {
		title: string;
		subtitle?: string;
		/** Quiet group label above the title (a real label, not decoration). */
		eyebrow?: string;
		/** The in-page parent crumb (sub-pages only). */
		crumb?: Snippet;
		/** Right-side actions: real controls, keyboard-reachable at the call site. */
		actions?: Snippet;
		class?: string;
	}

	let { title, subtitle, eyebrow, crumb, actions, class: className }: Props = $props();
</script>

<header
	data-slot="page-header"
	class={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4', className)}
>
	<div class="flex min-w-0 flex-col gap-1">
		{#if crumb}
			<div class="mb-0.5 min-w-0">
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
		<h1 class="font-brand text-2xl leading-[34px] font-semibold tracking-tight text-foreground">
			{title}
		</h1>
		{#if subtitle}
			<p class="max-w-2xl text-[13px] leading-[18px] text-muted-foreground">{subtitle}</p>
		{/if}
	</div>
	{#if actions}
		<div class="flex flex-wrap items-center gap-2">
			{@render actions()}
		</div>
	{/if}
</header>
