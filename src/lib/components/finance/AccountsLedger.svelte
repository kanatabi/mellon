<script lang="ts">
	import { Plus, Wallet } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceAccount,
		FinanceAccountType,
		FinanceLedgerEntry,
		FinanceWorkspace
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';

	interface Props {
		workspace: FinanceWorkspace;
	}

	let { workspace }: Props = $props();

	const canManage = $derived(workspace.permissions.workspaceManage);
	const canWrite = $derived(workspace.permissions.expenseWrite);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);
	const today = () => {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: workspace.timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	};

	let accounts = $state<FinanceAccount[]>([]);
	let ledger = $state<FinanceLedgerEntry[]>([]);
	let tab = $state<'accounts' | 'ledger'>('accounts');
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let generation = 0;

	let accountName = $state('');
	let accountType = $state<FinanceAccountType>('bank');
	let opening = $state(0);
	let creditLimit = $state<number | null>(null);
	let statementDay = $state<number | null>(null);
	let dueDay = $state<number | null>(null);
	let interestBps = $state<number | null>(null);
	let accountBusy = $state(false);

	let entryKind = $state<'income' | 'transfer' | 'debt'>('income');
	let fromID = $state<string | null>(null);
	let toID = $state<string | null>(null);
	let liabilityID = $state<string | null>(null);
	let amount = $state(0);
	let interest = $state(0);
	let occurredOn = $state(today());
	let description = $state('');
	let entryBusy = $state(false);
	let entryError = $state<string | null>(null);

	const assets = $derived(accounts.filter((a) => a.type !== 'credit_card' && a.type !== 'loan'));
	const liabilities = $derived(
		accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan')
	);

	$effect(() => {
		const id = workspace.id;
		const gen = ++generation;
		accounts = [];
		ledger = [];
		fromID = null;
		toID = null;
		liabilityID = null;
		occurredOn = today();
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
			if (!fromID) fromID = rows.find((a) => a.type === 'bank')?.id ?? rows[0]?.id ?? null;
			if (!toID) toID = rows.find((a) => a.type === 'credit_card')?.id ?? rows[1]?.id ?? null;
			if (!liabilityID)
				liabilityID = rows.find((a) => a.type === 'credit_card' || a.type === 'loan')?.id ?? null;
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

	async function createAccount() {
		if (!accountName.trim() || accountBusy) return;
		accountBusy = true;
		try {
			const liability = accountType === 'credit_card' || accountType === 'loan';
			const signedOpening = liability ? -Math.abs(opening) : Math.abs(opening);
			await client.financeAccountCreate(workspace.id, {
				name: accountName.trim(),
				type: accountType,
				openingBalanceMinor: signedOpening,
				...(accountType === 'credit_card' && creditLimit !== null
					? { creditLimitMinor: creditLimit }
					: {}),
				...(accountType === 'credit_card'
					? {
							...(statementDay !== null ? { statementDay } : {}),
							...(dueDay !== null ? { dueDay } : {})
						}
					: {}),
				...((accountType === 'credit_card' || accountType === 'loan') && interestBps !== null
					? { interestRateBps: interestBps }
					: {})
			});
			accountName = '';
			opening = 0;
			await reload();
			flash({ kind: 'ok', title: 'Account created' });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not create the account', description: errorText(e) });
		} finally {
			accountBusy = false;
		}
	}

	async function submitEntry() {
		if (entryBusy || amount <= 0) return;
		entryBusy = true;
		entryError = null;
		const clientId = crypto.randomUUID();
		try {
			if (entryKind === 'income') {
				if (!fromID) throw new Error('choose an account');
				await client.financeIncomeCreate(workspace.id, {
					accountId: fromID,
					amountMinor: Math.abs(amount),
					occurredOn,
					description: description.trim(),
					clientId
				});
			} else if (entryKind === 'transfer') {
				if (!fromID || !toID) throw new Error('choose both accounts');
				await client.financeTransferCreate(workspace.id, {
					fromAccountId: fromID,
					toAccountId: toID,
					amountMinor: Math.abs(amount),
					occurredOn,
					description: description.trim(),
					clientId
				});
			} else {
				if (!fromID || !liabilityID) throw new Error('choose the source and liability');
				await client.financeDebtPaymentCreate(workspace.id, {
					sourceAccountId: fromID,
					liabilityAccountId: liabilityID,
					principalMinor: Math.abs(amount),
					interestMinor: Math.max(0, Math.abs(interest)),
					occurredOn,
					description: description.trim(),
					clientId
				});
			}
			amount = 0;
			interest = 0;
			description = '';
			await reload();
			flash({ kind: 'ok', title: 'Entry recorded' });
		} catch (e) {
			entryError = errorText(e);
		} finally {
			entryBusy = false;
		}
	}

	function accountNameOf(id: string): string {
		return accounts.find((account) => account.id === id)?.name ?? '—';
	}
</script>

<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<Wallet size={14} class="text-muted-foreground" />
			<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
				Accounts & ledger
			</h3>
		</div>
		<span class="text-[10px] text-muted-foreground">{accounts.length} accounts</span>
	</div>

	{#if loading}
		<p class="text-xs text-muted-foreground">Loading accounts…</p>
	{:else if loadError}
		<p class="text-xs text-danger">{loadError}</p>
	{:else}
		<div
			class="flex gap-1 border-b border-border pb-2"
			role="tablist"
			aria-label="Accounts and ledger"
		>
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
		{#if tab === 'accounts'}
			<div
				id="accounts-panel"
				role="tabpanel"
				aria-labelledby="accounts-tab"
				class="grid gap-3 md:grid-cols-2"
			>
				<div class="flex flex-col gap-1.5">
					<h4 class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
						Assets
					</h4>
					{#each assets as account (account.id)}
						<div
							class="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5"
						>
							<span class="text-xs"
								>{account.name}<span class="ml-1 text-[9px] text-muted-foreground"
									>{account.type}</span
								></span
							>
							<span class="font-mono text-xs">{format(account.balanceMinor)}</span>
						</div>
					{:else}
						<p class="text-xs text-muted-foreground">No asset accounts.</p>
					{/each}
				</div>
				<div class="flex flex-col gap-1.5">
					<h4 class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
						Liabilities
					</h4>
					{#each liabilities as account (account.id)}
						<div
							class="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5"
						>
							<span class="text-xs"
								>{account.name}<span class="ml-1 text-[9px] text-muted-foreground"
									>{account.type}</span
								></span
							>
							<span class="font-mono text-xs"
								>{account.balanceMinor > 0
									? `credit ${format(account.balanceMinor)}`
									: `owed ${format(Math.abs(account.balanceMinor))}`}</span
							>
						</div>
					{:else}
						<p class="text-xs text-muted-foreground">No card or loan accounts.</p>
					{/each}
				</div>
			</div>

			{#if canManage}
				<form
					class="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background p-3"
					onsubmit={(e) => {
						e.preventDefault();
						void createAccount();
					}}
				>
					<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
						>Name<Input bind:value={accountName} maxlength={60} class="w-36" /></label
					>
					<div class="flex flex-col gap-1 text-[11px] text-muted-foreground">
						Type
						<div class="flex flex-wrap gap-1">
							{#each ['cash', 'bank', 'ewallet', 'credit_card', 'loan'] as option (option)}
								<button
									type="button"
									class="rounded-md border px-2 py-1 text-[10px] {accountType === option
										? 'border-brand bg-accent'
										: 'border-border'}"
									onclick={() => (accountType = option as FinanceAccountType)}
								>
									{option}
								</button>
							{/each}
						</div>
					</div>
					<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
						>{accountType === 'credit_card' || accountType === 'loan' ? 'Owed' : 'Opening'}
						<Input
							type="number"
							min="0"
							step="1"
							bind:value={opening}
							class="w-28 font-mono"
						/></label
					>
					{#if accountType === 'credit_card'}
						<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
							>Limit<Input
								type="number"
								min="0"
								step="1"
								bind:value={creditLimit}
								class="w-24 font-mono"
							/></label
						>
						<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
							>Statement<Input
								type="number"
								min="1"
								max="28"
								bind:value={statementDay}
								class="w-16"
							/></label
						>
						<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
							>Due<Input type="number" min="1" max="28" bind:value={dueDay} class="w-16" /></label
						>
					{/if}
					{#if accountType === 'credit_card' || accountType === 'loan'}
						<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
							>Interest bps<Input
								type="number"
								min="0"
								step="1"
								bind:value={interestBps}
								class="w-20"
							/></label
						>
					{/if}
					<Button
						type="submit"
						variant="primary"
						size="xs"
						disabled={accountBusy || !accountName.trim()}
					>
						<Plus size={14} /> Add account
					</Button>
				</form>
			{/if}
		{:else}
			<div
				id="ledger-panel"
				role="tabpanel"
				aria-labelledby="ledger-tab"
				class="flex flex-col gap-2"
			>
				{#if canWrite && accounts.length > 0}
					<div class="flex flex-col gap-2 border-t border-border pt-3">
						<div class="flex flex-wrap items-center gap-1">
							{#each [{ id: 'income', label: 'Income' }, { id: 'transfer', label: 'Transfer' }, { id: 'debt', label: 'Debt payment' }] as option (option.id)}
								<button
									type="button"
									class="rounded-md border px-2 py-1 text-[11px] {entryKind === option.id
										? 'border-brand bg-accent'
										: 'border-border'}"
									onclick={() => (entryKind = option.id as 'income' | 'transfer' | 'debt')}
								>
									{option.label}
								</button>
							{/each}
						</div>
						<form
							class="flex flex-wrap items-end gap-2"
							onsubmit={(e) => {
								e.preventDefault();
								void submitEntry();
							}}
						>
							<div class="flex flex-col gap-1 text-[11px] text-muted-foreground">
								{entryKind === 'debt' ? 'From' : entryKind === 'transfer' ? 'From' : 'Account'}
								<div class="flex flex-wrap gap-1">
									{#each accounts as account (account.id)}
										<button
											type="button"
											class="rounded-md border px-1.5 py-0.5 text-[10px] {fromID === account.id
												? 'border-brand bg-accent'
												: 'border-border'}"
											onclick={() => (fromID = account.id)}
										>
											{account.name}
										</button>
									{/each}
								</div>
							</div>
							{#if entryKind !== 'income'}
								<div class="flex flex-col gap-1 text-[11px] text-muted-foreground">
									{entryKind === 'debt' ? 'Liability' : 'To'}
									<div class="flex flex-wrap gap-1">
										{#each entryKind === 'debt' ? liabilities : accounts as account (account.id)}
											<button
												type="button"
												class="rounded-md border px-1.5 py-0.5 text-[10px] {(entryKind === 'debt'
													? liabilityID
													: toID) === account.id
													? 'border-brand bg-accent'
													: 'border-border'}"
												onclick={() =>
													entryKind === 'debt' ? (liabilityID = account.id) : (toID = account.id)}
											>
												{account.name}
											</button>
										{/each}
									</div>
								</div>
							{/if}
							<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
								>{entryKind === 'debt' ? 'Principal' : 'Amount'}
								<Input
									type="number"
									min="0"
									step="1"
									bind:value={amount}
									class="w-28 font-mono"
								/></label
							>
							{#if entryKind === 'debt'}
								<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
									>Interest<Input
										type="number"
										min="0"
										step="1"
										bind:value={interest}
										class="w-24 font-mono"
									/></label
								>
							{/if}
							<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
								>Date<Input type="date" bind:value={occurredOn} /></label
							>
							<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
								>Description<Input bind:value={description} maxlength={200} class="w-44" /></label
							>
							<Button type="submit" variant="primary" size="xs" disabled={entryBusy || amount <= 0}>
								Record
							</Button>
						</form>
						{#if entryError}
							<p class="text-xs text-danger">{entryError}</p>
						{/if}
					</div>
				{/if}

				<div class="flex flex-col gap-1.5 border-t border-border pt-3">
					<h4 class="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
						Recent ledger
					</h4>
					{#if ledger.length === 0}
						<p class="text-xs text-muted-foreground">No money movement yet.</p>
					{:else}
						<ul class="divide-y divide-border rounded-md border border-border">
							{#each ledger as entry (entry.id)}
								<li class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
									<span class="flex min-w-0 flex-col">
										<span class="truncate text-xs">{entry.description || entry.kind}</span>
										<span class="text-[10px] text-muted-foreground"
											>{entry.occurredOn} · {accountNameOf(entry.accountId)} · {entry.kind}</span
										>
									</span>
									<span
										class="font-mono text-xs {entry.amountMinor < 0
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
			</div>
		{/if}
	{/if}
</div>
