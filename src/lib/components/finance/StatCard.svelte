<script lang="ts">
	import type { Snippet } from 'svelte';
	import SectionHint from '#lib/components/SectionHint.svelte';

	interface Props {
		label: string;
		value: string;
		hint?: string;
		help?: string;
		tone?: 'default' | 'brand' | 'danger' | 'teal';
		class?: string;
		children?: Snippet;
	}

	let {
		label,
		value,
		hint,
		help,
		tone = 'default',
		class: className = '',
		children
	}: Props = $props();

	const toneClass = $derived(
		tone === 'brand'
			? 'text-brand'
			: tone === 'danger'
				? 'text-danger'
				: tone === 'teal'
					? 'text-accent-teal'
					: 'text-foreground'
	);
</script>

<div
	class="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-background/40 px-3 py-2.5 {className}"
>
	<div class="flex items-center justify-between gap-2">
		<span class="flex items-center gap-1.5">
			<span class="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</span>
			{#if help}<SectionHint text={help} label={`About ${label}`} side="top" />{/if}
		</span>
		{@render children?.()}
	</div>
	<p
		class="font-mono text-[clamp(0.75rem,2.8vw,1.125rem)] font-medium tracking-tight whitespace-nowrap {toneClass}"
		title={value}
	>
		{value}
	</p>
	{#if hint}<p class="text-[10px] text-muted-foreground">{hint}</p>{/if}
</div>
