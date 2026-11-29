<script lang="ts">
	import { parseDate, type DateValue } from '@internationalized/date';
	import { CalendarDays, LoaderCircle, Plus, Receipt, Trash2 } from 'lucide-svelte';
	import { untrack } from 'svelte';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceAccount,
		FinanceBudget,
		FinanceBudgetSubItem,
		FinanceCategory,
		FinanceExpense,
		FinanceExpenseItem,
		FinanceExpenseItemInput,
		FinancePeriod,
		FinancePlan,
		FinanceWorkspace
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Calendar from '#lib/components/ui/calendar/calendar.svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import MoneyInput from './MoneyInput.svelte';

	/**
	 * The one place an expense/basket is written. The expenses view is a
	 * list; add and edit both open this dialog. The plan is immutable after
	 * creation (lumen's rule), and the period follows the date — changing the
	 * date can move the basket into another period, so the budget (and its
	 * sub-item allocations) is re-read for the new period.
	 */
	interface Props {
		open?: boolean;
		workspace: FinanceWorkspace;
		expense?: FinanceExpense | null;
		plans?: FinancePlan[];
		accounts?: FinanceAccount[];
		onSaved: (expense: FinanceExpense) => void;
		onClose: () => void;
	}

	let {
		open = $bindable(true),
		workspace,
		expense = null,
		plans: planSeed,
		accounts: accountSeed,
		onSaved,
		onClose
	}: Props = $props();

	interface DraftItem {
		key: number;
		categoryId: string;
		/** The category-item id, never the period allocation row id. */
		subItemId: string;
		subItemName: string;
		name: string;
		quantity: number;
		unitPriceMinor: number;
		barcode: string;
	}

	interface Option {
		value: string;
		label: string;
	}

	const canWrite = $derived(workspace.permissions.expenseWrite);
	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);

	let plans = $state<FinancePlan[]>([]);
	let accounts = $state<FinanceAccount[]>([]);
	let categories = $state<FinanceCategory[]>([]);
	let periods = $state<FinancePeriod[]>([]);
	let budget = $state<FinanceBudget | null>(null);

	let planId = $state('');
	let accountId = $state('');
	let description = $state('');
	let occurredOn = $state('');
	let items = $state<DraftItem[]>([]);
	let clientId = $state('');
	/** The full GET detail: list rows carry no items, so edit mode re-reads
	 *  the basket (and its current version) before rendering. */
	let loadedExpense = $state<FinanceExpense | null>(null);
	let editingVersion = $state(0);
	let editingItemsSignature = $state('');
	let editingAccountId = $state('');
	let editingDescription = $state('');
	let editingOccurredOn = $state('');

	let loading = $state(true);
	let structureLoading = $state(false);
	let budgetLoading = $state(false);
	let loadError = $state<string | null>(null);
	let budgetError = $state<string | null>(null);
	/** A create date inside the plan but beyond generated periods: lumen
	 *  generates the period on save, so the dialog may proceed without a
	 *  readable budget (there are no allocations to choose yet). */
	let periodMissing = $state(false);
	let conflict = $state(false);
	let busy = $state(false);
	let saveError = $state<string | null>(null);

	let isMobile = $state(false);
	let calendarOpen = $state(false);
	let calendarValue = $state<DateValue | undefined>(undefined);

	let itemSeq = 0;
	let sessionGen = 0;
	let structureGen = 0;
	let budgetGen = 0;
	let dateGen = 0;
	let openedFor = '';

	const todayISO = () => {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: workspace.timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	};

	const planFor = $derived(plans.find((plan) => plan.id === planId) ?? null);
	const currency = $derived(planFor?.currency ?? expense?.currency ?? workspace.defaultCurrency);

	const planOptions = $derived.by(() => {
		const options: Option[] = plans.map((plan) => ({
			value: plan.id,
			label: plan.status === 'archived' ? `${plan.name} · archived` : plan.name
		}));
		if (expense && !plans.some((plan) => plan.id === expense.planId)) {
			options.unshift({ value: expense.planId, label: expense.planName });
		}
		return options;
	});

	const accountOptions = $derived.by(() => {
		const options: Option[] = accounts.map((account) => ({
			value: account.id,
			label: account.archivedAt ? `${account.name} · archived` : account.name
		}));
		if (expense && !accounts.some((account) => account.id === expense.accountId)) {
			options.unshift({ value: expense.accountId, label: expense.accountName });
		}
		return options;
	});

	const categoryOptions = $derived.by(() => {
		const options: Option[] = categories.map((category) => ({
			value: category.id,
			label: category.name
		}));
		for (const item of items) {
			if (item.categoryId && !options.some((option) => option.value === item.categoryId)) {
				options.push({
					value: item.categoryId,
					label: `${categoryLabel(item.categoryId)} · archived`
				});
			}
		}
		return options;
	});

	/**
	 * Period allocations grouped by category. A category "has allocations"
	 * when this period has at least one budget sub-item under it; selecting
	 * one is optional (an unallocated/free-text item is always legal), but a
	 * chosen one must still be current in the period (lumen enforces that
	 * transactionally).
	 */
	const allocationsByCategory = $derived.by(() => {
		const groups: { categoryId: string; subItems: FinanceBudgetSubItem[] }[] = [];
		for (const line of budget?.lines ?? []) {
			const categoryId = line.categoryId ?? line.category?.id ?? '';
			if (!categoryId || line.subItems.length === 0) continue;
			let group = groups.find((row) => row.categoryId === categoryId);
			if (!group) {
				group = { categoryId, subItems: [] };
				groups.push(group);
			}
			for (const subItem of line.subItems) {
				if (!group.subItems.some((row) => row.categoryItemId === subItem.categoryItemId)) {
					group.subItems.push(subItem);
				}
			}
		}
		for (const group of groups) {
			group.subItems.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
		}
		return groups;
	});

	const itemErrors = $derived.by(() =>
		items.map((item) => {
			if (!item.categoryId) return 'Choose a category.';
			if (!categories.some((category) => category.id === item.categoryId)) {
				return 'This category is archived — choose another.';
			}
			const allocations = allocationsFor(item.categoryId);
			if (
				item.subItemId &&
				allocations.length > 0 &&
				!allocations.some((row) => row.categoryItemId === item.subItemId)
			) {
				return 'This sub-item is no longer allocated in this period — choose a current one.';
			}
			if (!item.name.trim()) return 'Name is required.';
			if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
				return 'Quantity must be greater than zero.';
			}
			if (!Number.isFinite(item.unitPriceMinor) || item.unitPriceMinor < 0) {
				return 'Unit price cannot be negative.';
			}
			return null;
		})
	);

	const itemsDirty = $derived(signatureOf(items) !== editingItemsSignature);
	const itemsReady = $derived(
		budget !== null || (!expense && !budgetLoading && (periodMissing || budgetError === null))
	);
	const totalMinor = $derived(items.reduce((sum, item) => sum + lineAmount(item), 0));

	const canSave = $derived(
		canWrite &&
			!loading &&
			!structureLoading &&
			!budgetLoading &&
			!busy &&
			loadError === null &&
			// A create may target a date whose period is generated server-side;
			// only a failed budget read or an out-of-plan date blocks it.
			itemsReady &&
			(!expense || editingVersion > 0) &&
			planId !== '' &&
			accountId !== '' &&
			description.trim() !== '' &&
			occurredOn !== '' &&
			!conflict &&
			items.length > 0 &&
			((!!expense && !itemsDirty) || itemErrors.every((error) => error === null))
	);

	function lineAmount(item: DraftItem): number {
		const quantity = Number(item.quantity);
		const price = Number(item.unitPriceMinor);
		if (!Number.isFinite(quantity) || !Number.isFinite(price)) return 0;
		// lumen stores quantity at 3 decimals before computing the line total.
		return Math.round((Math.round(quantity * 1000) / 1000) * price);
	}

	function signatureOf(rows: DraftItem[]): string {
		return rows
			.map((item) =>
				[
					item.categoryId,
					item.subItemId || '',
					item.name,
					item.quantity,
					item.unitPriceMinor,
					item.barcode || ''
				].join('|')
			)
			.join('\n');
	}

	function itemHasContent(item: DraftItem): boolean {
		return (
			item.categoryId !== '' ||
			item.subItemId !== '' ||
			item.name.trim() !== '' ||
			Number(item.unitPriceMinor) > 0
		);
	}

	function categoryLabel(id: string): string {
		return (
			categories.find((category) => category.id === id)?.name ??
			loadedExpense?.items.find((item) => item.categoryId === id)?.categoryName ??
			'Unknown category'
		);
	}

	function allocationsFor(categoryId: string): FinanceBudgetSubItem[] {
		if (!categoryId) return [];
		return allocationsByCategory.find((group) => group.categoryId === categoryId)?.subItems ?? [];
	}

	function subItemOptions(item: DraftItem, allocations: FinanceBudgetSubItem[]): Option[] {
		const options: Option[] = allocations.map((allocation) => ({
			value: allocation.categoryItemId,
			label: `${allocation.name} · ${format(allocation.amountMinor)}`
		}));
		if (item.subItemId && !options.some((option) => option.value === item.subItemId)) {
			options.unshift({
				value: item.subItemId,
				label: `${item.subItemName || 'Previous sub-item'} · no longer allocated`
			});
		}
		// Free text is always reachable: the empty value clears the link.
		options.push({ value: '', label: 'No sub-item (free text)' });
		return options;
	}

	function blankItem(): DraftItem {
		return {
			key: ++itemSeq,
			categoryId: '',
			subItemId: '',
			subItemName: '',
			name: '',
			quantity: 1,
			unitPriceMinor: 0,
			barcode: ''
		};
	}

	function draftFromExpenseItem(item: FinanceExpenseItem): DraftItem {
		return {
			key: ++itemSeq,
			categoryId: item.categoryId,
			subItemId: item.subItemId ?? '',
			subItemName: item.subItemName ?? '',
			name: item.name,
			quantity: item.quantity,
			unitPriceMinor: item.unitPriceMinor,
			barcode: item.barcode ?? ''
		};
	}

	function addItem() {
		items = [...items, blankItem()];
	}

	function removeItem(key: number) {
		items = items.filter((item) => item.key !== key);
	}

	function chooseCategory(item: DraftItem, categoryId: string) {
		if (!categoryId || categoryId === item.categoryId) return;
		item.categoryId = categoryId;
		item.subItemId = '';
		item.subItemName = '';
		item.name = '';
	}

	function chooseSubItem(item: DraftItem, subItemId: string) {
		// An empty choice is the reachable free-text mode: drop the link but
		// keep the current name (it may have been auto-filled from the
		// sub-item) so the line stays a sensible free-text entry.
		const next = subItemId ?? '';
		item.subItemId = next;
		item.subItemName = '';
		if (!next) return;
		const allocation = allocationsFor(item.categoryId).find((row) => row.categoryItemId === next);
		if (allocation) {
			item.subItemName = allocation.name;
			item.name = allocation.name;
		}
	}

	function periodForDate(date: string, rows: FinancePeriod[]): FinancePeriod | null {
		return rows.find((period) => period.startsOn <= date && period.endsOn >= date) ?? null;
	}

	function dateWithinPlan(plan: FinancePlan, date: string): boolean {
		return date >= plan.startsOn && (plan.endsOn === null || date <= plan.endsOn);
	}

	function clampDateToPlan(plan: FinancePlan, date: string): string {
		const candidate = date || todayISO();
		if (candidate < plan.startsOn) return plan.startsOn;
		if (plan.endsOn && candidate > plan.endsOn) return plan.endsOn;
		return candidate;
	}

	function staleSession(gen: number): boolean {
		return gen !== sessionGen;
	}

	// ---- loading -----------------------------------------------------------

	async function loadBudgetFor(periodId: string, session: number) {
		const gen = ++budgetGen;
		budgetLoading = true;
		budgetError = null;
		periodMissing = false;
		try {
			const next = await client.financeBudget(periodId);
			if (gen !== budgetGen || session !== sessionGen) return;
			budget = next;
		} catch (e) {
			if (gen !== budgetGen || session !== sessionGen) return;
			budget = null;
			budgetError = errorText(e);
		} finally {
			if (gen === budgetGen) budgetLoading = false;
		}
	}

	async function init() {
		const gen = ++sessionGen;
		++structureGen;
		++budgetGen;
		++dateGen;

		const editing = untrack(() => expense);
		const seededPlans = untrack(() => planSeed);
		const seededAccounts = untrack(() => accountSeed);
		const workspaceId = workspace.id;

		loading = true;
		structureLoading = false;
		budgetLoading = false;
		loadError = null;
		budgetError = null;
		periodMissing = false;
		conflict = false;
		saveError = null;
		busy = false;
		calendarOpen = false;
		plans = [];
		accounts = [];
		categories = [];
		periods = [];
		budget = null;
		planId = '';
		accountId = '';
		description = '';
		occurredOn = editing?.occurredOn ?? '';
		items = [];
		clientId = editing ? '' : crypto.randomUUID();
		loadedExpense = null;
		editingVersion = 0;

		try {
			const [planResult, accountResult, detailResult] = await Promise.allSettled([
				seededPlans ?? client.financePlans(workspaceId),
				seededAccounts ?? client.financeAccounts(workspaceId),
				editing ? client.financeExpenseGet(editing.id) : Promise.resolve(null)
			]);
			if (staleSession(gen)) return;

			const issues: string[] = [];
			if (planResult.status === 'fulfilled') plans = planResult.value;
			else issues.push(`plans — ${errorText(planResult.reason)}`);
			if (accountResult.status === 'fulfilled') accounts = accountResult.value;
			else issues.push(`accounts — ${errorText(accountResult.reason)}`);

			let detail: FinanceExpense | null = null;
			if (detailResult.status === 'fulfilled') {
				detail = detailResult.value;
				loadedExpense = detail;
				editingVersion = detail?.version ?? 0;
				editingAccountId = detail?.accountId ?? editing?.accountId ?? '';
				editingDescription = detail?.description ?? editing?.description ?? '';
				editingOccurredOn = detail?.occurredOn ?? editing?.occurredOn ?? '';
				editingItemsSignature = signatureOf(
					(detail?.items ?? editing?.items ?? []).map((item) => ({
						key: 0,
						categoryId: item.categoryId,
						subItemId: item.subItemId ?? '',
						subItemName: item.subItemName ?? '',
						name: item.name,
						quantity: item.quantity,
						unitPriceMinor: item.unitPriceMinor,
						barcode: item.barcode ?? ''
					}))
				);
			} else {
				issues.push(`expense — ${errorText(detailResult.reason)}`);
			}
			if (issues.length > 0) loadError = issues.join(' · ');

			const source = detail ?? editing;
			if (source) {
				planId = source.planId;
				accountId = source.accountId;
				description = source.description;
				occurredOn = source.occurredOn;
			} else {
				const firstPlan = plans.find((plan) => plan.status === 'active') ?? plans[0] ?? null;
				planId = firstPlan?.id ?? '';
				accountId = (accounts.find((account) => !account.archivedAt) ?? accounts[0])?.id ?? '';
				if (firstPlan) occurredOn = clampDateToPlan(firstPlan, todayISO());
			}

			if (!planId) return;

			const [categoryRows, periodRows] = await Promise.all([
				client.financeCategories(planId),
				client.financePeriods(planId)
			]);
			if (staleSession(gen)) return;
			categories = categoryRows;
			periods = periodRows;

			let period: FinancePeriod | null = null;
			if (editing) {
				period =
					periodRows.find((row) => row.id === source?.periodId) ??
					periodForDate(occurredOn, periodRows);
			} else {
				period = periodForDate(occurredOn, periodRows);
				const plan = plans.find((row) => row.id === planId) ?? null;
				if (
					!period &&
					plan &&
					dateWithinPlan(plan, occurredOn) &&
					workspace.permissions.planWrite
				) {
					// The plan's period generation may not have reached the date
					// yet; creating an expense would generate it server-side, so
					// ask for it now to read the right sub-item allocations.
					// Reading allocations must not demand plan-write: an
					// expense-only role keeps the read-only fallback below.
					try {
						await client.financeEnsurePeriods(plan.id, occurredOn);
						if (staleSession(gen)) return;
						periods = await client.financePeriods(plan.id);
						if (staleSession(gen)) return;
						period = periodForDate(occurredOn, periods);
					} catch (e) {
						if (staleSession(gen)) return;
						budgetError = errorText(e);
					}
				}
			}

			if (period) {
				try {
					budget = await client.financeBudget(period.id);
					if (staleSession(gen)) return;
				} catch (e) {
					if (staleSession(gen)) return;
					budget = null;
					budgetError = errorText(e);
				}
			} else if (
				budgetError === null &&
				!editing &&
				planFor &&
				dateWithinPlan(planFor, occurredOn)
			) {
				periodMissing = true;
			} else if (budgetError === null) {
				budgetError =
					planFor && dateWithinPlan(planFor, occurredOn)
						? 'No budget period is generated for this date.'
						: 'This date is outside the plan.';
			}

			items = editing ? (detail?.items ?? editing.items).map(draftFromExpenseItem) : [blankItem()];
			if (items.length === 0) items = [blankItem()];
		} catch (e) {
			if (staleSession(gen)) return;
			loadError = errorText(e);
		} finally {
			if (!staleSession(gen)) loading = false;
		}
	}

	async function reloadStructure() {
		const gen = ++structureGen;
		const session = sessionGen;
		const planIdSnapshot = planId;
		++budgetGen;
		++dateGen;
		structureLoading = true;
		budgetLoading = false;
		budgetError = null;
		periodMissing = false;
		loadError = null;
		budget = null;
		categories = [];
		periods = [];

		try {
			const [categoryRows, periodRows] = await Promise.all([
				client.financeCategories(planIdSnapshot),
				client.financePeriods(planIdSnapshot)
			]);
			if (gen !== structureGen || session !== sessionGen) return;
			categories = categoryRows;
			periods = periodRows;

			let period = periodForDate(occurredOn, periodRows);
			const plan = plans.find((row) => row.id === planIdSnapshot) ?? null;
			if (!period && plan && dateWithinPlan(plan, occurredOn) && workspace.permissions.planWrite) {
				try {
					await client.financeEnsurePeriods(plan.id, occurredOn);
					if (gen !== structureGen || session !== sessionGen) return;
					periods = await client.financePeriods(plan.id);
					if (gen !== structureGen || session !== sessionGen) return;
					period = periodForDate(occurredOn, periods);
				} catch (e) {
					if (gen !== structureGen || session !== sessionGen) return;
					budgetError = errorText(e);
				}
			}
			if (period) await loadBudgetFor(period.id, session);
			else if (budgetError === null && !expense && plan && dateWithinPlan(plan, occurredOn))
				periodMissing = true;
			else if (budgetError === null)
				budgetError =
					planFor && dateWithinPlan(planFor, occurredOn)
						? 'No budget period is generated for this date.'
						: 'This date is outside the plan.';
		} catch (e) {
			if (gen !== structureGen || session !== sessionGen) return;
			loadError = errorText(e);
		} finally {
			if (gen === structureGen) structureLoading = false;
		}
	}

	async function choosePlan(nextId: string) {
		if (!nextId || nextId === planId || expense) return;
		planId = nextId;
		items = [blankItem()];
		const plan = plans.find((row) => row.id === nextId) ?? null;
		if (plan) occurredOn = clampDateToPlan(plan, occurredOn);
		await reloadStructure();
	}

	async function syncPeriodForDate() {
		const session = sessionGen;
		const gen = ++dateGen;
		const planIdSnapshot = planId;
		const date = occurredOn;
		if (!planIdSnapshot || !date) return;

		// A pending budget read belongs to the old date; invalidate it now so
		// it cannot paint stale allocations while a new period is resolved.
		++budgetGen;
		budgetLoading = true;
		budgetError = null;
		periodMissing = false;

		const plan = plans.find((row) => row.id === planIdSnapshot) ?? null;
		let period = periodForDate(date, periods);

		if (!period && plan && dateWithinPlan(plan, date) && workspace.permissions.planWrite) {
			try {
				await client.financeEnsurePeriods(plan.id, date);
				if (gen !== dateGen || session !== sessionGen) return;
				periods = await client.financePeriods(plan.id);
				if (gen !== dateGen || session !== sessionGen) return;
				period = periodForDate(date, periods);
			} catch (e) {
				if (gen !== dateGen || session !== sessionGen) return;
				budget = null;
				budgetError = errorText(e);
				budgetLoading = false;
				return;
			}
		}

		if (gen !== dateGen || session !== sessionGen) return;
		if (!period) {
			budget = null;
			if (!expense && plan && dateWithinPlan(plan, date)) {
				periodMissing = true;
			} else {
				budgetError =
					plan && dateWithinPlan(plan, date)
						? 'No budget period is generated for this date.'
						: 'This date is outside the plan.';
			}
			budgetLoading = false;
			return;
		}
		if (budget?.period.id === period.id) {
			periodMissing = false;
			budgetLoading = false;
			return;
		}
		await loadBudgetFor(period.id, session);
	}

	function retryBudget() {
		if (budget) void loadBudgetFor(budget.period.id, sessionGen);
		else void syncPeriodForDate();
	}

	// ---- date picker -------------------------------------------------------

	$effect(() => {
		const iso = occurredOn;
		try {
			calendarValue = iso ? parseDate(iso) : undefined;
		} catch {
			calendarValue = undefined;
		}
	});

	function commitDate(value: DateValue | undefined) {
		if (!value) return;
		occurredOn = value.toString();
		calendarOpen = false;
		void syncPeriodForDate();
	}

	function pickToday() {
		occurredOn = todayISO();
		calendarOpen = false;
		void syncPeriodForDate();
	}

	// ---- open/reset --------------------------------------------------------

	$effect(() => {
		const workspaceId = workspace.id;
		const expenseId = expense?.id ?? 'new';
		if (!open) {
			openedFor = '';
			++sessionGen;
			++budgetGen;
			++dateGen;
			return;
		}
		const key = `${workspaceId}:${expenseId}`;
		if (key === openedFor) return;
		openedFor = key;
		void init();
	});

	$effect(() => {
		const query = window.matchMedia('(max-width: 1023px)');
		const sync = () => (isMobile = query.matches);
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});

	// ---- save --------------------------------------------------------------

	async function save() {
		if (!canSave) return;
		const session = sessionGen;
		const editing = expense;
		busy = true;
		saveError = null;
		try {
			const payload: FinanceExpenseItemInput[] = items.map((item) => ({
				categoryId: item.categoryId,
				// Only a currently-allocated id is sent; anything else is free
				// text (subItemId: null), which lumen accepts even when the
				// category has allocations.
				subItemId:
					allocationsFor(item.categoryId).length > 0 && item.subItemId ? item.subItemId : null,
				name: item.name.trim(),
				quantity: item.quantity,
				unitPriceMinor: Math.round(item.unitPriceMinor),
				...(item.barcode ? { barcode: item.barcode } : {})
			}));

			if (editing) {
				const signature = signatureOf(items);
				const patch: import('#lib/api/types.ts').FinanceExpensePatch = {};
				if (description.trim() !== editingDescription) patch.description = description.trim();
				if (accountId !== editingAccountId) patch.accountId = accountId;
				if (occurredOn !== editingOccurredOn) patch.occurredOn = occurredOn;
				if (signature !== editingItemsSignature) patch.items = payload;
				if (Object.keys(patch).length === 0) {
					if (session === sessionGen) open = false;
					return;
				}
				const updated = await client.financeExpenseUpdate(editing.id, patch, editingVersion);
				onSaved(updated);
			} else {
				const result = await client.financeExpenseCreate({
					planId,
					accountId,
					description: description.trim(),
					occurredOn,
					clientId,
					items: payload
				});
				onSaved(result.expense);
			}
			if (session === sessionGen) open = false;
		} catch (e) {
			if (session !== sessionGen) return;
			if (e instanceof ApiError && e.status === 409 && editing) {
				// Do NOT adopt the server version while keeping local drafts: that
				// turns a retry into a silent last-write-wins overwrite. Block the
				// form until the user reloads the saved version deliberately.
				conflict = true;
				saveError = 'This expense changed elsewhere — reload it before saving again.';
			} else {
				saveError = errorText(e);
			}
		} finally {
			if (session === sessionGen) busy = false;
		}
	}

	function handleOpenChange(next: boolean) {
		if (!next) onClose();
	}
</script>

{#snippet formBody()}
	<div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 sm:px-6">
		{#if !canWrite}
			<p class="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
				Your role can view expenses but not save them. Ask a workspace admin for expense write
				access.
			</p>
		{/if}

		{#if loadError}
			<p
				class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs break-words text-danger"
				role="alert"
			>
				{loadError}
				<button
					type="button"
					class="underline underline-offset-2 hover:text-foreground"
					onclick={() => void init()}
				>
					Retry
				</button>
			</p>
		{/if}

		<div class="flex flex-col gap-1">
			<span class="font-sans text-xs font-medium text-muted-foreground">Description</span>
			<Input
				bind:value={description}
				aria-label="Expense description"
				placeholder="Weekly groceries, dinner, …"
				maxlength={200}
				disabled={loading || busy || !canWrite}
				class="h-9 rounded-lg py-0"
			/>
		</div>

		<div class="grid gap-3 sm:grid-cols-3">
			<div class="flex flex-col gap-1">
				<span class="font-sans text-xs font-medium text-muted-foreground">Plan</span>
				<Select.Root
					type="single"
					items={planOptions}
					value={planId || undefined}
					disabled={loading || busy || !!expense || planOptions.length === 0}
					onValueChange={(next) => void choosePlan(next)}
				>
					<Select.Trigger
						aria-label="Plan"
						class="h-9 w-full justify-between rounded-lg py-0 text-sm"
					>
						<Select.Value placeholder="Choose plan" />
					</Select.Trigger>
					<Select.Content>
						{#each planOptions as option (option.value)}
							<Select.Item value={option.value} label={option.label} />
						{/each}
					</Select.Content>
				</Select.Root>
				{#if expense}
					<p class="font-sans text-[10px] text-muted-foreground">
						The plan is fixed after an expense is created.
					</p>
				{:else if !loading && planOptions.length === 0}
					<p class="font-sans text-[10px] text-danger">
						Create a plan before recording an expense.
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-1">
				<span class="font-sans text-xs font-medium text-muted-foreground">Account</span>
				<Select.Root
					type="single"
					items={accountOptions}
					value={accountId || undefined}
					disabled={loading || busy || !canWrite || accountOptions.length === 0}
					onValueChange={(next) => (accountId = next)}
				>
					<Select.Trigger
						aria-label="Account"
						class="h-9 w-full justify-between rounded-lg py-0 text-sm"
					>
						<Select.Value placeholder="Choose account" />
					</Select.Trigger>
					<Select.Content>
						{#each accountOptions as option (option.value)}
							<Select.Item value={option.value} label={option.label} />
						{/each}
					</Select.Content>
				</Select.Root>
				{#if !loading && accountOptions.length === 0}
					<p class="font-sans text-[10px] text-danger">
						Create an account before recording an expense.
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-1">
				<span class="font-sans text-xs font-medium text-muted-foreground">Date</span>
				<Popover.Root bind:open={calendarOpen}>
					<Popover.Trigger
						aria-label="Expense date"
						disabled={loading || busy || !canWrite}
						class="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-left text-sm transition-colors outline-none focus-visible:border-brand disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span class="font-mono text-sm {occurredOn ? '' : 'text-muted-foreground'}">
							{occurredOn || 'YYYY-MM-DD'}
						</span>
						<CalendarDays class="size-4 shrink-0 text-muted-foreground" />
					</Popover.Trigger>
					<Popover.Content align="start" class="w-auto rounded-lg border border-border p-2">
						<Calendar
							type="single"
							bind:value={calendarValue as never}
							onValueChange={commitDate}
							locale="en-GB"
							captionLayout="label"
							class="bg-transparent p-2"
						/>
						<div class="mt-1 border-t border-border pt-2">
							<Button
								type="button"
								variant="soft"
								class="h-9 w-full justify-center rounded-lg py-0 font-mono text-[11px]"
								onclick={pickToday}
							>
								Today
							</Button>
						</div>
					</Popover.Content>
				</Popover.Root>
			</div>
		</div>

		<div
			class="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[11px] text-muted-foreground"
		>
			{#if loading || structureLoading || budgetLoading}
				<LoaderCircle class="size-3 animate-spin" aria-hidden="true" />
				<span>Loading the period budget…</span>
			{:else if budgetError}
				<span class="text-danger">{budgetError}</span>
				<button
					type="button"
					class="underline underline-offset-2 hover:text-foreground"
					onclick={retryBudget}
				>
					Retry
				</button>
			{:else if periodMissing}
				<span>No period yet — the first save generates it.</span>
			{:else if budget}
				<span class="font-mono">{budget.period.startsOn} → {budget.period.endsOn}</span>
				<span>·</span>
				<span>the period follows the date</span>
			{:else}
				<span>No period selected.</span>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<div class="flex items-center justify-between gap-2">
				<span class="flex items-center gap-1.5 font-sans text-sm font-medium">
					<Receipt class="size-3.5 text-muted-foreground" aria-hidden="true" />
					Items
				</span>
				<span class="font-mono text-[10px] text-muted-foreground">
					{items.length} line{items.length === 1 ? '' : 's'}
				</span>
			</div>

			{#if items.length === 0}
				<p
					class="rounded-lg border border-dashed border-border px-3 py-4 text-center font-sans text-xs text-muted-foreground"
				>
					No items yet — add one to record the basket.
				</p>
			{/if}

			{#each items as item, index (item.key)}
				{@const allocations = allocationsFor(item.categoryId)}
				{@const errors = itemErrors[index]}
				<div class="rounded-lg border border-border bg-card p-3">
					<div class="grid gap-3 sm:grid-cols-12">
						<div class="flex flex-col gap-1 sm:col-span-4">
							<span class="font-sans text-xs font-medium text-muted-foreground">Category</span>
							<Select.Root
								type="single"
								items={categoryOptions}
								value={item.categoryId || undefined}
								disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
								onValueChange={(next) => chooseCategory(item, next)}
							>
								<Select.Trigger
									aria-label={`Category for item ${index + 1}`}
									class="h-9 w-full justify-between rounded-lg py-0 text-sm"
								>
									<Select.Value placeholder="Choose category" />
								</Select.Trigger>
								<Select.Content>
									{#each categoryOptions as option (option.value)}
										<Select.Item value={option.value} label={option.label} />
									{/each}
								</Select.Content>
							</Select.Root>
						</div>

						{#if allocations.length > 0}
							<div class="flex flex-col gap-1 sm:col-span-4">
								<span class="font-sans text-xs font-medium text-muted-foreground">Sub-item</span>
								<Select.Root
									type="single"
									items={subItemOptions(item, allocations)}
									value={item.subItemId || undefined}
									disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
									onValueChange={(next) => chooseSubItem(item, next)}
								>
									<Select.Trigger
										aria-label={`Sub-item for item ${index + 1}`}
										class="h-9 w-full justify-between rounded-lg py-0 text-sm"
									>
										<Select.Value
											placeholder={item.subItemId ? 'Choose sub-item' : 'No sub-item (free text)'}
										/>
									</Select.Trigger>
									<Select.Content>
										{#each subItemOptions(item, allocations) as option (option.value)}
											<Select.Item value={option.value} label={option.label} />
										{/each}
									</Select.Content>
								</Select.Root>
							</div>
							<div class="flex flex-col gap-1 sm:col-span-4">
								<span class="font-sans text-xs font-medium text-muted-foreground">Name</span>
								<Input
									bind:value={item.name}
									aria-label={`Name for item ${index + 1}`}
									placeholder="Line description"
									maxlength={200}
									disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
									class="h-9 rounded-lg py-0"
								/>
							</div>
						{:else}
							<div class="flex flex-col gap-1 sm:col-span-8">
								<span class="font-sans text-xs font-medium text-muted-foreground">Name</span>
								<Input
									bind:value={item.name}
									aria-label={`Name for item ${index + 1}`}
									placeholder={item.categoryId ? 'Free-text item name' : 'Choose a category first'}
									maxlength={200}
									disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
									class="h-9 rounded-lg py-0"
								/>
							</div>
						{/if}
					</div>

					<div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-12">
						<div class="col-span-1 flex flex-col gap-1 sm:col-span-2">
							<span class="font-sans text-xs font-medium text-muted-foreground">Qty</span>
							<Input
								type="number"
								min="0.001"
								step="0.001"
								bind:value={item.quantity}
								aria-label={`Quantity for item ${index + 1}`}
								disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
								class="h-9 rounded-lg py-0 text-right font-mono"
							/>
						</div>
						<div class="col-span-1 flex flex-col gap-1 sm:col-span-3">
							<span class="font-sans text-xs font-medium text-muted-foreground">Unit price</span>
							<MoneyInput
								bind:value={item.unitPriceMinor}
								{currency}
								ariaLabel={`Unit price for item ${index + 1}`}
								disabled={loading || structureLoading || budgetLoading || busy || !canWrite}
							/>
						</div>
						<div class="col-span-1 flex flex-col gap-1 sm:col-span-4">
							<span class="font-sans text-xs font-medium text-muted-foreground">Amount</span>
							<div
								class="flex h-9 items-center justify-end rounded-lg border border-border bg-muted/40 px-3 font-mono text-sm"
							>
								{format(lineAmount(item))}
							</div>
						</div>
						<div class="col-span-1 flex items-end justify-end sm:col-span-3">
							<Button
								type="button"
								variant="ghost"
								class="size-9 rounded-lg text-muted-foreground hover:text-danger"
								aria-label={`Remove item ${index + 1}`}
								disabled={busy || !canWrite}
								onclick={() => removeItem(item.key)}
							>
								<Trash2 size={15} />
							</Button>
						</div>
					</div>

					{#if itemsDirty && errors && itemHasContent(item)}
						<p class="mt-2 font-sans text-[11px] break-words text-danger" role="alert">
							{errors}
						</p>
					{/if}
				</div>
			{/each}

			<Button
				type="button"
				variant="outline"
				class="h-9 w-full gap-1.5 rounded-lg text-xs sm:w-auto"
				disabled={loading || structureLoading || budgetLoading || busy || !canWrite || !itemsReady}
				onclick={addItem}
			>
				<Plus size={14} />
				Add item
			</Button>

			<p class="font-sans text-[10px] leading-relaxed text-muted-foreground">
				Every line needs a category, name, quantity and unit price. A sub-item is optional: pick one
				when the spend is allocated, or leave it empty for free text.
			</p>
		</div>
	</div>

	<div class="shrink-0 border-t border-border bg-card px-4 py-3 sm:px-6">
		{#if saveError}
			<p
				class="mb-2 flex flex-wrap items-center gap-2 font-sans text-xs leading-relaxed break-words text-danger"
				role="alert"
			>
				<span>{saveError}</span>
				{#if conflict}
					<button
						type="button"
						class="underline underline-offset-2 hover:text-foreground"
						onclick={() => void init()}>Reload</button
					>
				{/if}
			</p>
		{/if}
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex items-baseline justify-between gap-2 sm:justify-start">
				<span class="font-sans text-xs text-muted-foreground">Total</span>
				<span class="font-mono text-base font-medium">{currency} {format(totalMinor)}</span>
			</div>
			<div class="flex items-center gap-2">
				<Button
					type="button"
					variant="quiet"
					class="h-9 flex-1 rounded-lg py-0 sm:flex-none"
					disabled={busy}
					onclick={() => (open = false)}
				>
					Cancel
				</Button>
				<Button
					type="submit"
					variant="primary"
					class="h-9 flex-1 rounded-lg py-0 sm:flex-none"
					disabled={!canSave}
				>
					{busy ? 'Saving…' : expense ? 'Save changes' : 'Save'}
				</Button>
			</div>
		</div>
	</div>
{/snippet}

{#if isMobile}
	<Sheet.Root bind:open onOpenChange={handleOpenChange}>
		<Sheet.Content
			side="bottom"
			class="max-h-[92dvh] gap-0 border-border p-0 pb-[env(safe-area-inset-bottom)]"
		>
			<form
				class="flex max-h-[calc(92dvh-1rem)] flex-col"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<Sheet.Header class="shrink-0 border-b border-border px-4 py-3 pr-12 text-left">
					<Sheet.Title class="font-sans text-lg font-semibold tracking-tight">
						{expense ? 'Edit expense' : 'New expense'}
					</Sheet.Title>
					<Sheet.Description class="font-sans text-xs text-muted-foreground">
						{expense
							? 'Update the basket; the plan stays fixed.'
							: 'Record a basket against a plan, account and period.'}
					</Sheet.Description>
				</Sheet.Header>
				{@render formBody()}
			</form>
		</Sheet.Content>
	</Sheet.Root>
{:else}
	<Dialog.Root bind:open onOpenChange={handleOpenChange}>
		<Dialog.Content
			class="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden rounded-lg p-0 sm:max-w-3xl"
		>
			<form
				class="flex max-h-[calc(100dvh-2rem)] flex-col"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<Dialog.Header class="shrink-0 border-b border-border px-6 py-4 pr-12">
					<Dialog.Title class="font-sans text-xl font-semibold tracking-tight">
						{expense ? 'Edit expense' : 'New expense'}
					</Dialog.Title>
					<Dialog.Description class="font-sans text-xs text-muted-foreground">
						{expense
							? 'Update the basket; the plan stays fixed.'
							: 'Record a basket against a plan, account and period.'}
					</Dialog.Description>
				</Dialog.Header>
				{@render formBody()}
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}
