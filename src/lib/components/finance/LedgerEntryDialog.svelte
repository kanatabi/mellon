<script lang="ts">
	import { X } from 'lucide-svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import MoneyInput from './MoneyInput.svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import { accountTypeLabel, ledgerKindLabel } from '#lib/finance/labels.ts';
	import type { FinanceAccount, FinanceWorkspace } from '#lib/api/types.ts';

	/**
	 * The ledger recorder — income, transfer and debt payment in one door.
	 * It used to live inline at the bottom of the ledger tab; keeping it in a
	 * dialog gives the account pickers, money fields and the date room to
	 * breathe, and leaves the ledger itself a read-only list.
	 *
	 * Every write rides finance:expense.write. Kind copy comes from
	 * ledgerKindLabel() — the wire values never reach the screen.
	 */
	interface Props {
		open?: boolean; // $bindable
		workspace: FinanceWorkspace;
		accounts: FinanceAccount[];
		/** Seeds the selected kind each time the dialog opens. Defaults to income. */
		initialKind?: 'income' | 'transfer' | 'debt';
		onSaved: () => void;
		onClose: () => void;
	}

	let {
		open = $bindable(false),
		workspace,
		accounts,
		initialKind = 'income',
		onSaved,
		onClose
	}: Props = $props();

	type EntryKind = 'income' | 'transfer' | 'debt_payment';

	const seedKind = $derived<EntryKind>(initialKind === 'debt' ? 'debt_payment' : initialKind);

	const canWrite = $derived(workspace.permissions.expenseWrite);
	const liabilities = $derived(
		accounts.filter((account) => account.type === 'credit_card' || account.type === 'loan')
	);

	const kindItems = [
		{ value: 'income', label: ledgerKindLabel('income') },
		{ value: 'transfer', label: ledgerKindLabel('transfer') },
		{ value: 'debt_payment', label: ledgerKindLabel('debt_payment') }
	] satisfies { value: EntryKind; label: string }[];

	const labelClass = 'text-[11px] font-medium tracking-wide text-muted-foreground uppercase';
	const hintClass = 'font-mono text-[10px] text-muted-foreground/80';
	const errorClass =
		'rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs leading-relaxed break-words text-danger';

	function today() {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: workspace.timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	}

	/** A real calendar date, not just a string the browser accepted. */
	function validDate(value: string): boolean {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
		const parsed = new Date(`${value}T00:00:00Z`);
		return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
	}

	let kind = $state<EntryKind>('income');
	let fromID = $state<string | null>(null);
	let toID = $state<string | null>(null);
	let liabilityID = $state<string | null>(null);
	let amount = $state(0);
	let interest = $state(0);
	let occurredOn = $state(today());
	let description = $state('');
	let saving = $state(false);
	let entryError = $state<string | null>(null);
	let seedKey = '';
	let closeGuard = false;

	$effect(() => {
		if (!open) {
			seedKey = '';
			return;
		}
		const key = `${workspace.id}:${seedKind}:${accounts.map((account) => account.id).join(',')}`;
		if (key === seedKey) return;
		seedKey = key;
		kind = seedKind;
		fromID = accounts.find((account) => account.type === 'bank')?.id ?? accounts[0]?.id ?? null;
		toID =
			accounts.find((account) => account.type === 'credit_card')?.id ?? accounts[1]?.id ?? null;
		liabilityID = liabilities[0]?.id ?? null;
		amount = 0;
		interest = 0;
		occurredOn = today();
		description = '';
		entryError = null;
	});

	function close() {
		if (closeGuard) return;
		closeGuard = true;
		open = false;
		onClose();
		queueMicrotask(() => {
			closeGuard = false;
		});
	}

	const fromLabel = $derived(
		kind === 'transfer' ? 'From account' : kind === 'debt_payment' ? 'Pay from' : 'Account'
	);

	const accountOptions = $derived(
		accounts.map((account) => ({
			value: account.id,
			label: `${account.name} · ${accountTypeLabel(account.type)}`
		}))
	);
	const liabilityOptions = $derived(
		liabilities.map((account) => ({
			value: account.id,
			label: `${account.name} · ${accountTypeLabel(account.type)}`
		}))
	);

	async function submit() {
		if (saving || !canWrite) return;
		if (amount <= 0) {
			entryError = 'Enter an amount above zero.';
			return;
		}
		if (!validDate(occurredOn)) {
			entryError = 'Choose a valid date.';
			return;
		}
		if (kind === 'income' && !fromID) {
			entryError = 'Choose the account that receives the income.';
			return;
		}
		if (kind === 'transfer') {
			if (!fromID || !toID) {
				entryError = 'Choose both accounts for the transfer.';
				return;
			}
			if (fromID === toID) {
				entryError = 'Choose two different accounts for the transfer.';
				return;
			}
		}
		if (kind === 'debt_payment') {
			if (!fromID || !liabilityID) {
				entryError = 'Choose the paying account and the liability.';
				return;
			}
			if (fromID === liabilityID) {
				entryError = 'The paying account and the liability must differ.';
				return;
			}
		}

		saving = true;
		entryError = null;
		const clientId = crypto.randomUUID();
		try {
			if (kind === 'income') {
				await client.financeIncomeCreate(workspace.id, {
					accountId: fromID!,
					amountMinor: Math.abs(amount),
					occurredOn,
					description: description.trim(),
					clientId
				});
			} else if (kind === 'transfer') {
				await client.financeTransferCreate(workspace.id, {
					fromAccountId: fromID!,
					toAccountId: toID!,
					amountMinor: Math.abs(amount),
					occurredOn,
					description: description.trim(),
					clientId
				});
			} else {
				await client.financeDebtPaymentCreate(workspace.id, {
					sourceAccountId: fromID!,
					liabilityAccountId: liabilityID!,
					principalMinor: Math.abs(amount),
					interestMinor: Math.max(0, Math.abs(interest)),
					occurredOn,
					description: description.trim(),
					clientId
				});
			}
			onSaved();
			close();
		} catch (e) {
			entryError = errorText(e);
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) close();
	}}
>
	<Dialog.Content
		showCloseButton={false}
		class="max-h-[85vh] gap-0 overflow-y-auto rounded-lg p-0 sm:max-w-xl"
	>
		<div
			class="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-popover/95 px-5 py-4 backdrop-blur"
		>
			<Dialog.Header class="gap-1.5">
				<Dialog.Title class="text-xl font-semibold tracking-tight">Record entry</Dialog.Title>
				<Dialog.Description class="text-xs leading-relaxed text-muted-foreground">
					Income, a transfer between accounts, or a payment against a card or loan.
				</Dialog.Description>
			</Dialog.Header>
			<Dialog.Close
				class="grid size-9 shrink-0 place-items-center rounded-lg border-0 bg-transparent p-0 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			>
				<X class="size-4" aria-hidden="true" />
				<span class="sr-only">Close</span>
			</Dialog.Close>
		</div>

		<div class="flex flex-col gap-5 px-5 py-4">
			{#if !canWrite}
				<p
					class="rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed text-muted-foreground"
				>
					Your role can view the ledger but not record entries. Ask a workspace admin for
					<code class="font-mono">finance:expense.write</code>.
				</p>
			{/if}

			<div class="flex flex-wrap gap-1" role="group" aria-label="Entry kind">
				{#each kindItems as option (option.value)}
					<button
						type="button"
						aria-pressed={kind === option.value}
						class="h-9 rounded-lg border px-3 text-xs transition-colors {kind === option.value
							? 'border-brand bg-accent font-medium'
							: 'border-border bg-card text-muted-foreground hover:text-foreground'}"
						onclick={() => (kind = option.value)}
					>
						{option.label}
					</button>
				{/each}
			</div>

			<form
				id="ledger-entry-fields"
				class="flex flex-col gap-4"
				onsubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="flex flex-col gap-1.5">
						<span class={labelClass}>{fromLabel}</span>
						<Select.Root
							type="single"
							items={accountOptions}
							value={fromID ?? undefined}
							disabled={!canWrite || saving}
							onValueChange={(next) => (fromID = next)}
						>
							<Select.Trigger
								aria-label={fromLabel}
								class="h-9 w-full justify-between rounded-lg py-0"
							>
								<Select.Value placeholder="Choose account" />
							</Select.Trigger>
							<Select.Content>
								{#each accountOptions as option (option.value)}
									<Select.Item value={option.value} label={option.label} />
								{/each}
							</Select.Content>
						</Select.Root>
					</div>

					{#if kind === 'transfer'}
						<div class="flex flex-col gap-1.5">
							<span class={labelClass}>To account</span>
							<Select.Root
								type="single"
								items={accountOptions}
								value={toID ?? undefined}
								disabled={!canWrite || saving}
								onValueChange={(next) => (toID = next)}
							>
								<Select.Trigger
									aria-label="To account"
									class="h-9 w-full justify-between rounded-lg py-0"
								>
									<Select.Value placeholder="Choose account" />
								</Select.Trigger>
								<Select.Content>
									{#each accountOptions as option (option.value)}
										<Select.Item value={option.value} label={option.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
					{:else if kind === 'debt_payment'}
						<div class="flex flex-col gap-1.5">
							<span class={labelClass}>Liability</span>
							<Select.Root
								type="single"
								items={liabilityOptions}
								value={liabilityID ?? undefined}
								disabled={!canWrite || saving || liabilityOptions.length === 0}
								onValueChange={(next) => (liabilityID = next)}
							>
								<Select.Trigger
									aria-label="Liability account"
									class="h-9 w-full justify-between rounded-lg py-0"
								>
									<Select.Value placeholder="Choose card or loan" />
								</Select.Trigger>
								<Select.Content>
									{#each liabilityOptions as option (option.value)}
										<Select.Item value={option.value} label={option.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>
					{/if}
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="flex flex-col gap-1.5">
						<span class={labelClass}>
							{kind === 'debt_payment' ? 'Principal' : 'Amount'}
						</span>
						<MoneyInput
							bind:value={amount}
							currency={workspace.defaultCurrency}
							ariaLabel={kind === 'debt_payment' ? 'Principal amount' : 'Amount'}
							disabled={!canWrite || saving}
						/>
					</div>
					{#if kind === 'debt_payment'}
						<div class="flex flex-col gap-1.5">
							<span class={labelClass}>Interest</span>
							<MoneyInput
								bind:value={interest}
								currency={workspace.defaultCurrency}
								ariaLabel="Interest amount"
								disabled={!canWrite || saving}
							/>
							<span class={hintClass}>optional · part of this payment</span>
						</div>
					{/if}
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<label class="flex flex-col gap-1.5">
						<span class={labelClass}>Date</span>
						<Input
							type="date"
							bind:value={occurredOn}
							class="h-9 font-mono"
							disabled={!canWrite || saving}
						/>
					</label>
					<label class="flex flex-col gap-1.5">
						<span class={labelClass}>Description</span>
						<Input
							bind:value={description}
							maxlength={200}
							autocomplete="off"
							placeholder="Optional note"
							class="h-9"
							disabled={!canWrite || saving}
						/>
					</label>
				</div>

				{#if kind === 'debt_payment' && liabilities.length === 0}
					<p class="text-xs text-muted-foreground">
						There is no card or loan account to pay. Add one first.
					</p>
				{/if}

				{#if entryError}
					<p class={errorClass} role="alert">{entryError}</p>
				{/if}
			</form>
		</div>

		<Dialog.Footer
			class="sticky bottom-0 z-10 mx-0 mt-0 mb-0 flex-col-reverse items-stretch gap-2 rounded-none border-border bg-popover/95 px-5 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between"
		>
			<p class="text-[10px] leading-relaxed text-muted-foreground">
				Entries post to the ledger immediately.
			</p>
			<div class="flex items-center justify-end gap-2">
				<Button type="button" variant="quiet" class="h-9 rounded-lg px-4" onclick={close}>
					Cancel
				</Button>
				<Button
					type="submit"
					form="ledger-entry-fields"
					variant="primary"
					class="h-9 rounded-lg px-4"
					disabled={!canWrite ||
						saving ||
						amount <= 0 ||
						(kind === 'debt_payment' && liabilities.length === 0)}
				>
					{saving ? 'Recording…' : 'Record entry'}
				</Button>
			</div>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
