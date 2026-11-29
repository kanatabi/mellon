<script lang="ts">
	import DataTable from './data-table.svelte';
	import type { DataTableColumn, DataTableGroup } from './types.ts';

	interface Row {
		id: string;
		name: string;
		team: string;
		amount: number;
	}

	const rows: Row[] = [
		{ id: '1', name: 'Alpha', team: 'Team A', amount: 10 },
		{ id: '2', name: 'Beta', team: 'Team A', amount: 30 },
		{ id: '3', name: 'Gamma', team: 'Team B', amount: 20 }
	];
	const columns: DataTableColumn<Row>[] = [
		{ id: 'name', header: 'Name', cell: (row) => row.name, sortValue: (row) => row.name },
		{
			id: 'amount',
			header: 'Amount',
			cell: (row) => String(row.amount),
			align: 'right',
			sortValue: (row) => row.amount
		}
	];
	const groups: DataTableGroup<Row>[] = [{ value: 'team', label: 'Team', key: (row) => row.team }];

	let groupBy = $state('team');
	let sortKey = $state('amount');
	let sortDirection = $state<'asc' | 'desc'>('desc');
	let collapsedGroups = $state<string[]>([]);
</script>

{#snippet empty()}
	<p>No rows</p>
{/snippet}

{#snippet rowActions(row: Row)}
	<button type="button" aria-label={`Edit ${row.name}`}>edit</button>
{/snippet}

<DataTable
	{rows}
	{columns}
	{groups}
	bind:groupBy
	bind:sortKey
	bind:sortDirection
	bind:collapsedGroups
	getRowId={(row) => row.id}
	{empty}
	{rowActions}
/>
