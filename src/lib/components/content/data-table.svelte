<!--
DataTable: the shared table/list shell for the content screens.
DESIGN-PORTAL §6.4 (card table, 8px radius, 44px header, 44px+ rows) and §9
(phones keep grow-left/trailing-right rows, never horizontal scroll).
Scope and carve-outs: §14.3; Tasks keeps its own grouped list (§14.3).

Props
  columns     ContentColumn[]: key, label, width?, align?, grow?,
              hideOnMobile?, sortable?. Plain data; it drives the default
              header cells and the desktop grid tracks. The cell MARKUP
              lives in the `cell` snippet, switched on key, so a page
              never repeats track, alignment or responsive classes.
  rows        the row data, rendered one row per entry.
  rowKey      (row, index) => string; keys the each block.
  label       the accessible name of the header+rows region
              (role="table" aria-label). The states and the footer sit
              outside that role, so the name never labels a state.
  cell        Snippet<[Row, ContentColumn]>: renders one cell's content.
              The table wraps it in the column's track, alignment and
              responsive classes.
  head        optional snippet receiving the columns array, rendered
              inside the kit's header band: the band keeps its height,
              border, tone, sticky and grid tracks, the snippet supplies
              one role="columnheader" cell per column. Taking the columns
              (not a hand-written list) is the contract that keeps the
              header from drifting off the grid. Photos uses it for its
              10px uppercase labels and its own sortable CREATED cell
              with aria-sort.
  headTone    'card' (default) or 'subtle': the header band's surface.
              'subtle' is the Photos grammar (§14.3).
  footerTone  'card' (default) or 'subtle': the footer band's surface.
  footerCompact
              slim footer band (min-h-8, the Photos grammar) instead of
              the default 44px pager strip.
  sortKey     the currently sorted column key, for the default header.
  sortDir     'asc' | 'desc', the direction of sortKey.
  onSort      (key) => void. On a sortable column this renders the
              default header's sort button (44px hit frame) and its
              aria-sort. Without a handler no button renders (no dead
              control).
  sticky      opt-in sticky header (lg:sticky lg:top-0) for pages that
              scroll the list inside a pane. The page owns the scroll
              container; the band carries its own surface so rows pass
              under it cleanly.
  onRowClick  optional (row, event) => void. Pointer sugar only: the row
              is never a tab stop. The keyboard path is the interactive
              control the page renders inside a cell (the posts-list
              contract: the title link's hit area spans the row).
  rowClass    optional (row) => string appended to the row's classes,
              for the page's own selected-row wash. Classes are merged,
              so a wash that must survive hover re-asserts itself under
              the hover variant, e.g. 'bg-accent hover:bg-accent
              focus-within:bg-accent'; the kit's lighter hover tint
              yields to it.
  empty       snippet replacing the card interior when rows is empty.
              The fallback says why and what next, generically.
  loading     snippet replacing the card interior while the page waits
              on lumen. When set, it wins over rows and empty.
  error       snippet replacing the card interior after a failed load.
              When set, it wins over loading and empty; a page that
              wants stale rows plus an inline banner leaves it unset.
  footer      snippet in the card's bottom strip (row count, pager).

The card shell carries the geometry; role="table" lives on an inner
wrapper around the header and rows only. The three state snippets replace
that whole region, and the footer sits after it, so the pane never
reflows between states.
-->
<script lang="ts" module>
	/**
	 * One column of the table. The `cell` snippet is keyed on `key`, so this
	 * stays plain data a page can build in its script.
	 */
	export interface ContentColumn {
		/** Stable key: header cell keys and the cell snippet's switch. */
		key: string;
		/** Header label for the default header. */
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
		/** Sortable by the default header. The sort button only renders
		 *  when the table also receives an onSort handler. */
		sortable?: boolean;
	}
</script>

<script lang="ts" generics="Row">
	import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-svelte';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.js';
	import EmptyState from './empty-state.svelte';

	interface Props<Row> {
		columns: ContentColumn[];
		rows: Row[];
		rowKey: (row: Row, index: number) => string;
		label: string;
		cell: Snippet<[Row, ContentColumn]>;
		head?: Snippet<[ContentColumn[]]>;
		headTone?: 'card' | 'subtle';
		footerTone?: 'card' | 'subtle';
		footerCompact?: boolean;
		sortKey?: string;
		sortDir?: 'asc' | 'desc';
		onSort?: (key: string) => void;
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
		head,
		headTone = 'card',
		footerTone = 'card',
		footerCompact = false,
		sortKey,
		sortDir,
		onSort,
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

	const sortState = (key: string) =>
		sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
</script>

<div
	data-slot="data-table"
	class={cn(
		'rounded-lg border border-border bg-card',
		// Clip the bands/rows to the card radius. `overflow-hidden` would
		// trap a sticky header in its own scroll box, so sticky tables rely
		// on the band's own rounded corners instead.
		sticky ? '' : 'overflow-hidden'
	)}
>
	{#if error}
		{@render error()}
	{:else if loading}
		{@render loading()}
	{:else if rows.length === 0}
		{#if empty}
			{@render empty()}
		{:else}
			<EmptyState
				title="Nothing here yet"
				description="Nothing matches this view. Clear any active filters, or add the first entry."
			/>
		{/if}
	{:else}
		<div role="table" aria-label={label} style="--cols: {gridTemplate}">
			<!-- The header is a desktop feature: phones drop it with the columnar
			     layout (§9). Sticky is the page's call, never a default. -->
			<!-- 44px band: the header must carry the same weight as the frames'
			     Tags/Users/Posts bands. `lg:rounded-t-lg` clips the band (and a
			     `headTone="subtle"` surface) to the card's radius instead of
			     squaring off the top corners. No `overflow-hidden` on the card —
			     it would break the sticky header. -->
			<div
				role="row"
				class={cn(
					'hidden h-11 items-center gap-3 border-b border-border bg-card px-4 lg:grid lg:grid-cols-[var(--cols)] lg:rounded-t-lg',
					sticky && 'lg:sticky lg:top-0 lg:z-10',
					headTone === 'subtle' && 'bg-muted'
				)}
			>
				{#if head}
					{@render head(columns)}
				{:else}
					{#each columns as column (column.key)}
						{@const sortable = column.sortable === true && onSort !== undefined}
						<div
							role="columnheader"
							aria-sort={sortable ? sortState(column.key) : undefined}
							class="min-w-0 text-xs font-medium text-muted-foreground {column.align === 'right'
								? 'text-right'
								: ''}"
						>
							{#if sortable}
								<!-- touch-target: the 44px hit frame is an invisible overlay,
								     the visible box stays the label's height (§5.5). -->
								<button
									type="button"
									class="touch-target inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
									onclick={() => onSort?.(column.key)}
								>
									{column.label}
									{#if sortKey === column.key}
										{@const SortIcon = sortDir === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow}
										<SortIcon class="size-3" aria-hidden="true" />
									{/if}
								</button>
							{:else}
								{column.label}
							{/if}
						</div>
					{/each}
				{/if}
			</div>

			{#each rows as row, index (rowKey(row, index))}
				<!-- The row click is pointer sugar over the in-cell control, which
				     owns the keyboard path; that is why no key handler or tabindex
				     lives here. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
				<div
					role="row"
					class={cn(
						// border-border is load-bearing: preflight paints bare border-b
						// with currentColor, which would ink every separator.
						'flex min-h-11 items-center gap-3 border-b border-border px-4 py-2 lg:grid lg:grid-cols-[var(--cols)]',
						// Phones drop the header, so the first data row IS the card's
						// top edge; round it or the row/hover wash squares the corner.
						index === 0 && 'max-lg:rounded-t-lg',
						// Without a footer the last row closes against the card edge;
						// rounding + dropping its border there keeps the corner clean.
						footer ? '' : 'last:rounded-b-lg last:border-b-0',
						onRowClick
							? 'cursor-pointer transition-colors focus-within:bg-accent/40 hover:bg-accent/40'
							: '',
						rowClass?.(row) ?? ''
					)}
					onclick={(event) => onRowClick?.(row, event)}
				>
					{#each columns as column (column.key)}
						<div
							role="cell"
							class={cn(
								'min-w-0',
								column.align === 'right' && 'text-right',
								column.grow && 'max-lg:grow',
								column.hideOnMobile && 'max-lg:hidden'
							)}
						>
							{@render cell(row, column)}
						</div>
					{/each}
				</div>
			{/each}
		</div>

		{#if footer}
			<div
				class={cn(
					'flex items-center justify-between gap-2 rounded-b-lg px-4',
					// The pager strip is 44px; the Photos count band is the slim one.
					footerCompact ? 'min-h-8' : 'min-h-11',
					footerTone === 'subtle' && 'bg-muted'
				)}
			>
				{@render footer()}
			</div>
		{/if}
	{/if}
</div>
