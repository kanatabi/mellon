<script lang="ts">
	import {
		Archive,
		Banknote,
		CreditCard,
		HandCoins,
		Landmark,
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
	import Confirm from '#lib/components/Confirm.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';
	import { accountTypeLabel, ledgerKindLabel } from '#lib/finance/labels.ts';
	import AccountDialog from './AccountDialog.svelte';
	import SectionHint from '#lib/components/SectionHint.svelte';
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

	$effect(() => {
		const id = workspace.id;
		const gen = ++generation;
		accounts = [];
		ledger = [];
		accountDialogOpen = false;
		editingAccount = null;
		entryDialogOpen = false;
		archiveTarget = null;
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

<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<Wallet size={14} class="text-muted-foreground" aria-hidden="true" />
			<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
				Accounts & ledger
			</h3>
			<SectionHint
				text="Accounts hold balances; the ledger records income, transfers and debt payments."
				label="About accounts and ledger"
				side="right"
			/>
		</div>
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading accounts…</p>
	{:else if loadError}
		<p class="text-xs text-danger" role="alert">{loadError}</p>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
			<div class="flex gap-1" role="tablist" aria-label="Accounts and ledger">
				<button
					type="button"
					role="tab"
					id="accounts-tab"
					aria-controls="accounts-panel"
					aria-selected={tab === 'accounts'}
					class="rounded-md px-2.5 py-1 text-xs {tab === 'accounts'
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
					class="rounded-md px-2.5 py-1 text-xs {tab === 'ledger'
						? 'bg-accent font-medium'
						: 'text-muted-foreground'}"
					onclick={() => (tab = 'ledger')}>Ledger</button
				>
			</div>
			{#if tab === 'accounts' && canManage}
				<Button variant="quiet" class="h-9 gap-1.5 rounded-lg px-3" onclick={openCreate}>
					<Plus size={14} aria-hidden="true" /> Add account
				</Button>
			{:else if tab === 'ledger' && canWrite && accounts.length > 0}
				<Button
					variant="quiet"
					class="h-9 gap-1.5 rounded-lg px-3"
					onclick={() => (entryDialogOpen = true)}
				>
					<Plus size={14} aria-hidden="true" /> Record entry
				</Button>
			{/if}
		</div>

		{#if tab === 'accounts'}
			<div
				id="accounts-panel"
				role="tabpanel"
				aria-labelledby="accounts-tab"
				class="flex flex-col gap-4"
			>
				<section class="flex flex-col gap-2" aria-labelledby="assets-heading">
					<div class="flex items-center justify-between gap-2">
						<h4
							id="assets-heading"
							class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
						>
							Assets
						</h4>
						<span class="font-mono text-[10px] text-muted-foreground">{assets.length}</span>
					</div>
					{#if assets.length === 0}
						<p class="text-xs text-muted-foreground">No asset accounts yet.</p>
					{:else}
						<div
							class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3"
							data-testid="assets-grid"
						>
							{#each assets as account (account.id)}
								{@const Icon = accountIcons[account.type]}
								<article
									class="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-3.5"
								>
									<div class="flex items-start justify-between gap-2">
										<div class="flex min-w-0 items-center gap-2.5">
											<span
												class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-teal"
											>
												<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
											</span>
											<div class="min-w-0">
												<p class="truncate text-sm font-medium">{account.name}</p>
												<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
													{accountTypeLabel(account.type)}
												</p>
											</div>
										</div>
										{#if canManage}
											<div class="flex shrink-0 items-center gap-0.5">
												<Button
													variant="soft"
													size="icon-sm"
													aria-label={`Edit ${account.name}`}
													onclick={() => openEdit(account)}
												>
													<Pencil size={14} aria-hidden="true" />
												</Button>
												<Button
													variant="soft"
													size="icon-sm"
													aria-label={`Archive ${account.name}`}
													onclick={() => (archiveTarget = account)}
												>
													<Archive size={14} aria-hidden="true" />
												</Button>
											</div>
										{/if}
									</div>
									<div class="flex items-end justify-between gap-2">
										<div class="min-w-0">
											<p class="truncate font-mono text-lg font-medium tracking-tight">
												{format(account.balanceMinor)}
											</p>
											<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
												current balance
											</p>
										</div>
										<span class="font-mono text-[10px] text-muted-foreground">
											{account.currency}
										</span>
									</div>
								</article>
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
							Liabilities
						</h4>
						<span class="font-mono text-[10px] text-muted-foreground">{liabilities.length}</span>
					</div>
					{#if liabilities.length === 0}
						<p class="text-xs text-muted-foreground">No card or loan accounts yet.</p>
					{:else}
						<div
							class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3"
							data-testid="liabilities-grid"
						>
							{#each liabilities as account (account.id)}
								{@const Icon = accountIcons[account.type]}
								<article
									class="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-3.5"
								>
									<div class="flex items-start justify-between gap-2">
										<div class="flex min-w-0 items-center gap-2.5">
											<span
												class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-danger"
											>
												<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
											</span>
											<div class="min-w-0">
												<p class="truncate text-sm font-medium">{account.name}</p>
												<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
													{accountTypeLabel(account.type)}
												</p>
											</div>
										</div>
										{#if canManage}
											<div class="flex shrink-0 items-center gap-0.5">
												<Button
													variant="soft"
													size="icon-sm"
													aria-label={`Edit ${account.name}`}
													onclick={() => openEdit(account)}
												>
													<Pencil size={14} aria-hidden="true" />
												</Button>
												<Button
													variant="soft"
													size="icon-sm"
													aria-label={`Archive ${account.name}`}
													onclick={() => (archiveTarget = account)}
												>
													<Archive size={14} aria-hidden="true" />
												</Button>
											</div>
										{/if}
									</div>
									<div class="flex items-end justify-between gap-2">
										<div class="min-w-0">
											<p
												class="truncate font-mono text-lg font-medium tracking-tight {account.balanceMinor >
												0
													? 'text-accent-teal'
													: 'text-danger'}"
											>
												{account.balanceMinor > 0
													? `credit ${format(account.balanceMinor)}`
													: `owed ${format(Math.abs(account.balanceMinor))}`}
											</p>
											<p class="text-[10px] tracking-wide text-muted-foreground uppercase">
												{account.balanceMinor > 0 ? 'credit balance' : 'outstanding'}
											</p>
										</div>
										<span class="font-mono text-[10px] text-muted-foreground">
											{account.currency}
										</span>
									</div>
									{#if account.creditLimitMinor !== null || account.statementDay !== null || account.dueDay !== null || account.interestRateBps !== null}
										<div
											class="flex flex-wrap gap-1.5 border-t border-border pt-2 text-[10px] text-muted-foreground"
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
												<span class="rounded-sm bg-accent px-1.5 py-0.5">
													Due day {account.dueDay}
												</span>
											{/if}
											{#if account.interestRateBps !== null}
												<span class="rounded-sm bg-accent px-1.5 py-0.5">
													{interestLabel(account.interestRateBps)}
												</span>
											{/if}
										</div>
									{/if}
								</article>
							{/each}
						</div>
					{/if}
				</section>
			</div>
		{:else}
			<div
				id="ledger-panel"
				role="tabpanel"
				aria-labelledby="ledger-tab"
				class="flex flex-col gap-3"
			>
				<h4 class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
					Recent ledger
				</h4>

				{#if ledger.length === 0}
					<p
						class="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground"
					>
						No money movement yet.
					</p>
				{:else}
					<ul class="divide-y divide-border rounded-md border border-border">
						{#each ledger as entry (entry.id)}
							<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
								<span class="flex min-w-0 flex-col gap-0.5">
									<span class="truncate text-sm">
										{entry.description || ledgerKindLabel(entry.kind)}
									</span>
									<span
										class="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground"
									>
										<span class="rounded-sm bg-accent px-1.5 py-0.5">
											{ledgerKindLabel(entry.kind)}
										</span>
										<span class="font-mono">{entry.occurredOn}</span>
										<span aria-hidden="true">·</span>
										<span class="truncate">{accountNameOf(entry.accountId)}</span>
										{#if entry.counterAccountId}
											<span class="truncate">→ {accountNameOf(entry.counterAccountId)}</span>
										{/if}
									</span>
								</span>
								<span
									class="font-mono text-sm {entry.amountMinor < 0
										? 'text-danger'
										: 'text-foreground'}"
								>
									{entry.amountMinor > 0 ? '+' : ''}{format(entry.amountMinor)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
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
