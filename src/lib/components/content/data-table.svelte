<!--
DataTable: the shared table/list shell for the content screens.
DESIGN-PORTAL §6.4 (card table, 8px radius, 40px header, 44px+ rows) and §9
(phones keep grow-left/trailing-right rows, never horizontal scroll).

Props
  columns    ContentColumn[]: key, label, width?, align?, grow?,
             hideOnMobile?. Pure data; it drives the header row and the
             desktop grid tracks. The cell MARKUP lives in the `cell`
             snippet, switched on key, so a page never repeats width,
             alignment or responsive classes per cell.
  rows       the row data, rendered one row per entry.
  rowKey     (row, index) => string; keys the each block.
  label      the table's accessible name (role="table" aria-label).
  cell       Snippet<[Row, ContentColumn]>: renders one cell's content.
             The table wraps it in the column's track, alignment and
             responsive classes.
  sticky     opt-in sticky header (lg:sticky lg:top-0) for pages that
             scroll the list inside a pane. The page owns the scroll
             container; the header carries the card surface so rows pass
             under it cleanly.
  onRowClick optional (row, event) => void. Pointer sugar only: the row
             is never a tab stop. The keyboard path is the interactive
             control the page renders inside a cell (the posts-list
             contract: the title link's hit area spans the row).
  rowClass   optional (row) => string appended to the row's classes, for
             the page's own selected-row wash.
  empty      snippet replacing the card interior when rows is empty.
             Falls back to a quiet EmptyState when omitted.
  loading    snippet replacing the card interior while the page waits on
             lumen. When set, it wins over rows and empty.
  error      snippet replacing the card interior after a failed load. When
             set, it wins over loading and empty; a page that wants stale
             rows plus an inline banner simply leaves it unset.
  footer     snippet in the card's bottom strip (row count, pager).

The three state snippets replace the card interior entirely: the card
geometry (radius, border, width) stays put, so the pane never reflows
between states.
-->
<script lang="ts" module>
	/**
	 * One column of the table. The `cell` snippet is keyed on `key`, so this
	 * stays plain data a page can build in its script.
	 */
	export interface ContentColumn {
		/** Stable key: header cell keys and the cell snippet's switch. */
		key: string;
		/** Header label, 12px medium secondary ink. */
		label: string;
		/** Desktop track width, any CSS width ('110px', '7.5rem'). Grow columns ignore it. */
		width?: string;
		/** Right-aligns the header and cell text. */
		align?: 'right';
		/** Takes the remaining desktop width; below lg the cell grows so
		 *  trailing cells (status, actions) sit at the row's right edge. */
		grow?: boolean;
		/** Hidden below lg. Phones keep the primary and trailing cells only
		 *  (DESIGN-PORTAL §9); the design drops date columns there. */
		hideOnMobile?: boolean;
	}
</script>

<script lang="ts" generics="Row">
	import type { Snippet } from 'svelte';
	import EmptyState from './empty-state.svelte';

	interface Props<Row> {
		columns: ContentColumn[];
		rows: Row[];
		rowKey: (row: Row, index: number) => string;
		label: string;
		cell: Snippet<[Row, ContentColumn]>;
		sticky?: boolean;
		onRowClick?: (row: Row, event: MouseEvent) => void;
		rowClass?: (row: Row) => string;
		empty?: Snippet;
		loading?: Snippet;
		error?: Snippet;
		footer?: Snippet;
	}

	let {
		columns,
		rows,
		rowKey,
		label,
		cell,
		sticky = false,
		onRowClick,
		rowClass,
		empty,
		loading,
		error,
		footer
	}: Props<Row> = $props();

	// One shared template for the header and every row: grow columns eat
	// the slack, everything else holds its designed width.
	const gridTemplate = $derived(
		columns.map((column) => (column.grow ? 'minmax(0,1fr)' : (column.width ?? 'auto'))).join(' ')
	);
</script>

<div
	data-slot="data-table"
	role="table"
	aria-label={label}
	style="--cols: {gridTemplate}"
	class="rounded-lg border border-border bg-card"
>
	{#if error}
		{@render error()}
	{:else if loading}
		{@render loading()}
	{:else if rows.length === 0}
		{#if empty}
			{@render empty()}
		{:else}
			<EmptyState title="Nothing here yet" />
		{/if}
	{:else}
		<!-- The header is a desktop feature: phones drop it with the columnar
		     layout (§9). Sticky is the page's call, never a default. -->
		<div
			role="row"
			class="hidden h-10 items-center gap-3 border-b border-border bg-card px-4 {sticky
				? 'lg:sticky lg:top-0 lg:z-10'
				: ''} lg:grid lg:grid-cols-[var(--cols)]"
		>
			{#each columns as column (column.key)}
				<div
					role="columnheader"
					class="min-w-0 text-xs font-medium text-muted-foreground {column.align === 'right'
						? 'text-right'
						: ''}"
				>
					{column.label}
				</div>
			{/each}
		</div>

		{#each rows as row, index (rowKey(row, index))}
			<!-- The row click is pointer sugar over the in-cell control, which
			     owns the keyboard path; that is why no key handler or tabindex
			     lives here. -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
			<div
				role="row"
				class="flex min-h-11 items-center gap-3 border-b border-border px-4 py-2 last:rounded-b-lg {onRowClick
					? 'cursor-pointer transition-colors focus-within:bg-accent/40 hover:bg-accent/40'
					: ''} {rowClass?.(row) ?? ''} lg:grid lg:grid-cols-[var(--cols)]"
				onclick={(event) => onRowClick?.(row, event)}
			>
				{#each columns as column (column.key)}
					<div
						role="cell"
						class="min-w-0 {column.align === 'right' ? 'text-right' : ''} {column.grow
							? 'max-lg:grow'
							: ''} {column.hideOnMobile ? 'max-lg:hidden' : ''}"
					>
						{@render cell(row, column)}
					</div>
				{/each}
			</div>
		{/each}

		{#if footer}
			<div class="flex min-h-11 items-center justify-between gap-2 rounded-b-lg px-4">
				{@render footer()}
			</div>
		{/if}
	{/if}
</div>
