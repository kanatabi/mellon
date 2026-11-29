<script lang="ts">
	import { Pencil, Plus, Receipt, Trash2 } from 'lucide-svelte';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import type { FinanceExpense, FinanceWorkspace } from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';

	interface Props {
		workspace: FinanceWorkspace;
		revision?: number;
		onNew: () => void;
		onEdit: (expense: FinanceExpense) => void;
	}

	let { workspace, revision = 0, onNew, onEdit }: Props = $props();
	const canWrite = $derived(workspace.permissions.expenseWrite);
	const canRead = $derived(workspace.permissions.expenseRead);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);

	let expenses = $state<FinanceExpense[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let generation = 0;
	let nextCursor = $state('');
	let loadingMore = $state(false);
	let deleteBusy = $state(false);
	let deleteTarget = $state<FinanceExpense | null>(null);

	$effect(() => {
		const id = workspace.id;
		const rev = revision;
		const gen = ++generation;
		expenses = [];
		nextCursor = '';
		error = null;
		loading = true;
		if (!canRead) {
			loading = false;
			return;
		}
		void load(id, rev, gen);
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
			if (gen === generation) loadingMore = false;
		}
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
</script>

<div class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<Receipt size={14} class="text-muted-foreground" />
			<h2 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Expenses</h2>
		</div>
		{#if canWrite}
			<Button variant="primary" size="xs" onclick={onNew}><Plus size={14} /> New expense</Button>
		{/if}
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading expenses…</p>
	{:else if error}
		<p class="text-xs text-danger">{error}</p>
	{:else if !canRead}
		<p class="text-xs text-muted-foreground">Reading expenses needs finance:expense.read.</p>
	{:else if expenses.length === 0}
		<div class="rounded-lg border border-dashed border-border p-6 text-center">
			<p class="text-sm font-medium">No expenses yet</p>
			<p class="mt-1 text-xs text-muted-foreground">Add the first basket to start the ledger.</p>
		</div>
	{:else}
		<ul class="divide-y divide-border rounded-lg border border-border bg-card">
			{#each expenses as expense (expense.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
					<span class="flex min-w-0 flex-col">
						<span class="truncate text-sm">{expense.description}</span>
						<span class="text-[11px] text-muted-foreground">
							{expense.occurredOn} · {expense.planName} · {expense.accountName} · {expense.itemCount ??
								expense.items.length} item(s)
						</span>
					</span>
					<span class="flex items-center gap-2">
						<span class="font-mono text-sm">{format(expense.totalMinor)}</span>
						{#if canWrite}
							<button
								type="button"
								class="text-muted-foreground hover:text-foreground"
								aria-label={`Edit ${expense.description}`}
								onclick={() => onEdit(expense)}><Pencil size={14} /></button
							>
							<button
								type="button"
								class="text-muted-foreground hover:text-danger"
								aria-label={`Delete ${expense.description}`}
								onclick={() => (deleteTarget = expense)}><Trash2 size={14} /></button
							>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
		{#if nextCursor}
			<div class="flex justify-center">
				<Button variant="outline" size="xs" disabled={loadingMore} onclick={() => void loadMore()}>
					{loadingMore ? 'Loading…' : 'Load more'}
				</Button>
			</div>
		{/if}
	{/if}
</div>

{#if deleteTarget}
	<Confirm
		heading={`Delete “${deleteTarget.description}”?`}
		description="The basket disappears and its ledger entry is reversed; the account balance returns to before the purchase."
		confirmLabel="Delete"
		onConfirm={() => void remove()}
		onClose={() => (deleteTarget = null)}
	/>
{/if}
