<script lang="ts">
	type Tone = 'brand' | 'teal' | 'amber' | 'danger';

	interface Props {
		value: number;
		label: string;
		tone?: Tone;
		height?: number;
	}

	let { value, label, tone = 'brand', height = 4 }: Props = $props();

	const clamped = $derived(Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)));
	const toneClass = $derived(
		tone === 'danger'
			? 'bg-danger'
			: tone === 'teal'
				? 'bg-accent-teal'
				: tone === 'amber'
					? 'bg-accent-amber'
					: 'bg-brand'
	);
</script>

<div
	class="bar-track w-full overflow-hidden rounded-sm bg-border"
	style="height: {height}px"
	role="img"
	aria-label={label}
>
	<div class="bar-fill h-full rounded-sm {toneClass}" style="width: {clamped}%"></div>
</div>

<style>
	.bar-fill {
		transition: width 700ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		.bar-fill {
			transition: none;
		}
	}
</style>
