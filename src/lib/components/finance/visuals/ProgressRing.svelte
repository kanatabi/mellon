<script lang="ts">
	import type { Snippet } from 'svelte';

	type Tone = 'brand' | 'teal' | 'amber' | 'danger';

	interface Props {
		value: number;
		label: string;
		size?: number;
		stroke?: number;
		tone?: Tone;
		class?: string;
		children?: Snippet;
	}

	let {
		value,
		label,
		size = 88,
		stroke = 4,
		tone = 'brand',
		class: className = '',
		children
	}: Props = $props();

	const clamped = $derived(Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)));
	const toneClass = $derived(
		tone === 'danger'
			? 'text-danger'
			: tone === 'teal'
				? 'text-accent-teal'
				: tone === 'amber'
					? 'text-accent-amber'
					: 'text-brand'
	);
</script>

<div
	class="relative inline-grid shrink-0 place-items-center {className}"
	style="width: {size}px; height: {size}px"
	role="img"
	aria-label={label}
>
	<svg viewBox="0 0 36 36" class="size-full -rotate-90" aria-hidden="true">
		<circle
			cx="18"
			cy="18"
			r="15.5"
			fill="none"
			stroke="currentColor"
			stroke-width={stroke}
			class="text-border"
		/>
		<circle
			class="ring-progress {toneClass}"
			cx="18"
			cy="18"
			r="15.5"
			fill="none"
			stroke="currentColor"
			stroke-width={stroke}
			stroke-linecap="round"
			pathLength="100"
			stroke-dasharray="100"
			style="stroke-dashoffset: {100 - clamped}"
		/>
	</svg>
	<div class="absolute inset-0 grid place-items-center text-center leading-none">
		{@render children?.()}
	</div>
</div>

<style>
	.ring-progress {
		transition: stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		.ring-progress {
			transition: none;
		}
	}
</style>
