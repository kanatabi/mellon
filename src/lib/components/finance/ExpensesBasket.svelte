<script lang="ts">
	import { Plus, Receipt, Trash2 } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceAccount,
		FinanceCategory,
		FinanceExpense,
		FinanceExpenseItemInput,
		FinancePlan,
		FinanceWorkspace
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import Confirm from '#lib/components/Confirm.svelte';
	import { flash } from '#lib/flash.svelte.ts';

	interface Props {
		workspace: FinanceWorkspace;
		openSignal?: number;
		onConsumeOpen?: () => void;
	}

	let { workspace, openSignal = 0, onConsumeOpen }: Props = $props();

	const canWrite = $derived(workspace.permissions.expenseWrite);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);
	const today = () => {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: workspace.timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	};

	let plans = $state<FinancePlan[]>([]);
	let accounts = $state<FinanceAccount[]>([]);
	let categories = $state<FinanceCategory[]>([]);
	let expenses = $state<FinanceExpense[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let generation = 0;

	let planID = $state<string | null>(null);
	let accountID = $state<string | null>(null);
	let description = $state('');
	let occurredOn = $state(today());
	let items = $state<FinanceExpenseItemInput[]>([]);
	let itemCategory = $state<string | null>(null);
	let itemName = $state('');
	let itemQty = $state(1);
	let itemPrice = $state(0);
	let busy = $state(false);
	let formError = $state<string | null>(null);
	let basketClientId = $state(crypto.randomUUID());
	let mobileFormOpen = $state(false);
	let isMobile = $state(false);
	let lastOpenSignal = 0;
	let deleteTarget = $state<FinanceExpense | null>(null);

	const total = $derived(
		items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPriceMinor), 0)
	);

	$effect(() => {
		const query = window.matchMedia('(max-width: 1023px)');
		const sync = () => (isMobile = query.matches);
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});

	$effect(() => {
		const id = workspace.id;
		const gen = ++generation;
		plans = [];
		accounts = [];
		expenses = [];
		categories = [];
		planID = null;
		accountID = null;
		occurredOn = today();
		description = '';
		items = [];
		itemCategory = null;
		itemName = '';
		itemQty = 1;
		itemPrice = 0;
		formError = null;
		mobileFormOpen = false;
		basketClientId = crypto.randomUUID();
		loading = true;
		loadError = null;
		void load(id, gen);
	});

	// One-shot: only a NEW request, and only below lg, opens the sheet. The
	// reset above runs first, so a request arriving with a newly mounted
	// Expenses view is not immediately closed.
	$effect(() => {
		if (openSignal > lastOpenSignal) {
			lastOpenSignal = openSignal;
			if (isMobile) mobileFormOpen = true;
			onConsumeOpen?.();
		}
	});

	async function load(workspaceID: string, gen: number) {
		try {
			const [planRows, accountRows, page] = await Promise.all([
				client.financePlans(workspaceID),
				client.financeAccounts(workspaceID),
				client.financeExpenses(workspaceID, { limit: 20 })
			]);
			if (gen !== generation) return;
			plans = planRows;
			accounts = accountRows;
			expenses = page.expenses;
			planID = planRows[0]?.id ?? null;
			accountID = accountRows[0]?.id ?? null;
			if (planID) categories = await client.financeCategories(planID);
			if (gen !== generation) return;
		} catch (e) {
			if (gen !== generation) return;
			loadError = errorText(e);
		} finally {
			if (gen === generation) loading = false;
		}
	}

	async function choosePlan(id: string) {
		planID = id;
		itemCategory = null;
		items = [];
		categories = await client.financeCategories(id).catch(() => []);
	}

	function addItem() {
		if (
			!itemCategory ||
			!itemName.trim() ||
			!Number.isFinite(itemQty) ||
			itemQty <= 0 ||
			!Number.isFinite(itemPrice) ||
			itemPrice < 0
		)
			return;
		items = [
			...items,
			{
				categoryId: itemCategory,
				name: itemName.trim(),
				quantity: itemQty,
				unitPriceMinor: itemPrice
			}
		];
		itemName = '';
		itemQty = 1;
		itemPrice = 0;
	}

	function removeItem(index: number) {
		items = items.filter((_, i) => i !== index);
	}

	async function save() {
		if (!planID || !accountID || !description.trim() || items.length === 0 || busy) return;
		busy = true;
		formError = null;
		try {
			const result = await client.financeExpenseCreate({
				planId: planID,
				accountId: accountID,
				description: description.trim(),
				occurredOn,
				clientId: basketClientId,
				items
			});
			description = '';
			items = [];
			mobileFormOpen = false;
			basketClientId = crypto.randomUUID();
			await load(workspace.id, ++generation);
			flash({ kind: 'ok', title: result.replayed ? 'Expense already saved' : 'Expense saved' });
		} catch (e) {
			formError = errorText(e);
		} finally {
			busy = false;
		}
	}

	function categoryNameOf(id: string): string {
		return categories.find((category) => category.id === id)?.name ?? id;
	}

	async function remove() {
		if (!deleteTarget) return;
		try {
			await client.financeExpenseDelete(deleteTarget.id, deleteTarget.version);
			deleteTarget = null;
			await load(workspace.id, ++generation);
			flash({ kind: 'ok', title: 'Expense deleted' });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not delete the expense', description: errorText(e) });
		}
	}
</script>

{#snippet basketForm()}
	<form
		class="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
		onsubmit={(e) => {
			e.preventDefault();
			void save();
		}}
	>
		<div class="flex flex-wrap items-center gap-1">
			<span class="text-[10px] text-muted-foreground">Plan</span>
			{#each plans as plan (plan.id)}
				<button
					type="button"
					class="rounded-md border px-2 py-0.5 text-[10px] {planID === plan.id
						? 'border-brand bg-accent'
						: 'border-border'}"
					onclick={() => void choosePlan(plan.id)}
				>
					{plan.name}
				</button>
			{/each}
		</div>
		<div class="flex flex-wrap items-center gap-1">
			<span class="text-[10px] text-muted-foreground">Account</span>
			{#each accounts as account (account.id)}
				<button
					type="button"
					class="rounded-md border px-2 py-0.5 text-[10px] {accountID === account.id
						? 'border-brand bg-accent'
						: 'border-border'}"
					onclick={() => (accountID = account.id)}
				>
					{account.name}
				</button>
			{/each}
		</div>
		<div class="flex flex-wrap items-end gap-2">
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Description<Input bind:value={description} maxlength={200} class="w-48" /></label
			>
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Date<Input type="date" bind:value={occurredOn} /></label
			>
		</div>
		<div class="flex flex-wrap items-end gap-2 border-t border-border pt-2">
			<div class="flex flex-col gap-1 text-[11px] text-muted-foreground">
				Item category
				<div class="flex flex-wrap gap-1">
					{#each categories as category (category.id)}
						<button
							type="button"
							class="rounded-md border px-1.5 py-0.5 text-[10px] {itemCategory === category.id
								? 'border-brand bg-accent'
								: 'border-border'}"
							onclick={() => (itemCategory = category.id)}
						>
							{category.name}
						</button>
					{/each}
				</div>
			</div>
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Item<Input bind:value={itemName} maxlength={200} class="w-32" /></label
			>
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Qty<Input
					type="number"
					min="0.001"
					step="0.001"
					bind:value={itemQty}
					class="w-20"
				/></label
			>
			<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
				>Unit price<Input
					type="number"
					min="0"
					step="1"
					bind:value={itemPrice}
					class="w-28 font-mono"
				/></label
			>
			<Button
				type="button"
				variant="outline"
				size="xs"
				disabled={!itemCategory || !itemName.trim()}
				onclick={addItem}><Plus size={14} /> Add item</Button
			>
		</div>
		{#if items.length > 0}
			<ul class="divide-y divide-border rounded-md border border-border">
				{#each items as item, index (index)}
					<li class="flex items-center justify-between gap-2 px-2.5 py-1 text-xs">
						<span
							>{item.quantity}× {item.name}
							<span class="text-[10px] text-muted-foreground"
								>{categoryNameOf(item.categoryId)}</span
							></span
						>
						<span class="flex items-center gap-2 font-mono">
							{format(Math.round(item.quantity * item.unitPriceMinor))}
							<button type="button" aria-label="Remove item" onclick={() => removeItem(index)}>
								<Trash2 size={12} />
							</button>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="flex items-center justify-between">
			<span class="text-xs text-muted-foreground">Total</span>
			<span class="font-mono text-sm">{format(total)}</span>
		</div>
		{#if formError}
			<p class="text-xs text-danger">{formError}</p>
		{/if}
		<Button
			type="submit"
			variant="primary"
			size="xs"
			disabled={busy || !description.trim() || items.length === 0}
		>
			Save basket
		</Button>
	</form>
{/snippet}
<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
	<div class="flex items-center justify-between">
		<div class="flex items-center gap-1.5">
			<Receipt size={14} class="text-muted-foreground" />
			<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Expenses</h3>
		</div>
		<span class="text-[10px] text-muted-foreground">{expenses.length} recent</span>
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading expenses…</p>
	{:else if loadError}
		<p class="text-xs text-danger">{loadError}</p>
	{:else}
		{#if canWrite && plans.length > 0 && accounts.length > 0}
			<Button variant="outline" size="xs" class="lg:hidden" onclick={() => (mobileFormOpen = true)}
				><Plus size={14} /> New basket</Button
			>
			<div class="hidden lg:block">{@render basketForm()}</div>
			{#if isMobile}
				<Sheet.Root bind:open={mobileFormOpen}>
					<Sheet.Content
						side="bottom"
						class="max-h-[85vh] overflow-y-auto pb-[env(safe-area-inset-bottom)] lg:hidden"
					>
						<Sheet.Header>
							<Sheet.Title>New basket</Sheet.Title>
						</Sheet.Header>
						{@render basketForm()}
					</Sheet.Content>
				</Sheet.Root>
			{/if}
		{/if}

		{#if expenses.length === 0}
			<p class="text-xs text-muted-foreground">No expenses yet.</p>
		{:else}
			<ul class="divide-y divide-border rounded-md border border-border">
				{#each expenses as expense (expense.id)}
					<li class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
						<span class="flex min-w-0 flex-col">
							<span class="truncate text-xs">{expense.description}</span>
							<span class="text-[10px] text-muted-foreground">
								{expense.occurredOn} · {expense.planName} · {expense.accountName} · {expense.itemCount ??
									expense.items.length} item(s)
							</span>
						</span>
						<span class="flex items-center gap-2">
							<span class="font-mono text-xs">{format(expense.totalMinor)}</span>
							{#if canWrite}
								<button
									type="button"
									class="text-muted-foreground hover:text-danger"
									aria-label="Delete expense"
									onclick={() => (deleteTarget = expense)}
								>
									<Trash2 size={12} />
								</button>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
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
