<script lang="ts">
	import DiffGapBand from './DiffGapBand.svelte';
	import type { SplitDiffRow } from '#lib/diff-rows.ts';

	/**
	 * DiffRowsSplit — the desktop split body (DESIGN-PORTAL §14.5: "Desktop
	 * keeps the split table"), extracted from the diff page's inline
	 * snippets so the shell round mounts ONE component instead of pasting
	 * the anatomy twice. The anatomy is the Posts · diff · markdown frame:
	 * two panes sharing the viewport (number bar, marker, wrapping text
	 * per side), hairline row borders, the change tint spanning the WHOLE
	 * cell — gutters included, the Gitlab grammar the shipped page ships.
	 *
	 * The component owns only the ROWS. The card, the pane headers, the
	 * collapse chevron are the page shell's — this body renders what it is
	 * handed: the paired rows (pairRows) or their collapsed regions.
	 */
	interface Props {
		rows: SplitDiffRow[];
	}

	let { rows }: Props = $props();

	/** One side's tint: the change fill rides the CELL (bg + marker +
	 *  text); numbers stay muted on every row kind — the tint marks the
	 *  change, the bars stay quiet. */
	function cellClass(side: 'old' | 'new', row: SplitDiffRow): string {
		if (row.kind !== 'pair') return '';
		const kind = (side === 'old' ? row.old : row.new)?.kind;
		if (kind === 'remove') return 'bg-diff-del/15';
		if (kind === 'add') return 'bg-diff-add/15';
		return '';
	}
	function signClass(kind: string | undefined): string {
		if (kind === 'remove') return 'text-diff-del';
		if (kind === 'add') return 'text-diff-add';
		return '';
	}
	/** The content column's color: the del/add ink, muted for the rest,
	 *  bare (no forced color) for a null-padded pane. */
	function textClass(kind: string | undefined): string {
		if (kind === 'remove') return 'text-diff-del';
		if (kind === 'add') return 'text-diff-add';
		if (kind === 'unchanged' || kind === 'context') return 'text-muted-foreground';
		return '';
	}
</script>

<div class="font-mono text-[11px] leading-[18px]">
	{#each rows as row, i (i)}
		{#if row.kind === 'gap'}
			<DiffGapBand count={row.hidden} variant="split" />
		{:else}
			<div
				class="grid min-h-[26px] grid-cols-[3rem_1.25rem_1fr_3rem_1.25rem_1fr] border-b border-border last:border-b-0"
			>
				<div class="flex min-w-0 items-center border-r border-border {cellClass('old', row)}">
					<span
						class="w-12 shrink-0 pr-2 text-right text-[10px] text-muted-foreground tabular-nums select-none"
					>
						{row.old?.lnOld ?? ''}
					</span>
					<span class="w-5 shrink-0 text-center select-none {signClass(row.old?.kind)}">
						{row.old?.marker ?? ''}
					</span>
					<span
						class="min-w-0 flex-1 px-1.5 break-words whitespace-pre-wrap {textClass(row.old?.kind)}"
					>
						{row.old?.content ?? '\u00A0'}
					</span>
				</div>
				<div class="flex min-w-0 items-center {cellClass('new', row)}">
					<span
						class="w-12 shrink-0 pr-2 text-right text-[10px] text-muted-foreground tabular-nums select-none"
					>
						{row.new?.lnNew ?? ''}
					</span>
					<span class="w-5 shrink-0 text-center select-none {signClass(row.new?.kind)}">
						{row.new?.marker ?? ''}
					</span>
					<span
						class="min-w-0 flex-1 px-1.5 break-words whitespace-pre-wrap {textClass(row.new?.kind)}"
					>
						{row.new?.content ?? '\u00A0'}
					</span>
				</div>
			</div>
		{/if}
	{/each}
</div>
