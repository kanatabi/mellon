<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * The page header (DESIGN-PORTAL §3.2/§4.3): the title block every screen
	 * opens with. Title (24/34 Inter 600) and optional subtitle sit left; the
	 * action snippet owns the right edge and stays on the title row at every
	 * width (the 390 refs keep their verb beside the title, never under the
	 * subtitle). Below `sm` the action zone is top-aligned with the title;
	 * from `sm` it bottom-aligns with the copy block (§11.2). `crumb` is the
	 * in-page parent crumb (SubCrumb) above the title, never in the topbar;
	 * `eyebrow` is an optional group label kept for the page slices (none of
	 * the current tables pass it). The title is the page's single h1, and the
	 * face is Inter — Fraunces is reserved for the wordmark and the
	 * login/setup headings (§11.2).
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
	class={cn('flex flex-row items-start justify-between gap-3 sm:items-end sm:gap-4', className)}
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
		<h1 class="text-2xl leading-[34px] font-semibold tracking-tight text-foreground">
			{title}
		</h1>
		{#if subtitle}
			<p class="max-w-2xl text-[13px] leading-[18px] text-muted-foreground">{subtitle}</p>
		{/if}
	</div>
	{#if actions}
		<div class="flex shrink-0 flex-wrap items-center justify-end gap-2">
			{@render actions()}
		</div>
	{/if}
</header>
