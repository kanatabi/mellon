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
	 * TABLE SEMANTICS (DESIGN-PORTAL §8: "tables have header semantics"):
	 * the posts list's role grammar — table > rowgroup > row > cell, with
	 * a columnheader row naming the two panes ("saved (head)", "pending").
	 * The header row is screen-reader-only because the VISIBLE pane headers
	 * are the page shell's (its own furniture, painted above this body);
	 * the shell hides its visual pair from AT when it mounts this, so the
	 * columns are named exactly once. The gap bands ride as single-cell
	 * rows — announced, not skipped: a band says what it hides.
	 *
	 * The component owns only the ROWS. The card, the pane headers, the
	 * collapse chevron are the page shell's — this body renders what it is
	 * handed: the paired rows (pairRows) or their collapsed regions.
	 */
	interface Props {
		rows: SplitDiffRow[];
		/** The table's name, announced before the columns. */
		label?: string;
		/** The old pane's column name — match the shell's visible header. */
		oldLabel?: string;
		/** The new pane's column name. */
		newLabel?: string;
	}

	let {
		rows,
		label = 'Body diff',
		oldLabel = 'saved (head)',
		newLabel = 'pending'
	}: Props = $props();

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

<div role="table" aria-label={label} class="font-mono text-[11px] leading-[18px]">
	<!-- The column headers, once, for the ears: the shell paints the
	     visible pair; this row is what the table is associated WITH. -->
	<div class="sr-only" role="rowgroup">
		<div role="row">
			<span role="columnheader">{oldLabel}</span>
			<span role="columnheader">{newLabel}</span>
		</div>
	</div>
	<div role="rowgroup">
		{#each rows as row, i (i)}
			{#if row.kind === 'gap'}
				<div role="row" class="grid grid-cols-[3rem_1.25rem_1fr_3rem_1.25rem_1fr]">
					<div role="cell" class="col-span-6">
						<DiffGapBand count={row.hidden} variant="split" />
					</div>
				</div>
			{:else}
				<div
					role="row"
					class="grid min-h-[26px] grid-cols-[3rem_1.25rem_1fr_3rem_1.25rem_1fr] border-b border-border last:border-b-0"
				>
					<div
						role="cell"
						class="col-span-3 flex min-w-0 items-center border-r border-border {cellClass(
							'old',
							row
						)}"
					>
						<span
							class="w-12 shrink-0 pr-2 text-right text-[10px] text-muted-foreground tabular-nums select-none"
						>
							{row.old?.lnOld ?? ''}
						</span>
						<span class="w-5 shrink-0 text-center select-none {signClass(row.old?.kind)}">
							{row.old?.marker ?? ''}
						</span>
						<span
							class="min-w-0 flex-1 px-1.5 break-words whitespace-pre-wrap {textClass(
								row.old?.kind
							)}"
						>
							{row.old?.content ?? '\u00A0'}
						</span>
					</div>
					<div role="cell" class="col-span-3 flex min-w-0 items-center {cellClass('new', row)}">
						<span
							class="w-12 shrink-0 pr-2 text-right text-[10px] text-muted-foreground tabular-nums select-none"
						>
							{row.new?.lnNew ?? ''}
						</span>
						<span class="w-5 shrink-0 text-center select-none {signClass(row.new?.kind)}">
							{row.new?.marker ?? ''}
						</span>
						<span
							class="min-w-0 flex-1 px-1.5 break-words whitespace-pre-wrap {textClass(
								row.new?.kind
							)}"
						>
							{row.new?.content ?? '\u00A0'}
						</span>
					</div>
				</div>
			{/if}
		{/each}
	</div>
</div>
