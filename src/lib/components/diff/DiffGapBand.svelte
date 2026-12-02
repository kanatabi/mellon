<script lang="ts">
	/**
	 * DiffGapBand — the one band grammar both bodies share (DESIGN-PORTAL
	 * §5.4: "tinted regions and gap bands"). The split table's band is the
	 * banded one: canvas ground and the ⋯ prefix, closing its own bottom
	 * hairline only — the row above already drew the separator with its
	 * border-b, and a border-y here would double it (the frame shows ONE
	 * hairline on each edge); the unified body's band is the quieter
	 * mobile shape — canvas ground only, no borders, no prefix (the phone
	 * screen drops the glyph for width). One row model (`kind: 'gap'`, the
	 * hidden count), two dialects.
	 */
	interface Props {
		count: number;
		/** 'split' = the desktop table band; 'unified' = the mobile body's. */
		variant: 'split' | 'unified';
	}

	let { count, variant }: Props = $props();

	const lines = $derived(count === 1 ? 'line' : 'lines');
</script>

{#if variant === 'split'}
	<div
		class="flex h-[30px] items-center justify-center border-b border-border bg-background font-mono text-[10px] text-muted-foreground"
	>
		⋯ {count} unchanged {lines}
	</div>
{:else}
	<div
		class="flex h-[26px] items-center justify-center bg-background font-mono text-[8px] text-muted-foreground"
	>
		{count} unchanged {lines}
	</div>
{/if}
