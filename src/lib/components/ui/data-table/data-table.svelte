<script lang="ts" generics="T">
	import { ChevronDown, ChevronRight, ChevronsUpDown, ChevronUp } from 'lucide-svelte';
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
		rowClass?: (row: T) => string;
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
		rowClass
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
									{#if collapsedGroups.includes(group.key)}
										<ChevronRight size={13} />
									{:else}
										<ChevronDown size={13} />
									{/if}
									<span class="truncate text-xs font-medium">{group.label}</span>
								</span>
								<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
									{group.summary || `${group.rows.length} row${group.rows.length === 1 ? '' : 's'}`}
								</span>
							</button>
						{/if}
						{#if !activeGroup || !collapsedGroups.includes(group.key)}
							{#each group.rows as row (getRowId(row))}
								{@render mobileRow(row)}
							{/each}
						{/if}
					</section>
				{/each}
			</div>
		{/if}

		<div
			class="{mobileRow ? 'hidden md:block' : ''} overflow-hidden rounded-lg border border-border"
		>
			<Table.Root>
				{#if caption}<Table.Caption>{caption}</Table.Caption>{/if}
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
								class="{alignClass(column.align)} {column.headClass ?? ''}"
							>
								{#if column.sortValue}
									{@const Icon = sortIcon(column)}
									<button
										type="button"
										class="inline-flex items-center gap-1 hover:text-foreground"
										onclick={() => toggleSort(column)}
									>
										{column.header}
										<Icon size={12} class="text-muted-foreground" />
									</button>
								{:else}
									{column.header}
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
							<Table.Row class="bg-muted/40 hover:bg-muted/40">
								<Table.Cell colspan={columns.length + (rowActions ? 1 : 0)} class="py-2">
									<button
										type="button"
										class="flex w-full items-center justify-between gap-2 text-left"
										aria-expanded={!collapsedGroups.includes(group.key)}
										onclick={() => toggleGroup(group.key)}
									>
										<span class="flex min-w-0 items-center gap-1.5 text-xs font-medium">
											{#if collapsedGroups.includes(group.key)}
												<ChevronRight size={13} />
											{:else}
												<ChevronDown size={13} />
											{/if}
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
								<Table.Row class={rowClass?.(row) ?? ''}>
									{#each columns as column (column.id)}
										<Table.Cell class="{alignClass(column.align)} {column.class ?? ''}">
											{#if column.cellSnippet}
												{@render column.cellSnippet(row)}
											{:else}
												<span class="block">{column.cell(row)}</span>
											{/if}
											{#if column.subtext?.(row)}
												<span class="block text-[10px] text-muted-foreground"
													>{column.subtext(row)}</span
												>
											{/if}
										</Table.Cell>
									{/each}
									{#if rowActions}
										<Table.Cell class="text-right">{@render rowActions(row)}</Table.Cell>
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
