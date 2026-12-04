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

<div
	bind:this={ref}
	data-slot="sidebar-content"
	data-sidebar="content"
	class={cn(
		// Icon mode keeps VERTICAL scrolling (mellon: a 560px-high desktop
		// window is shorter than rail E's doors — Vault/Users would clip);
		// only the horizontal axis is locked, where the collapsed rail has
		// nothing to pan.
		'no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
