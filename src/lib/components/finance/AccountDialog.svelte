<script lang="ts">
	import { tick } from 'svelte';
	import { X } from 'lucide-svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import MoneyInput from './MoneyInput.svelte';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import { accountTypeLabel } from '#lib/finance/labels.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';
	import type {
		FinanceAccount,
		FinanceAccountCreate,
		FinanceAccountPatch,
		FinanceAccountType,
		FinanceWorkspace
	} from '#lib/api/types.ts';

	/**
	 * One account door with two modes:
	 *  - create (account == null): name, type, opening/owed balance, and the
	 *    optional card/loan metadata;
	 *  - edit (account present): rename, opening balance (until the account
	 *    has ledger history), and the optional metadata; type is immutable.
	 *
	 * Money fields are MoneyInput — no spinners. The type control is the
	 * themed Select and always speaks accountTypeLabel() copy.
	 */
	interface Props {
		open?: boolean; // $bindable
		workspace: FinanceWorkspace;
		account?: FinanceAccount | null;
		onSaved: (account: FinanceAccount | null) => void;
		onClose: () => void;
	}

	let { open = $bindable(false), workspace, account = null, onSaved, onClose }: Props = $props();

	let typeDraft = $state<FinanceAccountType>('bank');

	const canManage = $derived(workspace.permissions.workspaceManage);
	const editing = $derived(account !== null);
	const type = $derived(account?.type ?? typeDraft);
	const liability = $derived(type === 'credit_card' || type === 'loan');
	const currency = $derived(account?.currency ?? workspace.defaultCurrency);

	const labelClass = 'text-[11px] font-medium tracking-wide text-muted-foreground uppercase';
	const hintClass = 'font-mono text-[10px] text-muted-foreground/80';
	const errorClass =
		'rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs leading-relaxed break-words text-danger';

	const typeItems = (
		['cash', 'bank', 'ewallet', 'credit_card', 'loan'] as FinanceAccountType[]
	).map((value) => ({ value, label: accountTypeLabel(value) }));

	const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

	let nameDraft = $state('');
	let openingDraft = $state(0);
	let creditLimitDraft = $state(0);
	let statementDayDraft = $state('');
	let dueDayDraft = $state('');
	let interestDraft = $state('');
	let version = $state(1);
	let saving = $state(false);
	let formError = $state<string | null>(null);
	let archiveOpen = $state(false);
	let archiving = $state(false);
	let nameInput = $state<HTMLInputElement | null>(null);
	let seedKey = '';
	let closeGuard = false;

	$effect(() => {
		if (!open) {
			seedKey = '';
			return;
		}
		const key = `${workspace.id}:${account?.id ?? 'create'}`;
		if (key === seedKey) return;
		seedKey = key;
		typeDraft = account?.type ?? 'bank';
		nameDraft = account?.name ?? '';
		// Liabilities are entered as a positive "owed" figure; assets keep the
		// stored sign (only CREATE normalizes a fresh asset to positive).
		openingDraft =
			account == null
				? 0
				: account.type === 'credit_card' || account.type === 'loan'
					? Math.abs(account.openingBalanceMinor)
					: account.openingBalanceMinor;
		creditLimitDraft = Math.abs(account?.creditLimitMinor ?? 0);
		statementDayDraft = account?.statementDay == null ? '' : String(account.statementDay);
		dueDayDraft = account?.dueDay == null ? '' : String(account.dueDay);
		interestDraft = account?.interestRateBps == null ? '' : String(account.interestRateBps);
		version = account?.version ?? 1;
		formError = null;
		archiveOpen = false;
		void tick().then(() => {
			if (open) nameInput?.focus();
		});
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

	function readDay(raw: string): { value: number | null; error: string | null } {
		const text = raw.trim();
		if (text === '') return { value: null, error: null };
		if (!/^\d{1,2}$/.test(text)) return { value: null, error: 'Use a day from 1 to 28.' };
		const value = Number(text);
		if (value < 1 || value > 28) return { value: null, error: 'Use a day from 1 to 28.' };
		return { value, error: null };
	}

	function readInterest(): { value: number | null; error: string | null } {
		const text = interestDraft.trim();
		if (text === '') return { value: null, error: null };
		if (!/^\d+$/.test(text)) {
			return { value: null, error: 'Interest is a whole number of basis points (2400 = 24%).' };
		}
		const value = Number(text);
		if (!Number.isSafeInteger(value)) {
			return { value: null, error: 'That interest rate is too large.' };
		}
		return { value, error: null };
	}

	function openingForSave(): number {
		const magnitude = Math.abs(Math.trunc(openingDraft));
		if (magnitude === 0) return 0; // avoid -0 on a liability
		if (!editing) return liability ? -magnitude : magnitude;
		// Editing keeps an asset's stored sign; liabilities stay normalized.
		return liability ? -magnitude : Math.trunc(openingDraft);
	}

	async function submit() {
		if (!canManage || saving) return;
		const name = nameDraft.trim();
		if (!name) {
			formError = 'Give the account a name.';
			return;
		}
		const statement = readDay(statementDayDraft);
		const due = readDay(dueDayDraft);
		const interest = readInterest();
		if (type === 'credit_card' && statement.error) {
			formError = `Statement day: ${statement.error}`;
			return;
		}
		if (type === 'credit_card' && due.error) {
			formError = `Due day: ${due.error}`;
			return;
		}
		if (liability && interest.error) {
			formError = interest.error;
			return;
		}
		if (editing) await saveEdit(name, statement.value, due.value, interest.value);
		else await create(name, statement.value, due.value, interest.value);
	}

	async function create(
		name: string,
		statementDay: number | null,
		dueDay: number | null,
		interest: number | null
	) {
		const input: FinanceAccountCreate = {
			name,
			type,
			currency,
			openingBalanceMinor: openingForSave()
		};
		if (type === 'credit_card') {
			if (creditLimitDraft > 0) input.creditLimitMinor = Math.trunc(creditLimitDraft);
			if (statementDay !== null) input.statementDay = statementDay;
			if (dueDay !== null) input.dueDay = dueDay;
		}
		if (liability && interest !== null) input.interestRateBps = interest;

		saving = true;
		formError = null;
		try {
			const created = await client.financeAccountCreate(workspace.id, input);
			onSaved(created);
			close();
		} catch (e) {
			formError = errorText(e);
		} finally {
			saving = false;
		}
	}

	async function saveEdit(
		name: string,
		statementDay: number | null,
		dueDay: number | null,
		interest: number | null
	) {
		if (!account) return;
		const patch: FinanceAccountPatch = {
			name,
			openingBalanceMinor: openingForSave()
		};
		if (type === 'credit_card') {
			// 0 is omitted: the wire treats an absent key as "leave unchanged",
			// so the dialog never claims that a zero draft clears the limit.
			if (creditLimitDraft > 0) patch.creditLimitMinor = Math.trunc(creditLimitDraft);
			if (statementDay !== null) patch.statementDay = statementDay;
			if (dueDay !== null) patch.dueDay = dueDay;
		}
		if (liability && interest !== null) patch.interestRateBps = interest;

		saving = true;
		formError = null;
		try {
			const updated = await client.financeAccountUpdate(account.id, patch, version);
			version = updated.version;
			onSaved(updated);
			close();
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				if (typeof e.details?.currentVersion === 'number') {
					const refreshed = await refreshAccount(account.id);
					formError = refreshed
						? 'This account changed elsewhere — the latest values are loaded. Review them and save again.'
						: 'This account changed elsewhere — close and reopen to reload it.';
				} else {
					// The opening-balance lock (and other non-version conflicts)
					// are not fixable by a refresh: show lumen's copy verbatim.
					formError = errorText(e);
				}
			} else {
				formError = errorText(e);
			}
		} finally {
			saving = false;
		}
	}

	async function refreshAccount(id: string): Promise<boolean> {
		try {
			const fresh = await client.financeAccountGet(id);
			version = fresh.version;
			nameDraft = fresh.name;
			openingDraft =
				fresh.type === 'credit_card' || fresh.type === 'loan'
					? Math.abs(fresh.openingBalanceMinor)
					: fresh.openingBalanceMinor;
			creditLimitDraft = Math.abs(fresh.creditLimitMinor ?? 0);
			statementDayDraft = fresh.statementDay == null ? '' : String(fresh.statementDay);
			dueDayDraft = fresh.dueDay == null ? '' : String(fresh.dueDay);
			interestDraft = fresh.interestRateBps == null ? '' : String(fresh.interestRateBps);
			bumpFinanceRevision();
			return true;
		} catch {
			return false;
		}
	}

	async function archive() {
		if (!account || archiving) return;
		archiving = true;
		formError = null;
		try {
			await client.financeAccountUpdate(account.id, { archived: true }, version);
			archiveOpen = false;
			onSaved(null);
			close();
		} catch (e) {
			archiveOpen = false;
			if (
				e instanceof ApiError &&
				e.status === 409 &&
				typeof e.details?.currentVersion === 'number'
			) {
				const refreshed = await refreshAccount(account.id);
				formError = refreshed
					? 'This account changed elsewhere — the latest version is loaded. Try archiving again.'
					: 'This account changed elsewhere — close and reopen to reload it.';
			} else {
				formError = errorText(e);
			}
		} finally {
			archiving = false;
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
		class="max-h-[85vh] gap-0 overflow-y-auto rounded-lg p-0 sm:max-w-lg"
	>
		<div
			class="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-popover/95 px-5 py-4 backdrop-blur"
		>
			<Dialog.Header class="gap-1.5">
				<Dialog.Title class="text-xl font-semibold tracking-tight">
					{editing ? 'Account settings' : 'New account'}
				</Dialog.Title>
				<Dialog.Description class="text-xs leading-relaxed text-muted-foreground">
					{editing
						? 'Rename the account or tune its balance and card details. The type is fixed.'
						: 'Name the account and set what it holds today. Card and loan details are optional.'}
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
			{#if !canManage}
				<p
					class="rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed text-muted-foreground"
				>
					Your role can view accounts but not change them. Ask a workspace admin for
					<code class="font-mono">finance:workspace.manage</code>.
				</p>
			{/if}

			<form
				id="account-fields"
				class="flex flex-col gap-4"
				onsubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				<label class="flex flex-col gap-1.5">
					<span class={labelClass}>Account name</span>
					<Input
						bind:ref={nameInput}
						bind:value={nameDraft}
						maxlength={60}
						autocomplete="off"
						placeholder="Main bank, Daily wallet, …"
						class="h-9"
						disabled={!canManage}
					/>
				</label>

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="flex flex-col gap-1.5">
						<span class={labelClass}>Type</span>
						{#if editing}
							<p class="flex h-9 items-center text-sm">{accountTypeLabel(type)}</p>
							<span class={hintClass}>The type cannot change after creation.</span>
						{:else}
							<Select.Root
								type="single"
								items={typeItems}
								value={typeDraft}
								disabled={!canManage}
								onValueChange={(next) => (typeDraft = next as FinanceAccountType)}
							>
								<Select.Trigger
									aria-label="Account type"
									class="h-9 w-full justify-between rounded-lg py-0"
								>
									<Select.Value />
								</Select.Trigger>
								<Select.Content>
									{#each typeItems as option (option.value)}
										<Select.Item value={option.value} label={option.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						{/if}
					</div>

					<div class="flex flex-col gap-1.5">
						<span class={labelClass}>{liability ? 'Owed today' : 'Opening balance'}</span>
						<MoneyInput
							bind:value={openingDraft}
							{currency}
							ariaLabel={liability ? 'Owed today' : 'Opening balance'}
							disabled={!canManage}
						/>
						<span class={hintClass}>
							{liability
								? `recorded as a negative balance in ${currency}`
								: `in ${currency} · the starting balance`}{editing
								? ' · the server locks it once the account has activity'
								: ''}
						</span>
					</div>
				</div>

				{#if type === 'credit_card'}
					<div class="grid gap-3 sm:grid-cols-3">
						<div class="flex flex-col gap-1.5">
							<span class={labelClass}>Credit limit</span>
							<MoneyInput
								bind:value={creditLimitDraft}
								{currency}
								ariaLabel="Credit limit"
								disabled={!canManage}
							/>
							<span class={hintClass}>
								{editing && account?.creditLimitMinor != null
									? '0 leaves the current limit unchanged'
									: 'optional · 0 = no limit'}
							</span>
						</div>
						<label class="flex flex-col gap-1.5">
							<span class={labelClass}>Statement day</span>
							<Input
								type="text"
								inputmode="numeric"
								bind:value={statementDayDraft}
								placeholder="—"
								maxlength={2}
								aria-label="Statement day"
								class="h-9 font-mono"
								disabled={!canManage}
							/>
							<span class={hintClass}
								>{editing ? '1–28 · blank leaves it unchanged' : '1–28 · optional'}</span
							>
						</label>
						<label class="flex flex-col gap-1.5">
							<span class={labelClass}>Due day</span>
							<Input
								type="text"
								inputmode="numeric"
								bind:value={dueDayDraft}
								placeholder="—"
								maxlength={2}
								aria-label="Due day"
								class="h-9 font-mono"
								disabled={!canManage}
							/>
							<span class={hintClass}
								>{editing ? '1–28 · blank leaves it unchanged' : '1–28 · optional'}</span
							>
						</label>
					</div>
				{/if}

				{#if liability}
					<label class="flex flex-col gap-1.5 sm:max-w-56">
						<span class={labelClass}>Interest rate</span>
						<Input
							type="text"
							inputmode="numeric"
							bind:value={interestDraft}
							placeholder="Optional"
							aria-label="Interest rate in basis points"
							class="h-9 font-mono"
							disabled={!canManage}
						/>
						<span class={hintClass}>
							{interestDraft.trim() !== '' && /^\d+$/.test(interestDraft.trim())
								? `${percent.format(Number(interestDraft) / 100)}% a year`
								: 'basis points · 2400 = 24% a year'}{editing ? ' · blank leaves it unchanged' : ''}
						</span>
					</label>
				{/if}

				{#if formError}
					<p class={errorClass} role="alert">{formError}</p>
				{/if}
			</form>
		</div>

		<Dialog.Footer
			class="sticky bottom-0 z-10 mx-0 mt-0 mb-0 flex-col-reverse items-stretch gap-2 rounded-none border-border bg-popover/95 px-5 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between"
		>
			<p class="text-[10px] leading-relaxed text-muted-foreground">
				{editing
					? 'Archiving keeps the ledger history; the account leaves the lists and new entries.'
					: 'Start the account at zero, or record what it already holds.'}
			</p>
			<div class="flex items-center justify-end gap-2">
				{#if editing && canManage}
					<Button
						type="button"
						variant="ghost"
						class="mr-auto h-9 rounded-lg px-4 text-danger"
						onclick={() => (archiveOpen = true)}>Archive account</Button
					>
				{/if}
				<Button type="button" variant="quiet" class="h-9 rounded-lg px-4" onclick={close}>
					{editing ? 'Close' : 'Cancel'}
				</Button>
				<Button
					type="submit"
					form="account-fields"
					variant="primary"
					class="h-9 rounded-lg px-4"
					disabled={!canManage || saving || !nameDraft.trim()}
				>
					{saving
						? editing
							? 'Saving…'
							: 'Creating…'
						: editing
							? 'Save account'
							: 'Create account'}
				</Button>
			</div>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#if archiveOpen && account}
	<Confirm
		heading={`Archive ${account.name}?`}
		description="The account leaves the lists and new entries stop. Its ledger history stays."
		confirmLabel="Archive account"
		onConfirm={() => void archive()}
		onClose={() => (archiveOpen = false)}
	/>
{/if}
