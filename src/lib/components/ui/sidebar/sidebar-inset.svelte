<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<!-- A2 (SHADCN.md §3.5): the block's `md:peer-data-[variant=inset]:*` chain
     (m-2/ml-0/rounded-xl/shadow-sm) is replaced by mellon's flat-content
     doctrine line — the content sits ON the canvas: flush to the nav, the
     topbar and the viewport edges, with NO card geometry (no margin, radius,
     border or shadow). `min-h-0` + `overflow-y-auto`: this stays the ONE
     scroll container of the h-svh frame, so sticky children keep working. -->
<main
	bind:this={ref}
	data-slot="sidebar-inset"
	class={cn(
		// Flat content, OWNER-RULED 2026-12-03 (supersedes the 2026-11-21
		// furniture exception): the frames show the page canvas directly —
		// no rounded box, border, shadow or inset ring, and no margins to
		// inset it. `bg-background` keeps the canvas tone; padding stays the
		// content gutter (and the shell adds the mobile dock reserve).
		'relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-6 sm:px-6',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</main>
