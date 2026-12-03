<script lang="ts">
	import {
		Archive,
		Banknote,
		CreditCard,
		HandCoins,
		Landmark,
		ListFilter,
		Pencil,
		Plus,
		Smartphone,
		Wallet
	} from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceAccount,
		FinanceAccountType,
		FinanceLedgerEntry,
		FinanceWorkspace
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import Confirm from '#lib/components/Confirm.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';
	import { accountTypeLabel, ledgerKindLabel } from '#lib/finance/labels.ts';
	import AccountDialog from './AccountDialog.svelte';
	import LedgerEntryDialog from './LedgerEntryDialog.svelte';

	/**
	 * The accounts & ledger surface. Accounts are rich cards grouped into
	 * assets and liabilities; every write opens its own dialog (AccountDialog,
	 * LedgerEntryDialog) so the panels stay read-only and uncluttered.
	 */
	interface Props {
		workspace: FinanceWorkspace;
	}

	let { workspace }: Props = $props();

	const canManage = $derived(workspace.permissions.workspaceManage);
	const canWrite = $derived(workspace.permissions.expenseWrite);
	const numberFormat = new Intl.NumberFormat('id-ID');
	const percentFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
	const format = (minor: number) => numberFormat.format(minor);

	const accountIcons: Record<FinanceAccountType, typeof Wallet> = {
		cash: Banknote,
		bank: Landmark,
		ewallet: Smartphone,
		credit_card: CreditCard,
		loan: HandCoins
	};

	let accounts = $state<FinanceAccount[]>([]);
	let ledger = $state<FinanceLedgerEntry[]>([]);
	let tab = $state<'accounts' | 'ledger'>('accounts');
	let groupBy = $state<'account' | 'none'>('account');
	let selectedAccountId = $state<string | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let generation = 0;

	let accountDialogOpen = $state(false);
	let editingAccount = $state<FinanceAccount | null>(null);
	let entryDialogOpen = $state(false);
	let archiveTarget = $state<FinanceAccount | null>(null);
	let archiving = $state(false);

	const assets = $derived(accounts.filter((a) => a.type !== 'credit_card' && a.type !== 'loan'));
	const liabilities = $derived(
		accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan')
	);
	const assetsTotal = $derived(assets.reduce((sum, account) => sum + account.balanceMinor, 0));
	const debtTotal = $derived(
		Math.abs(liabilities.reduce((sum, account) => sum + account.balanceMinor, 0))
	);
	const cashAfterDebt = $derived(assetsTotal - debtTotal);

	const selectedAccount = $derived(
		accounts.find((account) => account.id === selectedAccountId) ?? null
	);
	const visibleLedger = $derived(
		selectedAccountId ? ledger.filter((entry) => entry.accountId === selectedAccountId) : ledger
	);
	const ledgerGroups = $derived.by(() => {
		if (groupBy === 'none' || selectedAccountId) {
			return [{ key: 'all', account: selectedAccount, entries: visibleLedger }];
		}
		const groups: Record<
			string,
			{ key: string; account: FinanceAccount | null; entries: typeof ledger }
		> = {};
		for (const entry of visibleLedger) {
			let group = groups[entry.accountId];
			if (!group) {
				group = {
					key: entry.accountId,
					account: accounts.find((account) => account.id === entry.accountId) ?? null,
					entries: []
				};
				groups[entry.accountId] = group;
			}
			group.entries.push(entry);
		}
		return Object.values(groups);
	});

	function toggleFilter(id: string) {
		selectedAccountId = selectedAccountId === id ? null : id;
		if (selectedAccountId) tab = 'ledger';
	}

	function filterFromCard(event: MouseEvent, id: string) {
		if ((event.target as HTMLElement).closest('button, a, input, select')) return;
		toggleFilter(id);
	}

	$effect(() => {
		const id = workspace.id;
		const gen = ++generation;
		accounts = [];
		ledger = [];
		accountDialogOpen = false;
		editingAccount = null;
		entryDialogOpen = false;
		archiveTarget = null;
		selectedAccountId = null;
		loading = true;
		loadError = null;
		void load(id, gen);
	});

	async function load(workspaceID: string, gen: number) {
		try {
			const [rows, page] = await Promise.all([
				client.financeAccounts(workspaceID),
				client.financeLedger(workspaceID, { limit: 25 })
			]);
			if (gen !== generation) return;
			accounts = rows;
			ledger = page.entries;
		} catch (e) {
			if (gen !== generation) return;
			loadError = errorText(e);
		} finally {
			if (gen === generation) loading = false;
		}
	}

	async function reload() {
		await load(workspace.id, ++generation);
		bumpFinanceRevision();
	}

	function openCreate() {
		editingAccount = null;
		accountDialogOpen = true;
	}

	function openEdit(account: FinanceAccount) {
		editingAccount = account;
		accountDialogOpen = true;
	}

	async function accountSaved(saved: FinanceAccount | null) {
		editingAccount = null;
		await reload();
		flash({ kind: 'ok', title: saved ? 'Account saved' : 'Account archived' });
	}

	async function entrySaved() {
		await reload();
		flash({ kind: 'ok', title: 'Entry recorded' });
	}

	async function archiveAccount() {
		const target = archiveTarget;
		if (!target || archiving) return;
		archiveTarget = null;
		archiving = true;
		try {
			await client.financeAccountUpdate(target.id, { archived: true }, target.version);
			await reload();
			flash({ kind: 'ok', title: 'Account archived' });
		} catch (e) {
			// A stale card version must refresh, so the next attempt carries the
			// current version instead of repeating the same 409.
			await reload();
			flash({ kind: 'danger', title: 'Could not archive the account', description: errorText(e) });
		} finally {
			archiving = false;
		}
	}

	function accountNameOf(id: string): string {
		// The accounts endpoint excludes archived rows, so history can point at
		// an account the list no longer carries. Say so instead of "—".
		return accounts.find((account) => account.id === id)?.name ?? 'Archived account';
	}

	function interestLabel(bps: number): string {
		return `${percentFormat.format(bps / 100)}% interest`;
	}
</script>

{#snippet accountCard(account: FinanceAccount)}
	{@const Icon = accountIcons[account.type]}
	{@const liability = account.type === 'credit_card' || account.type === 'loan'}
	<!-- The card is pointer sugar over the explicit Filter button; the button owns
	     the keyboard path, so the article carries no tab stop. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<article
		class="flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3 text-left transition-colors motion-reduce:transition-none {selectedAccountId ===
		account.id
			? 'border-brand ring-1 ring-brand/30'
			: 'hover:border-border-strong border-border'}"
		onclick={(event) => filterFromCard(event, account.id)}
		onkeydown={(event) => {
			if (event.key === 'Enter' || event.key === ' ') {
				if ((event.target as HTMLElement).closest('button, a, input')) return;
				event.preventDefault();
				toggleFilter(account.id);
			}
		}}
		aria-label={`${account.name} · ${accountTypeLabel(account.type)}`}
	>
		<div class="flex items-start justify-between gap-2">
			<div class="flex min-w-0 items-center gap-2">
				<span
					class="grid size-6 shrink-0 place-items-center rounded-md bg-accent text-muted-foreground"
					aria-hidden="true"
				>
					<Icon size={13} strokeWidth={1.75} />
				</span>
				<div class="min-w-0">
					<p class="truncate text-sm font-medium">{account.name}</p>
				</div>
			</div>
			<div class="flex shrink-0 items-center gap-0.5">
				{#if canManage}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Edit ${account.name}`}
						onclick={() => openEdit(account)}
					>
						<Pencil size={13} aria-hidden="true" />
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Archive ${account.name}`}
						onclick={() => (archiveTarget = account)}
					>
						<Archive size={13} aria-hidden="true" />
					</Button>
				{/if}
				<button
					type="button"
					class="grid size-7 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
					aria-label={`Filter ledger by ${account.name}`}
					aria-pressed={selectedAccountId === account.id}
					onclick={() => toggleFilter(account.id)}
				>
					<ListFilter size={13} aria-hidden="true" />
				</button>
			</div>
		</div>
		<div class="flex items-end justify-between gap-2">
			<div class="min-w-0">
				<p
					class="truncate font-mono text-lg font-medium tracking-tight {liability
						? 'text-danger'
						: 'text-foreground'}"
				>
					{liability ? `-${format(Math.abs(account.balanceMinor))}` : format(account.balanceMinor)}
				</p>
				<p class="text-[10px] text-muted-foreground">
					{liability
						? account.balanceMinor > 0
							? `credit ${format(account.balanceMinor)}`
							: `owed ${format(Math.abs(account.balanceMinor))}`
						: `current balance`}
				</p>
			</div>
			<span class="shrink-0 text-right text-[10px] text-muted-foreground">
				{accountTypeLabel(account.type)}
				{#if account.currency}<span class="block font-mono">{account.currency}</span>{/if}
			</span>
		</div>
		{#if liability && (account.creditLimitMinor !== null || account.statementDay !== null || account.dueDay !== null || account.interestRateBps !== null)}
			<div
				class="flex flex-wrap gap-1 border-t border-border pt-1.5 text-[10px] text-muted-foreground"
			>
				{#if account.creditLimitMinor !== null}
					<span class="rounded-sm bg-accent px-1.5 py-0.5">
						Limit {format(account.creditLimitMinor)}
					</span>
				{/if}
				{#if account.statementDay !== null}
					<span class="rounded-sm bg-accent px-1.5 py-0.5">
						Statement day {account.statementDay}
					</span>
				{/if}
				{#if account.dueDay !== null}
					<span class="rounded-sm bg-accent px-1.5 py-0.5">Due day {account.dueDay}</span>
				{/if}
				{#if account.interestRateBps !== null}
					<span class="rounded-sm bg-accent px-1.5 py-0.5">
						{interestLabel(account.interestRateBps)}
					</span>
				{/if}
			</div>
		{/if}
	</article>
{/snippet}

{#snippet ledgerRow(entry: FinanceLedgerEntry, showAccount: boolean)}
	<li
		class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-b-0 lg:grid lg:grid-cols-[64px_minmax(0,1fr)_140px_100px]"
	>
		<span class="w-12 shrink-0 font-mono text-[10px] text-muted-foreground lg:w-auto">
			{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(
				new Date(`${entry.occurredOn}T00:00:00`)
			)}
		</span>
		<span class="flex min-w-0 flex-col gap-0.5">
			<span class="truncate text-sm">{entry.description || ledgerKindLabel(entry.kind)}</span>
			<span class="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
				<span>{ledgerKindLabel(entry.kind)}</span>
				{#if entry.counterAccountId}
					<span aria-hidden="true">→</span>
					<span class="truncate">{accountNameOf(entry.counterAccountId)}</span>
				{/if}
			</span>
		</span>
		<span class="hidden min-w-0 truncate text-xs text-muted-foreground lg:block">
			{showAccount ? accountNameOf(entry.accountId) : ledgerKindLabel(entry.kind)}
		</span>
		<span
			class="ml-auto font-mono text-sm lg:ml-0 lg:text-right {entry.amountMinor < 0
				? 'text-danger'
				: 'text-foreground'}"
		>
			{entry.amountMinor > 0 ? '+' : ''}{format(entry.amountMinor)}
		</span>
	</li>
{/snippet}

<div class="flex flex-col gap-4">
	<h3 class="sr-only">Accounts & ledger</h3>

	<div role="tablist" aria-label="Accounts and ledger" class="flex gap-1 xl:hidden">
		<button
			type="button"
			role="tab"
			id="accounts-tab"
			aria-controls="accounts-panel"
			aria-selected={tab === 'accounts'}
			class="h-9 rounded-md px-3 text-xs {tab === 'accounts'
				? 'bg-accent font-medium'
				: 'text-muted-foreground'}"
			onclick={() => (tab = 'accounts')}>Accounts</button
		>
		<button
			type="button"
			role="tab"
			id="ledger-tab"
			aria-controls="ledger-panel"
			aria-selected={tab === 'ledger'}
			class="h-9 rounded-md px-3 text-xs {tab === 'ledger'
				? 'bg-accent font-medium'
				: 'text-muted-foreground'}"
			onclick={() => (tab = 'ledger')}>Ledger</button
		>
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading accounts…</p>
	{:else if loadError}
		<p class="text-xs text-danger" role="alert">{loadError}</p>
	{:else}
		<div class="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)]">
			<div
				id="accounts-panel"
				role={tab === 'accounts' ? 'tabpanel' : undefined}
				aria-labelledby="accounts-tab"
				class="flex min-w-0 flex-col gap-4 {tab === 'accounts' ? '' : 'hidden xl:flex'}"
			>
				<section class="flex flex-col gap-2" aria-labelledby="assets-heading">
					<div class="flex items-center justify-between gap-2">
						<h4
							id="assets-heading"
							class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
						>
							Assets
						</h4>
						<span class="font-mono text-[10px] text-muted-foreground">{format(assetsTotal)}</span>
					</div>
					{#if assets.length === 0}
						<p class="text-xs text-muted-foreground">No asset accounts yet.</p>
					{:else}
						<div
							class="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2 lg:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]"
							data-testid="assets-grid"
						>
							{#each assets as account (account.id)}
								{@render accountCard(account)}
							{/each}
						</div>
					{/if}
				</section>

				<section class="flex flex-col gap-2" aria-labelledby="liabilities-heading">
					<div class="flex items-center justify-between gap-2">
						<h4
							id="liabilities-heading"
							class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
						>
							Debt
						</h4>
						<span class="font-mono text-[10px] text-muted-foreground">{format(debtTotal)}</span>
					</div>
					{#if liabilities.length === 0}
						<p class="text-xs text-muted-foreground">No card or loan accounts yet.</p>
					{:else}
						<div
							class="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2 lg:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]"
							data-testid="liabilities-grid"
						>
							{#each liabilities as account (account.id)}
								{@render accountCard(account)}
							{/each}
						</div>
					{/if}
				</section>

				<div class="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
					<span class="text-muted-foreground">Cash after debt</span>
					<span class="font-mono {cashAfterDebt < 0 ? 'text-danger' : 'text-foreground'}"
						>{format(cashAfterDebt)}</span
					>
				</div>
				<p class="text-[10px] leading-relaxed text-muted-foreground">
					Click a card to filter the ledger; click it again to show every account. Debt stays
					signed.
				</p>
			</div>

			<div
				id="ledger-panel"
				role={tab === 'ledger' ? 'tabpanel' : undefined}
				aria-labelledby="ledger-tab"
				class="flex min-w-0 flex-col gap-3 {tab === 'ledger' ? '' : 'hidden xl:flex'}"
			>
				<div class="flex flex-wrap items-start justify-between gap-2">
					<div class="min-w-0">
						<h4 class="truncate text-sm font-semibold tracking-tight">
							{selectedAccount ? selectedAccount.name : 'All accounts'}
						</h4>
						<p class="text-[11px] text-muted-foreground">
							{visibleLedger.length} ledger {visibleLedger.length === 1 ? 'entry' : 'entries'}
							{#if selectedAccount}
								· filtered
							{:else}
								· {groupBy === 'account' ? 'grouped by account' : 'newest first'}
							{/if}
						</p>
					</div>
					<div class="flex flex-wrap items-center gap-1.5">
						{#if selectedAccount}
							<Button
								variant="quiet"
								class="h-8 gap-1 px-2.5 text-xs"
								onclick={() => (selectedAccountId = null)}>Clear filter</Button
							>
						{:else}
							<Select.Root
								type="single"
								items={[
									{ value: 'account', label: 'Account' },
									{ value: 'none', label: 'None' }
								]}
								value={groupBy}
								onValueChange={(next) => {
									if (next) groupBy = next as 'account' | 'none';
								}}
							>
								<Select.Trigger
									aria-label="Group ledger by"
									class="h-8 justify-between rounded-md text-xs"
								>
									<span class="flex items-center gap-1.5">
										<ListFilter size={12} aria-hidden="true" />
										Group: <Select.Value />
									</span>
								</Select.Trigger>
								<Select.Content>
									<Select.Item value="account" label="Account" />
									<Select.Item value="none" label="None" />
								</Select.Content>
							</Select.Root>
						{/if}
						{#if canManage}
							<Button variant="quiet" class="h-8 gap-1.5 px-2.5 text-xs" onclick={openCreate}>
								<Plus size={13} aria-hidden="true" /> Add account
							</Button>
						{/if}
						{#if canWrite && accounts.length > 0}
							<Button
								variant="primary"
								class="h-8 gap-1.5 rounded-lg px-3 text-xs"
								onclick={() => (entryDialogOpen = true)}
							>
								<Plus size={13} aria-hidden="true" /> Record entry
							</Button>
						{/if}
					</div>
				</div>

				<div class="overflow-hidden rounded-lg border border-border bg-card">
					<div
						class="hidden min-h-9 items-center gap-3 border-b border-border bg-muted/40 px-3 text-[10px] font-medium tracking-wide text-muted-foreground uppercase lg:grid lg:grid-cols-[64px_minmax(0,1fr)_140px_100px]"
					>
						<span>Date</span>
						<span>Description</span>
						<span>{selectedAccount ? 'Kind' : 'Account'}</span>
						<span class="text-right">Amount</span>
					</div>

					{#if visibleLedger.length === 0}
						<p class="px-3 py-3 text-xs text-muted-foreground">
							{selectedAccount ? 'No entries for this account yet.' : 'No money movement yet.'}
						</p>
					{:else}
						{#each ledgerGroups as group (group.key)}
							{#if group.account}
								<div
									class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-3 py-2"
								>
									<span class="flex items-center gap-1.5 text-xs font-medium">
										<span class="truncate">Account · {group.account.name}</span>
										<span class="text-[10px] font-normal text-muted-foreground uppercase">
											{accountTypeLabel(group.account.type)} · {group.entries.length} entries
										</span>
									</span>
									<span class="font-mono text-[11px] text-muted-foreground">
										{format(group.account.balanceMinor)}
									</span>
								</div>
							{/if}
							<ul>
								{#each group.entries as entry (entry.id)}
									{@render ledgerRow(entry, !group.account)}
								{/each}
							</ul>
						{/each}
					{/if}

					<div
						class="flex flex-wrap items-center justify-between gap-2 bg-muted/50 px-3 py-1.5 text-[10px] text-muted-foreground"
					>
						<span>
							{selectedAccount
								? 'one account selected · click it again to clear the filter'
								: groupBy === 'account'
									? 'grouped by account · click a card to filter'
									: 'one flat list across accounts · grouped view is one click away'}
						</span>
						<span class="font-mono">{visibleLedger.length} entries</span>
					</div>
				</div>
			</div>
		</div>
	{/if}
</div>

<AccountDialog
	bind:open={accountDialogOpen}
	{workspace}
	account={editingAccount}
	onSaved={(saved) => void accountSaved(saved)}
	onClose={() => {
		accountDialogOpen = false;
		editingAccount = null;
	}}
/>

<LedgerEntryDialog
	bind:open={entryDialogOpen}
	{workspace}
	{accounts}
	onSaved={() => void entrySaved()}
	onClose={() => (entryDialogOpen = false)}
/>

{#if archiveTarget}
	<Confirm
		heading={`Archive ${archiveTarget.name}?`}
		description="The account leaves the lists and new entries stop. Its ledger history stays."
		confirmLabel="Archive account"
		onConfirm={() => void archiveAccount()}
		onClose={() => (archiveTarget = null)}
	/>
{/if}
