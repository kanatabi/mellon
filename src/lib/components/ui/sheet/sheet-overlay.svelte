<script lang="ts" module>
	export type OverlayVariant = 'soft' | 'scrim';
</script>

<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let {
		ref = $bindable(null),
		variant = 'soft',
		class: className,
		...restProps
	}: SheetPrimitive.OverlayProps & { variant?: OverlayVariant } = $props();
</script>

<SheetPrimitive.Overlay
	bind:ref
	data-slot="sheet-overlay"
	data-variant={variant}
	class={cn(
		'fixed inset-0 z-50 duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
		// The default sheet dim is the block's whisper. The More sheet uses
		// the design's real scrim: a flat dim, no frost (DESIGN-PORTAL §6.5).
		variant === 'scrim' ? 'bg-black/35' : 'bg-black/10 supports-backdrop-filter:backdrop-blur-xs',
		className
	)}
	{...restProps}
/>
