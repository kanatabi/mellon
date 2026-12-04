<script lang="ts">
	import {
		ArrowDownWideNarrow,
		ArrowUpWideNarrow,
		Pencil,
		Receipt,
		Search,
		Trash2,
		X
	} from 'lucide-svelte';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import type { FinanceExpense, FinanceWorkspace } from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import DataTable from '#lib/components/ui/data-table/data-table.svelte';
	import type { DataTableColumn, DataTableGroup } from '#lib/components/ui/data-table/types.ts';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';

	interface Props {
		workspace: FinanceWorkspace;
		revision?: number;
		onEdit: (expense: FinanceExpense) => void;
	}

	let { workspace, revision = 0, onEdit }: Props = $props();
	const canWrite = $derived(workspace.permissions.expenseWrite);
	const canRead = $derived(workspace.permissions.expenseRead);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);

	const dateFormat = new Intl.DateTimeFormat('en-GB', {
		day: '2-digit',
		month: 'short',
		year: 'numeric'
	});

	function formatDate(value: string): string {
		const parsed = new Date(`${value}T00:00:00`);
		return Number.isNaN(parsed.getTime()) ? value : dateFormat.format(parsed);
	}

	type GroupBy = 'date' | 'category' | 'plan' | 'account';

	const GROUP_ITEMS: Array<{ value: GroupBy; label: string }> = [
		{ value: 'date', label: 'Date' },
		{ value: 'category', label: 'Category' },
		{ value: 'plan', label: 'Plan' },
		{ value: 'account', label: 'Account' }
	];

	let expenses = $state<FinanceExpense[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let generation = 0;
	let nextCursor = $state('');
	let loadingMore = $state(false);
	let deleteBusy = $state(false);
	let deleteTarget = $state<FinanceExpense | null>(null);

	let query = $state('');
	let categoryFilter = $state('all');
	let accountFilter = $state('all');
	let groupBy = $state<GroupBy>('date');
	let sortDirection = $state<'asc' | 'desc'>('desc');
	let collapsedGroups = $state<string[]>([]);

	$effect(() => {
		const id = workspace.id;
		const rev = revision;
		const gen = ++generation;
		expenses = [];
		nextCursor = '';
		loadingMore = false;
		error = null;
		loading = true;
		if (!canRead) {
			loading = false;
			return;
		}
		void load(id, rev, gen);
	});

	// A workspace switch is a new ledger: the old search and collapsed groups
	// do not describe it. (Revision bumps keep the reader's filters.)
	let currentWorkspaceId: string | null = null;
	$effect(() => {
		const id = workspace.id;
		if (id === currentWorkspaceId) return;
		currentWorkspaceId = id;
		query = '';
		categoryFilter = 'all';
		accountFilter = 'all';
		collapsedGroups = [];
	});

	async function load(id: string, _rev: number, gen: number) {
		try {
			const page = await client.financeExpenses(id, { limit: 100 });
			if (gen !== generation) return;
			expenses = page.expenses;
			nextCursor = page.nextCursor;
		} catch (e) {
			if (gen !== generation) return;
			error = errorText(e);
		} finally {
			if (gen === generation) loading = false;
		}
	}

	async function loadMore() {
		if (!nextCursor || loadingMore) return;
		loadingMore = true;
		const gen = generation;
		try {
			const page = await client.financeExpenses(workspace.id, {
				limit: 100,
				cursor: nextCursor
			});
			if (gen !== generation) return;
			expenses = [...expenses, ...page.expenses];
			nextCursor = page.nextCursor;
		} catch (e) {
			if (gen !== generation) return;
			flash({ kind: 'danger', title: 'Could not load more expenses', description: errorText(e) });
		} finally {
			// The generation guard protects the list, not this flag: a revision
			// load that superseded this page must not strand the button busy.
			loadingMore = false;
		}
	}

	function retry() {
		loading = true;
		error = null;
		void load(workspace.id, revision, ++generation);
	}

	async function remove() {
		if (!deleteTarget || deleteBusy) return;
		deleteBusy = true;
		try {
			await client.financeExpenseDelete(deleteTarget.id, deleteTarget.version);
			bumpFinanceRevision();
			deleteTarget = null;
			await load(workspace.id, revision, ++generation);
			flash({ kind: 'ok', title: 'Expense deleted' });
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				deleteTarget = null;
				bumpFinanceRevision();
				await load(workspace.id, revision, ++generation);
				flash({ kind: 'danger', title: 'Expense changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not delete the expense', description: errorText(e) });
			}
		} finally {
			deleteBusy = false;
		}
	}

	const needle = $derived(query.trim().toLowerCase());
	const filtered = $derived.by(() => {
		return expenses.filter((expense) => {
			if (categoryFilter !== 'all' && expense.primaryCategoryId !== categoryFilter) return false;
			if (accountFilter !== 'all' && expense.accountId !== accountFilter) return false;
			if (!needle) return true;
			return [
				expense.description,
				expense.planName,
				expense.accountName,
				expense.primaryCategory
			].some((value) => value.toLowerCase().includes(needle));
		});
	});

	const categoryOptions = $derived([
		{ value: 'all', label: 'All' },
		...[
			...new Map(expenses.map((expense) => [expense.primaryCategoryId, expense.primaryCategory]))
		].map(([value, label]) => ({ value, label }))
	]);
	const accountOptions = $derived([
		{ value: 'all', label: 'All' },
		...[...new Map(expenses.map((expense) => [expense.accountId, expense.accountName]))].map(
			([value, label]) => ({ value, label })
		)
	]);
	const filteredTotal = $derived(filtered.reduce((sum, expense) => sum + expense.totalMinor, 0));

	const categoryNames = $derived(
		new Map(expenses.map((expense) => [expense.primaryCategoryId, expense.primaryCategory]))
	);
	const planNames = $derived(
		new Map(expenses.map((expense) => [expense.planId, expense.planName]))
	);
	const accountNames = $derived(
		new Map(expenses.map((expense) => [expense.accountId, expense.accountName]))
	);

	const columns: DataTableColumn<FinanceExpense>[] = [
		{
			id: 'date',
			header: 'Date',
			cell: (expense) => formatDate(expense.occurredOn),
			sortValue: (expense) => expense.occurredOn,
			class: 'whitespace-nowrap font-mono text-[11px]',
			width: '13%'
		},
		{
			id: 'description',
			header: 'Item',
			cell: (expense) => expense.description,
			subtext: (expense) => [expense.planName, expense.accountName].filter(Boolean).join(' · '),
			width: '32%'
		},
		{
			id: 'category',
			header: 'Category',
			cell: (expense) => expense.primaryCategory,
			width: '14%'
		},
		{ id: 'account', header: 'Account', cell: (expense) => expense.accountName, width: '12%' },
		{
			id: 'amount',
			header: 'Amount',
			cell: (expense) => format(expense.totalMinor),
			align: 'right',
			class: 'font-mono text-xs',
			headClass: 'text-right',
			width: '15%'
		}
	];

	const groupSummary = (rows: FinanceExpense[]) =>
		`${rows.length} ${rows.length === 1 ? 'expense' : 'expenses'} · ${format(
			rows.reduce((sum, expense) => sum + expense.totalMinor, 0)
		)}`;

	const groups = $derived<DataTableGroup<FinanceExpense>[]>([
		{
			value: 'date',
			label: 'Date',
			key: (expense) => expense.occurredOn,
			labelFor: (key) => formatDate(key),
			summary: groupSummary
		},
		{
			value: 'category',
			label: 'Category',
			key: (expense) => expense.primaryCategoryId,
			labelFor: (key) => categoryNames.get(key) ?? key,
			summary: groupSummary
		},
		{
			value: 'plan',
			label: 'Plan',
			key: (expense) => expense.planId,
			labelFor: (key) => planNames.get(key) ?? key,
			summary: groupSummary
		},
		{
			value: 'account',
			label: 'Account',
			key: (expense) => expense.accountId,
			labelFor: (key) => accountNames.get(key) ?? key,
			summary: groupSummary
		}
	]);
</script>

{#snippet toolbar()}
	<div class="relative min-w-0 flex-1 sm:max-w-72">
		<Search
			size={13}
			class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
		/>
		<Input
			bind:value={query}
			placeholder="Search expenses…"
			aria-label="Search expenses"
			class="h-9 w-full rounded-lg pr-7 pl-7 text-xs"
		/>
		{#if query}
			<button
				type="button"
				class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
				aria-label="Clear search"
				onclick={() => (query = '')}><X size={12} /></button
			>
		{/if}
	</div>
	<Select.Root
		type="single"
		items={categoryOptions}
		value={categoryFilter}
		onValueChange={(next) => {
			if (next) categoryFilter = next;
		}}
	>
		<Select.Trigger
			aria-label="Filter expenses by category"
			class="h-9 justify-between rounded-md border-border bg-card px-2.5 text-left text-xs"
		>
			<span class="text-muted-foreground">Category</span>
			<Select.Value />
		</Select.Trigger>
		<Select.Content>
			{#each categoryOptions as item (item.value)}
				<Select.Item value={item.value} label={item.label} />
			{/each}
		</Select.Content>
	</Select.Root>
	<Select.Root
		type="single"
		items={accountOptions}
		value={accountFilter}
		onValueChange={(next) => {
			if (next) accountFilter = next;
		}}
	>
		<Select.Trigger
			aria-label="Filter expenses by account"
			class="h-9 justify-between rounded-md border-border bg-card px-2.5 text-left text-xs"
		>
			<span class="text-muted-foreground">Account</span>
			<Select.Value />
		</Select.Trigger>
		<Select.Content>
			{#each accountOptions as item (item.value)}
				<Select.Item value={item.value} label={item.label} />
			{/each}
		</Select.Content>
	</Select.Root>
	<Select.Root
		type="single"
		items={GROUP_ITEMS}
		value={groupBy}
		onValueChange={(next) => {
			if (!next) return;
			groupBy = next as GroupBy;
			collapsedGroups = [];
		}}
	>
		<Select.Trigger
			aria-label="Group expenses by"
			class="h-9 justify-between rounded-md border-border bg-card px-2.5 text-left text-xs"
		>
			<Select.Value placeholder="Group by" />
		</Select.Trigger>
		<Select.Content>
			<Select.Label>Group by</Select.Label>
			{#each GROUP_ITEMS as item (item.value)}
				<Select.Item value={item.value} label={item.label} />
			{/each}
		</Select.Content>
	</Select.Root>
	<Button
		variant="quiet"
		size="xs"
		class="h-9 w-9 p-0 sm:w-auto sm:px-3"
		aria-label={`Sort by date ${sortDirection === 'desc' ? 'ascending' : 'descending'}`}
		onclick={() => (sortDirection = sortDirection === 'asc' ? 'desc' : 'asc')}
	>
		{#if sortDirection === 'desc'}
			<ArrowDownWideNarrow size={13} />
		{:else}
			<ArrowUpWideNarrow size={13} />
		{/if}
		<span class="hidden sm:inline">{sortDirection === 'desc' ? 'Newest' : 'Oldest'}</span>
	</Button>
{/snippet}

{#snippet empty()}
	<div class="rounded-lg border border-dashed border-border p-6 text-center">
		{#if needle || categoryFilter !== 'all' || accountFilter !== 'all'}
			<p class="text-sm font-medium">No expenses match the active filters</p>
			<p class="mt-1 text-xs text-muted-foreground">
				{needle ? `No item matches “${query.trim()}”. ` : ''}Clear the filters to see the whole
				ledger.
			</p>
		{:else}
			<p class="text-sm font-medium">No expenses yet</p>
			<p class="mt-1 text-xs text-muted-foreground">Add the first expense to start the ledger.</p>
		{/if}
	</div>
{/snippet}

{#snippet rowActions(expense: FinanceExpense)}
	{#if canWrite}
		<div class="flex items-center justify-end gap-1">
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground"
				aria-label={`Edit ${expense.description}`}
				onclick={() => onEdit(expense)}><Pencil size={13} /></button
			>
			<button
				type="button"
				class="text-muted-foreground hover:text-danger"
				aria-label={`Delete ${expense.description}`}
				onclick={() => (deleteTarget = expense)}><Trash2 size={13} /></button
			>
		</div>
	{/if}
{/snippet}

{#snippet mobileRow(expense: FinanceExpense)}
	<article class="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
		<div class="flex items-start justify-between gap-2">
			<div class="min-w-0">
				<p class="truncate text-sm font-medium">{expense.description}</p>
				<p class="mt-0.5 text-[10px] text-muted-foreground">
					{formatDate(expense.occurredOn)} · {expense.primaryCategory} · {expense.itemCount ??
						expense.items.length} item{expense.itemCount === 1 ? '' : 's'}
				</p>
				<p class="truncate text-[10px] text-muted-foreground">
					{expense.planName} · {expense.accountName}
				</p>
			</div>
			<span class="shrink-0 font-mono text-sm">{format(expense.totalMinor)}</span>
		</div>
		{#if canWrite}
			<div class="flex items-center justify-end gap-1">
				<button
					type="button"
					class="text-muted-foreground hover:text-foreground"
					aria-label={`Edit ${expense.description}`}
					onclick={() => onEdit(expense)}><Pencil size={13} /></button
				>
				<button
					type="button"
					class="text-muted-foreground hover:text-danger"
					aria-label={`Delete ${expense.description}`}
					onclick={() => (deleteTarget = expense)}><Trash2 size={13} /></button
				>
			</div>
		{/if}
	</article>
{/snippet}

{#snippet footer()}
	<div class="flex w-full flex-wrap items-center justify-between gap-2">
		<span class="text-[10px] text-muted-foreground">
			{#if needle || categoryFilter !== 'all' || accountFilter !== 'all'}
				Filtered view · clear the filters to see the whole ledger
			{:else}
				{groupBy === 'date' ? 'One flat list · newest first' : `Grouped by ${groupBy}`} — every line keeps
				its own category
			{/if}
			<span class="ml-2 font-mono">{filtered.length} rows · {format(filteredTotal)}</span>
		</span>
		{#if nextCursor}
			<Button variant="outline" size="xs" disabled={loadingMore} onclick={() => void loadMore()}>
				{loadingMore ? 'Loading…' : 'Load more'}
			</Button>
		{/if}
	</div>
{/snippet}

<div class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<Receipt size={14} class="text-muted-foreground" />
			<h2 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Expenses</h2>
		</div>
		<span class="flex items-center gap-1 text-[10px] text-muted-foreground">
			{expenses.length}{nextCursor ? '+' : ''} expense{expenses.length === 1 ? '' : 's'} loaded
			{#if nextCursor}
				<span class="rounded-sm border border-border px-1 py-px text-[9px] tracking-wide uppercase">
					partial
				</span>
			{/if}
		</span>
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading expenses…</p>
	{:else if error}
		<div class="flex flex-wrap items-center gap-2">
			<p class="text-xs text-danger">{error}</p>
			<Button variant="quiet" size="xs" onclick={retry}>Retry</Button>
		</div>
	{:else if !canRead}
		<p class="text-xs text-muted-foreground">Reading expenses needs finance:expense.read.</p>
	{:else}
		<DataTable
			rows={filtered}
			{columns}
			{groups}
			{groupBy}
			sortKey="date"
			bind:sortDirection
			bind:collapsedGroups
			getRowId={(expense) => expense.id}
			{toolbar}
			{empty}
			{rowActions}
			{mobileRow}
			{footer}
			ariaLabel="Expenses"
			minWidth="760px"
		/>
	{/if}
</div>

{#if deleteTarget}
	<Confirm
		heading={`Delete “${deleteTarget.description}”?`}
		description="The expense disappears and its ledger entry is reversed; the account balance returns to before the purchase."
		confirmLabel="Delete"
		onConfirm={() => void remove()}
		onClose={() => (deleteTarget = null)}
	/>
{/if}
