<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import ChevronDownIcon from 'lucide-svelte/icons/chevron-down';
	import { cn, type WithoutChild } from '#lib/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		children,
		size = 'default',
		...restProps
	}: WithoutChild<SelectPrimitive.TriggerProps> & {
		size?: 'sm' | 'default';
	} = $props();
</script>

<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	data-size={size}
	class={cn(
		// SHADCN-PLAN 4.2: the house trigger — the hand-rolled Select's
		// anatomy (rounded-md card field, mono text, brand ring on focus),
		// py-driven heights, the chevron muted. `min-w-0` + the value
		// truncation pin the CLOSED label: a long project name ellipsizes
		// instead of wrapping the trigger to two lines (2026-11-27).
		// 2026-12-03 QA: one-line control. `leading-tight` keeps the ink
		// (descenders on j/p/y/g) inside the line box while the default
		// trigger stays compact at ~36px (py-2 + 17.5px text + border),
		// instead of the old 38px; `touch-target` restores the 44px hit as an
		// invisible overlay. `inline-flex items-center` keeps label and value
		// on the same baseline. Never `leading-none` here: the value span is
		// `truncate`, so a too-short line box clips the descenders.
		'touch-target inline-flex w-fit min-w-0 items-center justify-between rounded-md border border-border bg-card leading-tight transition-colors outline-none select-none focus-visible:border-border focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger data-placeholder:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:truncate',
		size === 'sm' ? 'gap-1.5 px-2 py-1.5 text-xs' : 'gap-2 px-3 py-2 text-sm',
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<ChevronDownIcon class="pointer-events-none size-3.5 shrink-0 text-muted-foreground" />
</SelectPrimitive.Trigger>
