<!--
LoadingState: names what is loading, then holds the list's real height
with skeleton rows (DESIGN-PORTAL §6.4: loading names what is loading; the
states mock keeps five placeholder rows so nothing shifts when lumen
answers).

Props
  label    the named loading copy, e.g. "Reading the corpus…".
  hint     optional quiet second line.
  action   page-owned action row (e.g. Cancel).
  rows     skeleton row count, default 5.
-->
<script lang="ts">
	import Skeleton from '#lib/components/ui/skeleton/skeleton.svelte';
	import type { Snippet } from 'svelte';

	// Width pairs cycled per row, mirroring the states mock's varied bars
	// (320/200, 280/160, 360/240, 260/140, 310/190) so the placeholder
	// reads as rows, not a barcode.
	const WIDTHS: Array<[string, string]> = [
		['80%', '50%'],
		['70%', '40%'],
		['90%', '60%'],
		['65%', '35%'],
		['78%', '48%']
	];

	interface Props {
		label: string;
		hint?: string;
		action?: Snippet;
		rows?: number;
	}

	let { label, hint, action, rows = 5 }: Props = $props();

	const pairs = $derived(
		Array.from({ length: rows }, (_, index) => WIDTHS[index % WIDTHS.length]!)
	);
</script>

<div
	data-slot="loading-state"
	role="status"
	class="flex flex-col items-center justify-center gap-2.5 px-4 py-5 text-center"
>
	<p class="text-base font-semibold text-foreground">{label}</p>
	{#if hint}
		<p class="max-w-[360px] text-[13px] leading-[18px] text-muted-foreground">{hint}</p>
	{/if}
	{#if action}
		<div class="flex items-center gap-2 pt-1">
			{@render action()}
		</div>
	{/if}
	<!-- The bars are decoration; the label above is the announcement. -->
	<div aria-hidden="true" class="flex w-full flex-col gap-3.5 pt-1.5">
		{#each pairs as [primary, meta], index (index)}
			<div class="flex items-center gap-4">
				<div class="flex min-w-0 grow flex-col gap-1.5">
					<Skeleton class="h-2.5 rounded-full bg-accent" style="width: {primary}" />
					<Skeleton class="h-2.5 rounded-full bg-accent" style="width: {meta}" />
				</div>
				<Skeleton class="h-2.5 w-20 shrink-0 rounded-full bg-accent" />
			</div>
		{/each}
	</div>
</div>
