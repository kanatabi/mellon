<script lang="ts">
	import DiffGapBand from './DiffGapBand.svelte';
	import type { DiffRow } from '#lib/diff-rows.ts';

	/**
	 * DiffRowsUnified — the mobile diff body (DESIGN-PORTAL §5.4/§6.6: "two
	 * line-number bars, marker, one content column; tinted del/add rows;
	 * no side-by-side on mobile"). ONE row per line: an unchanged line
	 * carries both numbers, a − line the saved bar only, a + line the
	 * pending bar only — the present side's NUMBER takes the row tint (the
	 * frame's grammar: the bars themselves say which side a line lives on),
	 * and the tint spans the whole row, gutters included.
	 *
	 * The columns are the phone's: 22px bars, 16px marker, the rest content
	 * (the shipped page's 40px bars would eat a third of a 390px screen).
	 * Rows stay unwalled — long lines wrap, they never scroll sideways.
	 */
	interface Props {
		rows: DiffRow[];
	}

	let { rows }: Props = $props();

	/** The old bar's text: a − line shows its number; an add shows nothing. */
	function oldNo(row: DiffRow): string {
		return row.kind === 'add' ? '' : String(row.lnOld ?? '');
	}
	function newNo(row: DiffRow): string {
		return row.kind === 'remove' ? '' : String(row.lnNew ?? '');
	}
	function rowClass(row: DiffRow): string {
		if (row.kind === 'remove') return 'bg-diff-del/15';
		if (row.kind === 'add') return 'bg-diff-add/15';
		return '';
	}
	/** The bars: the PRESENT side's number takes the row tint — the frame's
	 *  grammar for which side a line belongs to. */
	function oldBarClass(row: DiffRow): string {
		return row.kind === 'remove' ? 'text-diff-del' : 'text-muted-foreground';
	}
	function newBarClass(row: DiffRow): string {
		return row.kind === 'add' ? 'text-diff-add' : 'text-muted-foreground';
	}
	function markerClass(row: DiffRow): string {
		if (row.kind === 'remove') return 'text-diff-del';
		if (row.kind === 'add') return 'text-diff-add';
		return '';
	}
	function contentClass(row: DiffRow): string {
		if (row.kind === 'remove') return 'text-diff-del';
		if (row.kind === 'add') return 'text-diff-add';
		return 'text-muted-foreground';
	}
</script>

<div class="font-mono text-[9px] leading-[18px]">
	{#each rows as row, i (i)}
		{#if row.kind === 'gap'}
			<DiffGapBand count={row.hidden ?? 0} variant="unified" />
		{:else}
			<div class="grid min-h-5 grid-cols-[1.375rem_1.375rem_1rem_1fr] items-center {rowClass(row)}">
				<span class="pr-1 pl-1.5 text-right tabular-nums select-none {oldBarClass(row)}">
					{oldNo(row)}
				</span>
				<span class="pr-1 pl-1 text-right tabular-nums select-none {newBarClass(row)}">
					{newNo(row)}
				</span>
				<span class="text-center select-none {markerClass(row)}">{row.marker}</span>
				<span class="min-w-0 pr-1.5 break-words whitespace-pre-wrap {contentClass(row)}">
					{row.content || '\u00A0'}
				</span>
			</div>
		{/if}
	{/each}
</div>
