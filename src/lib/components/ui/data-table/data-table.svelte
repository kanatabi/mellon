<script lang="ts" generics="T">
	import { ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown } from 'lucide-svelte';
	import { slide } from 'svelte/transition';
	import type { Snippet } from 'svelte';
	import * as Table from '#lib/components/ui/table/index.js';
	import type { DataTableColumn, DataTableGroup } from './types.ts';

	interface Props {
		rows: T[];
		columns: DataTableColumn<T>[];
		getRowId: (row: T) => string;
		rowActions?: Snippet<[T]>;
		groups?: DataTableGroup<T>[];
		groupBy?: string;
		sortKey?: string;
		sortDirection?: 'asc' | 'desc';
		collapsedGroups?: string[];
		toolbar?: Snippet;
		mobileRow?: Snippet<[T]>;
		empty?: Snippet;
		loading?: boolean;
		footer?: Snippet;
		caption?: string;
		ariaLabel?: string;
		rowClass?: (row: T) => string;
		minWidth?: string;
	}

	let {
		rows,
		columns,
		getRowId,
		rowActions,
		groups = [],
		groupBy = $bindable(''),
		sortKey = $bindable(''),
		sortDirection = $bindable<'asc' | 'desc'>('desc'),
		collapsedGroups = $bindable<string[]>([]),
		toolbar,
		mobileRow,
		empty,
		loading = false,
		footer,
		caption,
		ariaLabel,
		rowClass,
		minWidth
	}: Props = $props();

	const alignClass = (align: DataTableColumn<T>['align']) =>
		align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

	const activeGroup = $derived(groups.find((group) => group.value === groupBy) ?? null);

	const sortedRows = $derived.by(() => {
		const next = [...rows];
		const column = columns.find((candidate) => candidate.id === sortKey);
		if (!column?.sortValue) return next;
		const direction = sortDirection === 'asc' ? 1 : -1;
		return next.sort((left, right) => {
			const a = column.sortValue?.(left);
			const b = column.sortValue?.(right);
			if (a == null && b == null) return 0;
			if (a == null) return 1;
			if (b == null) return -1;
			if (typeof a === 'number' && typeof b === 'number') return (a - b) * direction;
			return String(a).localeCompare(String(b)) * direction;
		});
	});

	const groupedRows = $derived.by(() => {
		if (!activeGroup) return [{ key: '', label: '', summary: '', rows: sortedRows }];
		const buckets: Array<{ key: string; rows: T[] }> = [];
		for (const row of sortedRows) {
			const key = activeGroup.key(row);
			const bucket = buckets.find((candidate) => candidate.key === key);
			if (bucket) bucket.rows.push(row);
			else buckets.push({ key, rows: [row] });
		}
		return buckets.map((bucket) => ({
			key: bucket.key,
			label: activeGroup.labelFor?.(bucket.key) ?? bucket.key,
			summary: activeGroup.summary?.(bucket.rows) ?? '',
			rows: bucket.rows
		}));
	});

	function toggleGroup(key: string) {
		const collapsed = collapsedGroups.includes(key);
		collapsedGroups = collapsed
			? collapsedGroups.filter((value) => value !== key)
			: [...collapsedGroups, key];
	}

	function toggleSort(column: DataTableColumn<T>) {
		if (!column.sortValue) return;
		if (sortKey === column.id) {
			sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = column.id;
			sortDirection = 'desc';
		}
	}

	function sortIcon(column: DataTableColumn<T>) {
		if (sortKey !== column.id) return ChevronsUpDown;
		return sortDirection === 'asc' ? ChevronUp : ChevronDown;
	}
</script>

<div class="flex flex-col gap-3">
	{#if toolbar}
		<div class="flex flex-wrap items-center gap-2">{@render toolbar()}</div>
	{/if}

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading…</p>
	{:else if rows.length === 0}
		{#if empty}
			{@render empty()}
		{:else}
			<div class="rounded-lg border border-dashed border-border p-6 text-center">
				<p class="text-sm font-medium">Nothing here yet</p>
			</div>
		{/if}
	{:else}
		{#if mobileRow}
			<div class="flex flex-col gap-3 md:hidden">
				{#each groupedRows as group (group.key)}
					<section class="flex flex-col gap-2">
						{#if activeGroup}
							<button
								type="button"
								class="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-left"
								aria-expanded={!collapsedGroups.includes(group.key)}
								onclick={() => toggleGroup(group.key)}
							>
								<span class="flex min-w-0 items-center gap-1.5">
									<ChevronRight
										size={13}
										class="transition-transform duration-200 {collapsedGroups.includes(group.key)
											? ''
											: 'rotate-90'}"
									/>
									<span class="truncate text-xs font-medium">{group.label}</span>
								</span>
								<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
									{group.summary || `${group.rows.length} row${group.rows.length === 1 ? '' : 's'}`}
								</span>
							</button>
						{/if}
						{#if !activeGroup || !collapsedGroups.includes(group.key)}
							<div class="flex flex-col gap-2" in:slide={{ duration: 180 }}>
								{#each group.rows as row (getRowId(row))}
									{@render mobileRow(row)}
								{/each}
							</div>
						{/if}
					</section>
				{/each}
			</div>
		{/if}

		<div
			class="{mobileRow ? 'hidden md:block' : ''} overflow-hidden rounded-lg border border-border"
		>
			<Table.Root
				class="table-fixed"
				aria-label={ariaLabel}
				style={minWidth ? `min-width: ${minWidth}` : undefined}
			>
				{#if caption}<Table.Caption>{caption}</Table.Caption>{/if}
				<colgroup>
					{#each columns as column (column.id)}
						<col style:width={column.width} />
					{/each}
					{#if rowActions}<col style:width="5rem" />{/if}
				</colgroup>
				<Table.Header>
					<Table.Row>
						{#each columns as column (column.id)}
							<Table.Head
								scope="col"
								aria-sort={column.sortValue
									? sortKey === column.id
										? sortDirection === 'asc'
											? 'ascending'
											: 'descending'
										: 'none'
									: undefined}
								title={column.header}
								class="{alignClass(column.align)} {column.headClass ?? ''} overflow-hidden"
							>
								{#if column.sortValue}
									{@const Icon = sortIcon(column)}
									<button
										type="button"
										class="inline-flex max-w-full items-center gap-1 hover:text-foreground"
										onclick={() => toggleSort(column)}
									>
										<span class="truncate">{column.header}</span>
										<Icon size={12} class="text-muted-foreground" />
									</button>
								{:else}
									<span class="block truncate">{column.header}</span>
								{/if}
							</Table.Head>
						{/each}
						{#if rowActions}<Table.Head class="w-0 text-right"
								><span class="sr-only">Actions</span></Table.Head
							>{/if}
					</Table.Row>
				</Table.Header>
				{#each groupedRows as group (group.key)}
					<Table.Body>
						{#if activeGroup}
							<Table.Row class="border-0 bg-transparent hover:bg-transparent">
								<Table.Cell colspan={columns.length + (rowActions ? 1 : 0)} class="px-1 py-1.5">
									<button
										type="button"
										class="flex w-full items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/40 px-2.5 py-1.5 text-left transition-colors hover:bg-muted/70"
										aria-expanded={!collapsedGroups.includes(group.key)}
										onclick={() => toggleGroup(group.key)}
									>
										<span class="flex min-w-0 items-center gap-1.5 text-xs font-medium">
											<ChevronRight
												size={13}
												class="transition-transform duration-200 {collapsedGroups.includes(
													group.key
												)
													? ''
													: 'rotate-90'}"
											/>
											<span class="truncate">{group.label}</span>
										</span>
										<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
											{group.summary ||
												`${group.rows.length} row${group.rows.length === 1 ? '' : 's'}`}
										</span>
									</button>
								</Table.Cell>
							</Table.Row>
						{/if}
						{#if !activeGroup || !collapsedGroups.includes(group.key)}
							{#each group.rows as row (getRowId(row))}
								<Table.Row class="table-row-enter {rowClass?.(row) ?? ''}">
									{#each columns as column (column.id)}
										<Table.Cell
											class="{alignClass(column.align)} {column.class ?? ''} overflow-hidden"
										>
											{#if column.cellSnippet}
												{@render column.cellSnippet(row)}
											{:else}
												<span class="block truncate" title={String(column.cell(row) ?? '')}
													>{column.cell(row)}</span
												>
											{/if}
											{#if column.subtext?.(row)}
												<span
													class="block truncate text-[10px] text-muted-foreground"
													title={String(column.subtext(row) ?? '')}>{column.subtext(row)}</span
												>
											{/if}
										</Table.Cell>
									{/each}
									{#if rowActions}
										<Table.Cell class="overflow-visible text-right whitespace-nowrap">
											{@render rowActions(row)}
										</Table.Cell>
									{/if}
								</Table.Row>
							{/each}
						{/if}
					</Table.Body>
				{/each}
			</Table.Root>
		</div>
	{/if}

	{#if footer}{@render footer()}{/if}
</div>

<style>
	:global(.table-row-enter) {
		animation: table-row-in 160ms ease-out;
	}
	@keyframes table-row-in {
		from {
			opacity: 0;
			transform: translateY(-2px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.table-row-enter) {
			animation: none;
		}
	}
</style>
