<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ChartPie,
		ChevronDown,
		LayoutDashboard,
		Plus,
		Receipt,
		Settings,
		UserMinus,
		UserPlus,
		Users,
		Wallet
	} from 'lucide-svelte';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceBudget,
		FinanceCategory,
		FinanceCopyMode,
		FinanceInvite,
		FinanceMember,
		FinancePeriod,
		FinancePerson,
		FinancePlan,
		FinanceRecurrence,
		FinanceRole,
		FinanceSchedule
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import AccountsLedger from '#lib/components/finance/AccountsLedger.svelte';
	import ExpensesBasket from '#lib/components/finance/ExpensesBasket.svelte';
	import Contributions from '#lib/components/finance/Contributions.svelte';
	import Analysis from '#lib/components/finance/Analysis.svelte';
	import AppTabBar from '#lib/components/AppTabBar.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import {
		FINANCE_VIEWS,
		parseFinanceView,
		visibleFinanceViews,
		type FinanceView
	} from '#lib/finance/views.ts';
	import type { PageData } from './$types';

	// M1: workspace data plumbing. The global rail + finance sub-sidebar of
	// the design land with M7; this page proves creation, the switcher, the
	// roster and the invite flow against the real API.
	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	const principal = $derived(page.data.principal);
	const me = $derived(principal?.id ?? '');
	const held = (scope: string) => principal?.scopes?.includes(scope) ?? false;
	const canCreate = $derived(held('finance:workspace.manage'));

	const views = FINANCE_VIEWS;
	let view = $state<FinanceView>(parseFinanceView(page.url.searchParams.get('view')));
	let lastViewParam = page.url.searchParams.get('view');
	let lastPlanParam = page.url.searchParams.get('plan');
	let lastPeriodParam = page.url.searchParams.get('period');

	function replaceQuery(updates: Record<string, string | null>) {
		const url = new URL(page.url.href);
		for (const [key, value] of Object.entries(updates)) {
			if (value === null) url.searchParams.delete(key);
			else url.searchParams.set(key, value);
		}
		replaceState(url, page.state);
	}

	function addExpense() {
		basketRequest++;
		setView('expenses');
	}

	function setView(next: FinanceView) {
		if (next === view && page.url.searchParams.get('view') === next) return;
		view = next;
		lastViewParam = next;
		const url = new URL(page.url.href);
		url.searchParams.set('view', next);
		pushState(url, page.state);
	}

	// The route stays mounted across same-route query navigations; watch the
	// URL rather than reading it once at mount (the tasks ?task= pattern).
	$effect(() => {
		const raw = page.url.searchParams.get('view');
		if (raw === lastViewParam) return;
		lastViewParam = raw;
		const parsed = parseFinanceView(raw);
		view = parsed;
		if (raw !== null && raw !== parsed) replaceQuery({ view: parsed });
	});

	function selectPlan(id: string) {
		if (id === planId) return;
		lastPlanParam = id;
		lastPeriodParam = null;
		planId = id;
		replaceQuery({ plan: id, period: null });
	}

	function selectPeriod(id: string) {
		lastPeriodParam = id;
		periodId = id;
		replaceQuery({ period: id });
	}

	// svelte-ignore state_referenced_locally
	let selectedId = $state<string | null>(data.workspaces[0]?.id ?? null);
	let selected = $derived(data.workspaces.find((w) => w.id === selectedId) ?? null);
	const availableViews = $derived(
		visibleFinanceViews(
			selected?.permissions ?? {
				read: false,
				planRead: false,
				expenseRead: false,
				analysisRead: false,
				workspaceRead: false,
				workspaceManage: false
			}
		)
	);
	const effectiveView = $derived(
		availableViews.some((item) => item.id === view) ? view : (availableViews[0]?.id ?? null)
	);
	const viewTitle = $derived(views.find((item) => item.id === effectiveView)?.label ?? 'Finance');
	$effect(() => {
		if (availableViews.length === 0) return;
		if (availableViews.some((item) => item.id === view)) return;
		const next = availableViews[0].id;
		view = next;
		lastViewParam = next;
		replaceQuery({ view: next });
	});
	$effect(() => {
		const linked = page.url.searchParams.get('plan');
		if (linked === lastPlanParam) return;
		lastPlanParam = linked;
		if (linked && plans.some((row) => row.id === linked)) {
			planId = linked;
			return;
		}
		const fallback = plans[0]?.id ?? null;
		planId = fallback;
		if (fallback) replaceQuery({ plan: fallback, period: null });
	});
	$effect(() => {
		const linked = page.url.searchParams.get('period');
		if (linked === lastPeriodParam) return;
		lastPeriodParam = linked;
		if (linked && periods.some((row) => row.id === linked)) {
			periodId = linked;
			return;
		}
		const fallback = periods.find((row) => row.status === 'current')?.id ?? periods[0]?.id ?? null;
		periodId = fallback;
		if (fallback) replaceQuery({ period: fallback });
	});

	let members = $state<FinanceMember[]>([]);
	let membersLoading = $state(false);
	let membersError = $state<string | null>(null);
	let membersGen = 0;

	let createName = $state('');
	let createBusy = $state(false);
	let createError = $state<string | null>(null);

	let inviteUsername = $state('');
	let inviteBusy = $state(false);
	let inviteError = $state<string | null>(null);
	let people = $state<FinancePerson[]>([]);
	let peopleOpen = $state(false);
	let peopleLoading = $state(false);
	let peopleError = $state<string | null>(null);
	let peopleGen = 0;
	let activePerson = $state(-1);
	let peopleTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(peopleTimer));

	let roleBusyId = $state<string | null>(null);
	let removeTarget = $state<FinanceMember | null>(null);
	let archiveOpen = $state(false);
	let archiveBusy = $state(false);
	let basketRequest = $state(0);

	// Keep the selection honest after invalidateAll: a workspace archived
	// in another tab (or removed by another admin) must not strand the page
	// on the empty state while other memberships still exist.
	$effect(() => {
		if (selectedId && !data.workspaces.some((w) => w.id === selectedId)) {
			selectedId = data.workspaces[0]?.id ?? null;
		}
	});

	$effect(() => {
		const id = selectedId;
		const currentView = effectiveView;
		closePeople();
		peopleError = null;
		if (currentView !== 'settings') {
			members = [];
			membersLoading = false;
			membersError = null;
			return;
		}
		if (!id) {
			members = [];
			membersLoading = false;
			return;
		}
		const canRead = data.workspaces.find((w) => w.id === id)?.permissions.workspaceRead ?? false;
		if (!canRead) {
			members = [];
			membersLoading = false;
			membersError = 'Reading the roster needs finance:read or finance:workspace.read.';
			return;
		}
		void loadMembers(id);
	});

	async function loadMembers(id: string) {
		const gen = ++membersGen;
		membersLoading = true;
		membersError = null;
		try {
			const rows = await client.financeMembers(id);
			if (gen !== membersGen) return;
			members = rows;
		} catch (e) {
			if (gen !== membersGen) return;
			membersError = errorText(e);
		} finally {
			if (gen === membersGen) membersLoading = false;
		}
	}

	async function createWorkspace() {
		const name = createName.trim();
		if (!name || createBusy) return;
		createBusy = true;
		createError = null;
		try {
			const workspace = await client.financeWorkspaceCreate({ name });
			createName = '';
			await invalidateAll();
			selectedId = workspace.id;
			flash({ kind: 'ok', title: `Created ${workspace.name}` });
		} catch (e) {
			createError = errorText(e);
		} finally {
			createBusy = false;
		}
	}

	async function invite() {
		if (!selected || !inviteUsername.trim() || inviteBusy) return;
		inviteBusy = true;
		inviteError = null;
		try {
			await client.financeInviteCreate(selected.id, inviteUsername.trim(), 'member');
			inviteUsername = '';
			closePeople();
			peopleError = null;
			flash({ kind: 'ok', title: 'Invitation sent' });
		} catch (e) {
			inviteError = errorText(e);
		} finally {
			inviteBusy = false;
		}
	}

	function closePeople() {
		clearTimeout(peopleTimer);
		peopleGen++;
		peopleLoading = false;
		peopleError = null;
		people = [];
		peopleOpen = false;
		activePerson = -1;
	}

	function onInviteInput() {
		clearTimeout(peopleTimer);
		peopleError = null;
		const term = inviteUsername.trim().replace(/^@/, '');
		if (!selected || term.length === 0) {
			closePeople();
			return;
		}
		// Clear the previous term's rows immediately: nothing stale may stay
		// clickable during the debounce.
		peopleGen++;
		peopleLoading = false;
		people = [];
		peopleOpen = false;
		activePerson = -1;
		peopleTimer = setTimeout(() => void searchPeople(term), 180);
	}

	async function searchPeople(term: string) {
		if (!selected) return;
		const gen = ++peopleGen;
		peopleLoading = true;
		try {
			const rows = await client.financePeople(selected.id, term, 6);
			if (gen !== peopleGen) return;
			people = rows;
			peopleOpen = rows.length > 0;
			activePerson = -1;
		} catch (e) {
			if (gen !== peopleGen) return;
			people = [];
			peopleOpen = false;
			peopleError = errorText(e);
		} finally {
			if (gen === peopleGen) peopleLoading = false;
		}
	}

	function pickPerson(person: FinancePerson) {
		inviteUsername = `@${person.username}`;
		closePeople();
	}

	function onInviteKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			// Escape must also cancel a pending debounce/in-flight search,
			// before the panel has rows to show.
			closePeople();
			return;
		}
		if (!peopleOpen || people.length === 0) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			activePerson = (activePerson + 1) % people.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			activePerson = activePerson <= 0 ? people.length - 1 : activePerson - 1;
		} else if (e.key === 'Enter' && activePerson >= 0) {
			e.preventDefault();
			pickPerson(people[activePerson]);
		}
	}

	async function setRole(member: FinanceMember, role: FinanceRole) {
		if (!selected || roleBusyId) return;
		roleBusyId = member.userId;
		try {
			await client.financeMemberRole(selected.id, member.userId, role);
			await loadMembers(selected.id);
			await invalidateAll();
			flash({ kind: 'ok', title: `${member.name || member.username} is now ${role}` });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not change the role', description: errorText(e) });
		} finally {
			roleBusyId = null;
		}
	}

	async function removeMember() {
		if (!selected || !removeTarget) return;
		const workspaceId = selected.id;
		const removingSelf = removeTarget.userId === me;
		try {
			await client.financeMemberRemove(workspaceId, removeTarget.userId);
			flash({ kind: 'ok', title: 'Member removed' });
			removeTarget = null;
			await invalidateAll();
			if (removingSelf) selectedId = data.workspaces[0]?.id ?? null;
			else await loadMembers(workspaceId);
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not remove the member', description: errorText(e) });
		}
	}

	async function archiveWorkspace() {
		if (!selected || archiveBusy) return;
		archiveBusy = true;
		try {
			await client.financeWorkspaceArchive(selected.id);
			flash({ kind: 'ok', title: `${selected.name} archived` });
			archiveOpen = false;
			await invalidateAll();
			selectedId = data.workspaces[0]?.id ?? null;
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not archive the workspace',
				description: errorText(e)
			});
		} finally {
			archiveBusy = false;
		}
	}

	async function acceptInvite(invite: FinanceInvite) {
		try {
			await client.financeInviteAccept(invite.id);
			await invalidateAll();
			selectedId = invite.workspaceId;
			flash({ kind: 'ok', title: `Joined ${invite.workspaceName}` });
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not accept the invitation',
				description: errorText(e)
			});
		}
	}

	async function declineInvite(invite: FinanceInvite) {
		try {
			await client.financeInviteDecline(invite.id);
			await invalidateAll();
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not decline the invitation',
				description: errorText(e)
			});
		}
	}

	const adminCount = $derived(members.filter((m) => m.role === 'admin').length);

	// ---- M2: plans, periods, categories, budgets ----
	let plans = $state<FinancePlan[]>([]);
	let plansLoading = $state(false);
	let plansError = $state<string | null>(null);
	let periodsError = $state<string | null>(null);
	let plansGen = 0;
	let planId = $state<string | null>(null);
	let periods = $state<FinancePeriod[]>([]);
	let periodsGen = 0;
	let periodId = $state<string | null>(null);
	let categories = $state<FinanceCategory[]>([]);
	let budget = $state<FinanceBudget | null>(null);
	let budgetLoading = $state(false);
	let budgetError = $state<string | null>(null);
	let budgetGen = 0;
	let plannedIncomeDraft = $state(0);
	let incomeDirty = $state(false);
	let lineAmounts = $state<Record<string, number>>({});
	let savingIncome = $state(false);
	let savingLineId = $state<string | null>(null);
	let planBusy = $state(false);
	let planError = $state<string | null>(null);

	let newPlanOpen = $state(false);
	let planArchiveOpen = $state(false);
	let planSettingsOpen = $state(false);
	let planName = $state('');
	let planNameDraft = $state('');
	let planCopyDraft = $state<FinanceCopyMode>('none');
	let savingPlanSettings = $state(false);
	let planSchedule = $state<FinanceSchedule>('recurring');
	let planRecurrence = $state<FinanceRecurrence>('monthly');
	let planStart = $state(new Date().toISOString().slice(0, 10));
	let planEnd = $state('');
	let planCopyMode = $state<FinanceCopyMode>('none');
	let creatingPlan = $state(false);

	let categoryName = $state('');
	let categoryRecurring = $state(true);
	let categoryBusy = $state(false);
	let categoryEditId = $state<string | null>(null);
	let categoryEditName = $state('');
	let categoryEditRecurring = $state(true);
	let savingCategory = $state(false);

	const selectedPlan = $derived(plans.find((plan) => plan.id === planId) ?? null);
	const selectedPeriod = $derived(periods.find((period) => period.id === periodId) ?? null);

	$effect(() => {
		if (!selectedPlan) return;
		planNameDraft = selectedPlan.name;
		planCopyDraft = selectedPlan.budgetCopyMode;
	});

	async function savePlanSettings() {
		if (!selectedPlan || !selected || savingPlanSettings || !planNameDraft.trim()) return;
		const planID = selectedPlan.id;
		savingPlanSettings = true;
		try {
			await client.financePlanUpdate(
				planID,
				{ name: planNameDraft.trim(), budgetCopyMode: planCopyDraft },
				selectedPlan.version
			);
			await loadPlans(selected.id, plansGen);
			selectPlan(planID);
			planSettingsOpen = false;
			flash({ kind: 'ok', title: 'Plan settings saved' });
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				if (selected) await loadPlans(selected.id, plansGen);
				selectPlan(planID);
				flash({ kind: 'danger', title: 'Plan changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not save plan settings', description: errorText(e) });
			}
		} finally {
			savingPlanSettings = false;
		}
	}
	const planCanWrite = $derived(selected?.permissions.planWrite ?? false);
	const budgetCanWrite = $derived(selected?.permissions.budgetWrite ?? false);

	$effect(() => {
		const workspaceID = selectedId;
		const currentView = effectiveView;
		const gen = ++plansGen;
		plans = [];
		planId = null;
		periods = [];
		periodId = null;
		budget = null;
		plansError = null;
		periodsError = null;
		if (selected) planStart = todayInZone(selected.timezone);
		if (!workspaceID) return;
		if (currentView !== 'budget' && currentView !== 'analysis') return;
		void loadPlans(workspaceID, gen);
	});

	function todayInZone(timezone: string): string {
		try {
			return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
		} catch {
			return new Date().toISOString().slice(0, 10);
		}
	}

	async function loadPlans(workspaceID: string, gen: number) {
		plansError = null;
		plansLoading = true;
		try {
			const rows = await client.financePlans(workspaceID);
			if (gen !== plansGen) return;
			plans = rows;
			const linkedPlan = page.url.searchParams.get('plan');
			const chosen = rows.some((row) => row.id === linkedPlan) ? linkedPlan : (rows[0]?.id ?? null);
			planId = chosen;
			lastPlanParam = chosen;
			if (chosen && chosen !== linkedPlan) replaceQuery({ plan: chosen, period: null });
		} catch (e) {
			if (gen !== plansGen) return;
			plansError = errorText(e);
		} finally {
			if (gen === plansGen) plansLoading = false;
		}
	}

	$effect(() => {
		const id = planId;
		const gen = ++periodsGen;
		periods = [];
		periodId = null;
		categories = [];
		budget = null;
		periodsError = null;
		if (!id) return;
		void loadPeriods(id, gen);
	});

	async function loadPeriods(id: string, gen: number) {
		periodsError = null;
		try {
			const [rows, cats] = await Promise.all([
				client.financePeriods(id),
				client.financeCategories(id)
			]);
			if (gen !== periodsGen) return;
			periods = rows;
			categories = cats;
			if (!rows.some((period) => period.id === periodId)) {
				const linkedPeriod = page.url.searchParams.get('period');
				const chosen =
					rows.find((period) => period.id === linkedPeriod) ??
					rows.find((p) => p.status === 'current') ??
					rows[0];
				periodId = chosen?.id ?? null;
				lastPeriodParam = periodId;
				if (periodId && periodId !== linkedPeriod) replaceQuery({ period: periodId });
			}
		} catch (e) {
			if (gen !== periodsGen) return;
			periodsError = errorText(e);
		}
	}

	$effect(() => {
		const id = periodId;
		const gen = ++budgetGen;
		budget = null;
		budgetError = null;
		if (!id) return;
		void loadBudget(id, gen);
	});

	async function loadBudget(id: string, gen: number) {
		budgetError = null;
		budgetLoading = true;
		try {
			const row = await client.financeBudget(id);
			if (gen !== budgetGen) return;
			const periodChanged = budget?.period.id !== row.period.id;
			budget = row;
			if (periodChanged || !incomeDirty) {
				plannedIncomeDraft = row.plannedIncomeMinor;
				incomeDirty = false;
			}
			// Preserve unsaved edits to OTHER rows; drop ids that left the
			// period; fill new rows from the server.
			const amounts: Record<string, number> = { ...lineAmounts };
			for (const line of row.lines) {
				if (!(line.id in amounts)) amounts[line.id] = line.amountMinor;
			}
			for (const lineID of Object.keys(amounts)) {
				if (!row.lines.some((line) => line.id === lineID)) delete amounts[lineID];
			}
			lineAmounts = amounts;
		} catch (e) {
			if (gen !== budgetGen) return;
			budgetError = errorText(e);
		} finally {
			if (gen === budgetGen) budgetLoading = false;
		}
	}

	async function createPlan() {
		if (!selected || !planName.trim() || creatingPlan) return;
		const workspaceID = selected.id;
		creatingPlan = true;
		planError = null;
		try {
			const plan = await client.financePlanCreate(workspaceID, {
				name: planName.trim(),
				scheduleType: planSchedule,
				...(planSchedule === 'recurring' ? { recurrence: planRecurrence } : {}),
				startsOn: planStart,
				...(planSchedule === 'fixed' ? { endsOn: planEnd } : {}),
				budgetCopyMode: planCopyMode
			});
			planName = '';
			newPlanOpen = false;
			await loadPlans(workspaceID, plansGen);
			if (selectedId === workspaceID) selectPlan(plan.id);
			flash({ kind: 'ok', title: `Created ${plan.name}` });
		} catch (e) {
			planError = errorText(e);
		} finally {
			creatingPlan = false;
		}
	}

	async function ensurePeriods() {
		if (!planId || planBusy) return;
		planBusy = true;
		try {
			await client.financeEnsurePeriods(planId);
			await loadPeriods(planId, periodsGen);
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not generate periods', description: errorText(e) });
		} finally {
			planBusy = false;
		}
	}

	async function archivePlan() {
		if (!planId || planBusy) return;
		planBusy = true;
		try {
			await client.financePlanArchive(planId);
			if (selected) await loadPlans(selected.id, plansGen);
			flash({ kind: 'ok', title: 'Plan archived' });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not archive the plan', description: errorText(e) });
		} finally {
			planBusy = false;
		}
	}

	async function saveIncome() {
		if (!budget || !periodId || savingIncome) return;
		const periodID = periodId;
		const version = budget.period.version;
		const amount = Number.isFinite(plannedIncomeDraft) ? Math.max(0, plannedIncomeDraft) : 0;
		savingIncome = true;
		try {
			await client.financePlannedIncomeUpdate(periodID, amount, version);
			incomeDirty = false;
			await loadBudget(periodID, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				incomeDirty = false;
				await loadBudget(periodID, budgetGen);
				flash({ kind: 'danger', title: 'Planned income changed — reloaded' });
			} else {
				flash({
					kind: 'danger',
					title: 'Could not save planned income',
					description: errorText(e)
				});
			}
		} finally {
			savingIncome = false;
		}
	}

	async function saveLine(lineID: string) {
		if (!budget || savingLineId) return;
		const line = budget.lines.find((row) => row.id === lineID);
		if (!line) return;
		const amount = Math.max(0, lineAmounts[lineID] ?? 0);
		const periodID = budget.period.id;
		savingLineId = lineID;
		try {
			await client.financeBudgetLineUpdate(lineID, amount, line.recurring, line.version);
			await loadBudget(periodID, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				// Refetch the whole period (the API has no line point-read):
				// the draft for THIS row is dropped so the server value wins;
				// other unsaved rows stay.
				delete lineAmounts[lineID];
				lineAmounts = { ...lineAmounts };
				await loadBudget(periodID, budgetGen);
				flash({ kind: 'danger', title: 'Line changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not save the line', description: errorText(e) });
			}
		} finally {
			savingLineId = null;
		}
	}

	async function addLine(category: FinanceCategory) {
		if (!periodId || planBusy) return;
		try {
			await client.financeBudgetLineCreate(periodId, {
				kind: 'expense',
				categoryId: category.id,
				amountMinor: 0
			});
			await loadBudget(periodId, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				await loadBudget(periodId, budgetGen);
				flash({ kind: 'danger', title: 'Line already exists — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not add the line', description: errorText(e) });
			}
		}
	}

	async function removeLine(lineID: string) {
		const line = budget?.lines.find((row) => row.id === lineID);
		if (!line || savingLineId) return;
		const periodID = budget?.period.id;
		if (!periodID) return;
		savingLineId = lineID;
		try {
			await client.financeBudgetLineDelete(lineID, line.version);
			await loadBudget(periodID, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				await loadBudget(periodID, budgetGen);
				flash({ kind: 'danger', title: 'Line changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not remove the line', description: errorText(e) });
			}
		} finally {
			savingLineId = null;
		}
	}

	async function copyLastPeriod() {
		if (!periodId || planBusy) return;
		planBusy = true;
		try {
			const result = await client.financeCopyLastPeriod(periodId);
			await loadBudget(periodId, budgetGen);
			flash({ kind: 'ok', title: `Copied ${result.created} line(s), skipped ${result.skipped}` });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not copy the last period', description: errorText(e) });
		} finally {
			planBusy = false;
		}
	}

	async function addCategory() {
		if (!planId || !categoryName.trim() || categoryBusy) return;
		categoryBusy = true;
		try {
			await client.financeCategoryCreate(planId, {
				name: categoryName.trim(),
				recurring: categoryRecurring
			});
			categoryName = '';
			await loadPeriods(planId, periodsGen);
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not add the category', description: errorText(e) });
		} finally {
			categoryBusy = false;
		}
	}

	function beginCategoryEdit(category: FinanceCategory) {
		categoryEditId = category.id;
		categoryEditName = category.name;
		categoryEditRecurring = category.recurring;
	}

	async function saveCategory(category: FinanceCategory) {
		if (savingCategory || !categoryEditName.trim()) return;
		savingCategory = true;
		try {
			await client.financeCategoryUpdate(
				category.id,
				{
					name: categoryEditName.trim(),
					icon: category.icon,
					color: category.color,
					recurring: categoryEditRecurring,
					sortOrder: category.sortOrder
				},
				category.version
			);
			categoryEditId = null;
			if (planId) await loadPeriods(planId, periodsGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				if (planId) await loadPeriods(planId, periodsGen);
				flash({ kind: 'danger', title: 'Category changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not save the category', description: errorText(e) });
			}
		} finally {
			savingCategory = false;
		}
	}

	async function archiveCategory(categoryID: string) {
		if (planBusy) return;
		planBusy = true;
		try {
			await client.financeCategoryArchive(categoryID);
			if (planId) await loadPeriods(planId, periodsGen);
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not archive the category', description: errorText(e) });
		} finally {
			planBusy = false;
		}
	}

	const unallocatedPreview = $derived(
		(Number.isFinite(plannedIncomeDraft) ? plannedIncomeDraft : 0) - (budget?.allocatedMinor ?? 0)
	);
	const availableCategories = $derived(
		categories.filter((category) => !budget?.lines.some((line) => line.categoryId === category.id))
	);
</script>

<svelte:head>
	<title>Finance · mellon</title>
</svelte:head>

<section class="flex flex-col gap-5 pb-20 lg:pb-0">
	<div class="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
		<div class="flex flex-col gap-1">
			<span class="text-[11px] text-muted-foreground"
				>{selected?.name ?? 'Workspaces'} <span class="px-1">/</span> Finance</span
			>
			<h1 class="text-2xl leading-tight font-semibold tracking-tight lg:text-[30px]">
				{viewTitle}
			</h1>
			<p class="text-xs leading-relaxed text-muted-foreground">
				Plan spending, track baskets, and keep savings and debt in one place.
				<span class="ml-1 font-mono text-[11px] text-muted-foreground/80"
					>API {data.meta.apiVersion} · {data.meta.defaultCurrency}</span
				>
			</p>
		</div>
		{#if selected}
			<div class="flex flex-wrap items-end gap-2">
				<label
					class="flex flex-col gap-1 text-[10px] tracking-wide text-muted-foreground uppercase lg:hidden"
					>Workspace
					<select
						class="w-40 max-w-[60vw] min-w-0 rounded-md border border-border bg-background px-2 py-1 text-xs normal-case"
						bind:value={selectedId}
					>
						{#each data.workspaces as workspace (workspace.id)}
							<option value={workspace.id}>{workspace.name}</option>
						{/each}
					</select>
				</label>
				{#if effectiveView === 'budget' || effectiveView === 'analysis'}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger
							aria-label={`Plan selector: ${selectedPlan?.name ?? 'No plans yet'}`}
							class="flex min-w-36 items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
						>
							<span class="truncate">{selectedPlan?.name ?? 'No plans yet'}</span>
							<ChevronDown size={13} class="shrink-0 text-muted-foreground" />
						</DropdownMenu.Trigger>
						<DropdownMenu.Content side="bottom" align="end" class="w-56 rounded-lg p-1">
							<DropdownMenu.Label
								class="px-2 py-1 text-[10px] tracking-widest text-muted-foreground uppercase"
								>Plans</DropdownMenu.Label
							>
							{#each plans as plan (plan.id)}
								<DropdownMenu.CheckboxItem
									checked={plan.id === planId}
									closeOnSelect={false}
									class="rounded-md px-2 py-1.5 text-xs"
									onCheckedChange={(checked) => {
										if (checked) selectPlan(plan.id);
									}}
								>
									{plan.name}
								</DropdownMenu.CheckboxItem>
							{/each}
							{#if planCanWrite && availableViews.some((item) => item.id === 'budget')}
								<DropdownMenu.Separator class="my-1" />
								<DropdownMenu.Item
									class="rounded-md px-2 py-1.5 text-xs"
									onSelect={() => {
										setView('budget');
										newPlanOpen = true;
									}}><Plus size={13} /> New plan</DropdownMenu.Item
								>
								{#if selectedPlan}
									<DropdownMenu.Item
										class="rounded-md px-2 py-1.5 text-xs"
										onSelect={() => {
											setView('budget');
											planSettingsOpen = true;
										}}>Manage plans</DropdownMenu.Item
									>
								{/if}
							{/if}
						</DropdownMenu.Content>
					</DropdownMenu.Root>
					{#if periods.length > 0}
						<DropdownMenu.Root>
							<DropdownMenu.Trigger
								aria-label={`Period selector: ${
									periods.find((period) => period.id === periodId)?.startsOn ?? '—'
								} to ${periods.find((period) => period.id === periodId)?.endsOn ?? '—'}`}
								class="flex min-w-40 items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 font-mono text-[11px] focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
							>
								<span class="truncate"
									>{periods.find((period) => period.id === periodId)?.startsOn ?? '—'} →
									{periods.find((period) => period.id === periodId)?.endsOn ?? '—'}</span
								>
								<ChevronDown size={13} class="shrink-0 text-muted-foreground" />
							</DropdownMenu.Trigger>
							<DropdownMenu.Content side="bottom" align="end" class="w-56 rounded-lg p-1">
								{#each periods as period (period.id)}
									<DropdownMenu.CheckboxItem
										checked={period.id === periodId}
										closeOnSelect={false}
										class="rounded-md px-2 py-1.5 font-mono text-[11px]"
										onCheckedChange={(checked) => {
											if (checked) selectPeriod(period.id);
										}}
									>
										{period.startsOn} → {period.endsOn}
									</DropdownMenu.CheckboxItem>
								{/each}
							</DropdownMenu.Content>
						</DropdownMenu.Root>
					{/if}
				{/if}
				{#if selected.permissions.expenseWrite && availableViews.some((item) => item.id === 'expenses')}
					<Button variant="primary" size="xs" onclick={addExpense}
						><Plus size={14} /> Add expense</Button
					>
				{/if}
			</div>
		{/if}
	</div>

	{#if data.invites.length > 0}
		<div class="flex flex-col gap-2">
			{#each data.invites as invite (invite.id)}
				<div
					class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
				>
					<div class="flex items-center gap-2 text-sm">
						<UserPlus size={16} style="color: var(--accent-teal)" />
						<span>
							<strong>{invite.inviterName || 'Someone'}</strong> invited you to
							<strong>{invite.workspaceName}</strong> as {invite.role}
						</span>
					</div>
					<div class="flex items-center gap-2">
						<Button variant="primary" size="xs" onclick={() => void acceptInvite(invite)}
							>Accept</Button
						>
						<Button variant="outline" size="xs" onclick={() => void declineInvite(invite)}
							>Decline</Button
						>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<div class="grid gap-4 lg:grid-cols-[280px_1fr]">
		<aside class="hidden flex-col gap-3 lg:flex">
			<div class="flex items-center justify-between">
				<h2 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
					Workspaces
				</h2>
				<span class="text-xs text-muted-foreground">{data.workspaces.length}</span>
			</div>

			<div class="flex flex-col gap-1.5">
				{#each data.workspaces as workspace (workspace.id)}
					<button
						type="button"
						aria-pressed={workspace.id === selectedId}
						class="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none {workspace.id ===
						selectedId
							? 'border-border bg-accent'
							: 'border-transparent hover:bg-accent/60'}"
						onclick={() => (selectedId = workspace.id)}
					>
						<span
							class="grid size-8 shrink-0 place-items-center rounded-md bg-background"
							style="color: var(--accent-teal)"
						>
							<Wallet size={15} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-col">
							<span class="truncate text-sm font-medium">{workspace.name}</span>
							<span class="text-[11px] text-muted-foreground"
								>{workspace.role} · {workspace.defaultCurrency}</span
							>
						</span>
					</button>
				{:else}
					<p
						class="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground"
					>
						No workspaces yet.
					</p>
				{/each}
			</div>

			{#if selected}
				<nav aria-label="Finance sections" class="flex flex-col gap-0.5">
					{#each availableViews as item (item.id)}
						<button
							type="button"
							class="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none {effectiveView ===
							item.id
								? 'bg-accent font-medium'
								: 'text-muted-foreground hover:bg-accent/60'}"
							aria-current={effectiveView === item.id ? 'page' : undefined}
							onclick={() => setView(item.id)}
						>
							{#if item.id === 'overview'}<LayoutDashboard size={14} />{/if}
							{#if item.id === 'budget'}<Wallet size={14} />{/if}
							{#if item.id === 'expenses'}<Receipt size={14} />{/if}
							{#if item.id === 'analysis'}<ChartPie size={14} />{/if}
							{#if item.id === 'settings'}<Settings size={14} />{/if}
							{item.label}
						</button>
					{/each}
				</nav>
			{/if}

			{#if canCreate}
				<form
					class="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
					onsubmit={(e) => {
						e.preventDefault();
						void createWorkspace();
					}}
				>
					<label
						class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
						for="ws-name">New workspace</label
					>
					<Input
						id="ws-name"
						bind:value={createName}
						placeholder="Family, Personal, …"
						maxlength={80}
					/>
					{#if createError}
						<p class="text-xs text-danger">{createError}</p>
					{/if}
					<Button
						type="submit"
						variant="primary"
						size="xs"
						disabled={createBusy || !createName.trim()}
					>
						<Plus size={14} /> Create
					</Button>
				</form>
			{/if}
		</aside>

		<div class="flex min-w-0 flex-col gap-4">
			{#if selected && availableViews.length === 0}
				<div class="rounded-lg border border-dashed border-border bg-card p-6 text-sm">
					<h2 class="font-medium">No readable finance surface</h2>
					<p class="mt-1 text-xs text-muted-foreground">
						Your scopes do not grant a read surface for this workspace. Ask an admin for
						<code class="font-mono">finance:read</code> or a granular read scope.
					</p>
				</div>
			{:else if selected}
				<div
					class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
					class:hidden={effectiveView !== 'settings'}
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="flex flex-col gap-0.5">
							<h2 class="text-lg font-semibold tracking-tight">{selected.name}</h2>
							<p class="text-xs text-muted-foreground">
								{selected.defaultCurrency} · {selected.timezone} · your role: {selected.role}
							</p>
						</div>
						{#if selected.permissions.workspaceManage}
							<Button variant="outline" size="xs" onclick={() => (archiveOpen = true)}
								>Archive</Button
							>
						{/if}
					</div>

					{#if selected.permissions.workspaceRead}
						<div class="flex flex-col gap-2">
							<div class="flex items-center gap-1.5">
								<Users size={14} class="text-muted-foreground" />
								<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
									Members
								</h3>
							</div>
							{#if membersLoading}
								<p class="text-xs text-muted-foreground">Loading the roster…</p>
							{:else if membersError}
								<p class="text-xs text-danger">{membersError}</p>
							{:else}
								<ul class="divide-y divide-border rounded-lg border border-border">
									{#each members as member (member.userId)}
										<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
											<div class="flex min-w-0 items-center gap-2">
												<span
													class="grid size-7 place-items-center rounded-full bg-accent text-xs font-medium"
												>
													{(member.name || member.username || '?').slice(0, 1).toUpperCase()}
												</span>
												<span class="flex min-w-0 flex-col">
													<span class="truncate text-sm"
														>{member.name || member.username || member.userId}</span
													>
													<span class="text-[11px] text-muted-foreground"
														>@{member.username || 'unknown'}</span
													>
												</span>
												{#if member.role === 'admin'}
													<span class="rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-medium"
														>admin</span
													>
												{/if}
											</div>
											<div class="flex items-center gap-1.5">
												{#if selected.permissions.workspaceManage && member.role === 'member'}
													<Button
														variant="ghost"
														size="xs"
														disabled={roleBusyId === member.userId}
														onclick={() => void setRole(member, 'admin')}>Make admin</Button
													>
												{:else if selected.permissions.workspaceManage && member.role === 'admin' && adminCount > 1}
													<Button
														variant="ghost"
														size="xs"
														disabled={roleBusyId === member.userId}
														onclick={() => void setRole(member, 'member')}>Make member</Button
													>
												{/if}
												{#if selected.permissions.workspaceManage}
													<Button
														variant="ghost"
														size="xs"
														aria-label="Remove member"
														onclick={() => (removeTarget = member)}
													>
														<UserMinus size={14} />
													</Button>
												{/if}
											</div>
										</li>
									{/each}
								</ul>
							{/if}
						</div>

						{#if selected.role === 'admin' && !selected.permissions.workspaceManage}
							<p
								class="rounded-md border border-border bg-background p-2 text-xs text-muted-foreground"
							>
								You are a workspace admin, but member management also needs
								<code class="font-mono">finance:workspace.manage</code>.
							</p>
						{/if}

						{#if selected.permissions.workspaceManage}
							<form
								class="flex flex-col gap-2 sm:flex-row sm:items-end"
								onsubmit={(e) => {
									e.preventDefault();
									void invite();
								}}
							>
								<div
									class="relative flex flex-1 flex-col gap-1"
									onfocusout={(e) => {
										const next = e.relatedTarget as Node | null;
										if (!(e.currentTarget as HTMLElement).contains(next)) closePeople();
									}}
								>
									<label
										class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
										for="invite-user">Invite by username</label
									>
									<Input
										id="invite-user"
										bind:value={inviteUsername}
										placeholder="@username"
										autocomplete="off"
										role="combobox"
										aria-expanded={peopleOpen}
										aria-controls="finance-people"
										oninput={onInviteInput}
										onkeydown={onInviteKeydown}
										onfocus={() => {
											if (people.length > 0) peopleOpen = true;
										}}
									/>
									{#if peopleError}
										<p class="text-xs text-danger">{peopleError}</p>
									{/if}
									{#if peopleOpen || peopleLoading}
										<div
											id="finance-people"
											role="listbox"
											class="absolute top-full z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-card shadow-lg"
										>
											{#if peopleLoading}
												<p class="px-3 py-2 text-xs text-muted-foreground">Searching…</p>
											{:else}
												{#each people as person, index (person.id)}
													<button
														type="button"
														role="option"
														aria-selected={activePerson === index}
														class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-accent {activePerson ===
														index
															? 'bg-accent'
															: ''}"
														onclick={() => pickPerson(person)}
													>
														<span class="text-sm">{person.name || person.username}</span>
														<span class="text-[11px] text-muted-foreground">@{person.username}</span
														>
													</button>
												{/each}
											{/if}
										</div>
									{/if}
								</div>
								<Button
									type="submit"
									variant="primary"
									size="xs"
									disabled={inviteBusy || !inviteUsername.trim()}
								>
									<UserPlus size={14} /> Invite
								</Button>
							</form>
							{#if inviteError}
								<p class="text-xs text-danger">{inviteError}</p>
							{/if}
						{/if}
					{/if}
				</div>

				<div
					class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
					class:hidden={effectiveView !== 'budget'}
				>
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex items-center gap-1.5">
							<h2 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
								Plans
							</h2>
							{#if selectedPlan}
								<span class="rounded-sm bg-accent px-1.5 py-0.5 text-[10px]"
									>{selectedPlan.budgetCopyMode}</span
								>
							{/if}
						</div>
						<div class="flex items-center gap-1.5">
							{#if planCanWrite}
								<Button variant="outline" size="xs" onclick={() => (newPlanOpen = !newPlanOpen)}>
									<Plus size={14} /> New plan
								</Button>
							{/if}
							{#if selectedPlan && planCanWrite}
								<Button
									variant="ghost"
									size="xs"
									onclick={() => (planSettingsOpen = !planSettingsOpen)}>Settings</Button
								>
								<Button
									variant="ghost"
									size="xs"
									disabled={planBusy}
									onclick={() => (planArchiveOpen = true)}>Archive</Button
								>
							{/if}
						</div>
					</div>

					{#if newPlanOpen && planCanWrite}
						<form
							class="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
							onsubmit={(e) => {
								e.preventDefault();
								void createPlan();
							}}
						>
							<div class="grid gap-2 sm:grid-cols-2">
								<Input
									bind:value={planName}
									placeholder="Plan name (Family Monthly, Vacation 2027, …)"
									maxlength={80}
								/>
								<div class="flex items-center gap-1">
									{#each [{ id: 'recurring', label: 'Recurring' }, { id: 'fixed', label: 'Fixed' }] as option (option.id)}
										<button
											type="button"
											class="rounded-md border px-2.5 py-1.5 text-xs {planSchedule === option.id
												? 'border-brand bg-accent'
												: 'border-border'}"
											onclick={() => (planSchedule = option.id as FinanceSchedule)}
										>
											{option.label}
										</button>
									{/each}
								</div>
							</div>
							{#if planSchedule === 'recurring'}
								<div class="flex flex-wrap items-center gap-1">
									{#each ['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'] as option (option)}
										<button
											type="button"
											class="rounded-md border px-2 py-1 text-[11px] {planRecurrence === option
												? 'border-brand bg-accent'
												: 'border-border'}"
											onclick={() => (planRecurrence = option as FinanceRecurrence)}
										>
											{option}
										</button>
									{/each}
								</div>
							{/if}
							<div class="grid gap-2 sm:grid-cols-3">
								<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
									>Starts on<Input type="date" bind:value={planStart} /></label
								>
								{#if planSchedule === 'fixed'}
									<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
										>Ends on<Input type="date" bind:value={planEnd} /></label
									>
								{/if}
								<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
									>Copy mode
									<div class="flex items-center gap-1">
										{#each ['none', 'all', 'recurring_only'] as option (option)}
											<button
												type="button"
												class="rounded-md border px-2 py-1 text-[10px] {planCopyMode === option
													? 'border-brand bg-accent'
													: 'border-border'}"
												onclick={() => (planCopyMode = option as FinanceCopyMode)}
											>
												{option}
											</button>
										{/each}
									</div></label
								>
							</div>
							{#if planError}
								<p class="text-xs text-danger">{planError}</p>
							{/if}
							<Button
								type="submit"
								variant="primary"
								size="xs"
								disabled={creatingPlan || !planName.trim()}
							>
								<Plus size={14} /> Create plan
							</Button>
						</form>
					{/if}

					{#if plansLoading}
						<p class="text-xs text-muted-foreground">Loading plans…</p>
					{:else if plansError}
						<p class="text-xs text-danger">{plansError}</p>
					{:else}
						<div class="flex flex-wrap gap-1.5">
							{#each plans as plan (plan.id)}
								<button
									type="button"
									class="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs {plan.id ===
									planId
										? 'border-brand bg-accent'
										: 'border-border hover:bg-accent/60'}"
									onclick={() => selectPlan(plan.id)}
								>
									<span class="font-medium">{plan.name}</span>
									<span class="text-[10px] text-muted-foreground">{plan.scheduleType}</span>
								</button>
							{:else}
								<p class="text-xs text-muted-foreground">No plans yet — create one above.</p>
							{/each}
						</div>
					{/if}
					{#if periodsError}
						<p class="text-xs text-danger">{periodsError}</p>
					{/if}

					{#if selectedPlan && planSettingsOpen && planCanWrite}
						<form
							class="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background p-3"
							onsubmit={(e) => {
								e.preventDefault();
								void savePlanSettings();
							}}
						>
							<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
								>Plan name
								<Input bind:value={planNameDraft} maxlength={80} class="w-48" />
							</label>
							<div class="flex flex-col gap-1 text-[11px] text-muted-foreground">
								Copy mode
								<div class="flex items-center gap-1">
									{#each ['none', 'all', 'recurring_only'] as option (option)}
										<button
											type="button"
											class="rounded-md border px-2 py-1 text-[10px] {planCopyDraft === option
												? 'border-brand bg-accent'
												: 'border-border'}"
											onclick={() => (planCopyDraft = option as FinanceCopyMode)}
										>
											{option}
										</button>
									{/each}
								</div>
							</div>
							<Button
								type="submit"
								variant="primary"
								size="xs"
								disabled={savingPlanSettings || !planNameDraft.trim()}>Save settings</Button
							>
						</form>
					{/if}

					{#if selectedPlan}
						<div
							class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"
						>
							<div class="flex flex-wrap items-center gap-1">
								{#each periods as period (period.id)}
									<button
										type="button"
										class="rounded-md border px-2 py-1 text-[11px] {period.id === periodId
											? 'border-brand bg-accent'
											: 'border-border'}"
										onclick={() => selectPeriod(period.id)}
									>
										{period.startsOn} → {period.endsOn}
										<span class="ml-1 text-[9px] text-muted-foreground">{period.status}</span>
									</button>
								{/each}
							</div>
							{#if planCanWrite}
								<Button
									variant="outline"
									size="xs"
									disabled={planBusy}
									onclick={() => void ensurePeriods()}>Generate periods</Button
								>
							{/if}
						</div>
					{/if}

					{#if selectedPlan && selectedPeriod && budgetCanWrite && budget}
						<div class="flex flex-wrap items-end gap-3 border-t border-border pt-3">
							<label class="flex flex-col gap-1 text-[11px] text-muted-foreground"
								>Planned income
								<Input
									type="number"
									min="0"
									step="1"
									bind:value={plannedIncomeDraft}
									oninput={() => (incomeDirty = true)}
									class="w-36 font-mono"
								/>
							</label>
							<Button
								variant="primary"
								size="xs"
								disabled={savingIncome || plannedIncomeDraft === budget.plannedIncomeMinor}
								onclick={() => void saveIncome()}
							>
								Save income
							</Button>
							<Button
								variant="outline"
								size="xs"
								disabled={planBusy}
								onclick={() => void copyLastPeriod()}>Copy last period</Button
							>
							<div class="ml-auto flex gap-3 font-mono text-[11px]">
								<span>allocated {budget.allocatedMinor}</span>
								<span class="text-muted-foreground">unallocated {unallocatedPreview}</span>
							</div>
						</div>
					{/if}

					{#if selectedPeriod}
						{#if budgetLoading || !budget}
							<p class="text-xs text-muted-foreground">Loading budget…</p>
						{:else if budgetError}
							<p class="text-xs text-danger">{budgetError}</p>
						{:else}
							<div class="overflow-hidden rounded-lg border border-border">
								<table class="w-full text-sm">
									<thead
										class="bg-background text-[10px] tracking-wide text-muted-foreground uppercase"
									>
										<tr>
											<th class="px-3 py-2 text-left font-medium">Line</th>
											<th class="px-3 py-2 text-right font-medium">Amount</th>
											<th class="px-2 py-2"></th>
										</tr>
									</thead>
									<tbody class="divide-y divide-border">
										{#each budget.lines as line (line.id)}
											<tr>
												<td class="px-3 py-2">
													{line.category?.name ?? line.kind}
													{#if line.kind !== 'expense'}
														<span class="ml-1 text-[10px] text-muted-foreground">{line.kind}</span>
													{/if}
												</td>
												<td class="px-3 py-2 text-right">
													<Input
														type="number"
														min="0"
														step="1"
														class="w-28 text-right font-mono"
														bind:value={lineAmounts[line.id]}
														disabled={!budgetCanWrite}
													/>
												</td>
												<td class="px-2 py-2">
													{#if budgetCanWrite}
														<div class="flex justify-end gap-1">
															<Button
																variant="ghost"
																size="xs"
																disabled={savingLineId === line.id ||
																	lineAmounts[line.id] === line.amountMinor}
																onclick={() => void saveLine(line.id)}>Save</Button
															>
															<Button
																variant="ghost"
																size="xs"
																disabled={savingLineId === line.id}
																onclick={() => void removeLine(line.id)}>Remove</Button
															>
														</div>
													{/if}
												</td>
											</tr>
										{:else}
											<tr>
												<td colspan="3" class="px-3 py-3 text-xs text-muted-foreground">
													No budget lines yet — add a category line below.
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
							{#if budgetCanWrite && availableCategories.length > 0}
								<div class="flex flex-wrap items-center gap-1.5">
									<span class="text-[11px] text-muted-foreground">Add line:</span>
									{#each availableCategories as category (category.id)}
										<button
											type="button"
											class="rounded-md border border-border px-2 py-1 text-[11px] hover:bg-accent"
											onclick={() => void addLine(category)}
										>
											+ {category.name}
										</button>
									{/each}
								</div>
							{/if}
						{/if}
					{/if}

					{#if selectedPlan}
						<div class="flex flex-col gap-2 border-t border-border pt-3">
							<div class="flex items-center justify-between">
								<h3 class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
									Categories
								</h3>
								<span class="text-[10px] text-muted-foreground">{categories.length}</span>
							</div>
							<div class="flex flex-wrap gap-1.5">
								{#each categories as category (category.id)}
									{#if categoryEditId === category.id}
										<span
											class="flex items-center gap-1 rounded-sm border border-brand px-2 py-1 text-[11px]"
										>
											<Input bind:value={categoryEditName} maxlength={60} class="h-6 w-28 py-0" />
											<label class="flex items-center gap-1 text-[9px] text-muted-foreground">
												<input type="checkbox" bind:checked={categoryEditRecurring} /> recurring
											</label>
											<button
												type="button"
												class="text-muted-foreground hover:text-foreground"
												disabled={savingCategory}
												onclick={() => void saveCategory(category)}>save</button
											>
											<button
												type="button"
												class="text-muted-foreground hover:text-danger"
												onclick={() => (categoryEditId = null)}>×</button
											>
										</span>
									{:else}
										<span
											class="flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-[11px]"
										>
											{category.name}
											{#if category.recurring}<span class="text-[9px] text-muted-foreground"
													>recurring</span
												>{/if}
											{#if planCanWrite}
												<button
													type="button"
													class="text-muted-foreground hover:text-foreground"
													aria-label={`Edit ${category.name}`}
													onclick={() => beginCategoryEdit(category)}>edit</button
												>
												<button
													type="button"
													class="text-muted-foreground hover:text-danger"
													aria-label={`Archive ${category.name}`}
													onclick={() => void archiveCategory(category.id)}>×</button
												>
											{/if}
										</span>
									{/if}
								{:else}
									<span class="text-xs text-muted-foreground">No categories yet.</span>
								{/each}
							</div>
							{#if planCanWrite}
								<form
									class="flex flex-wrap items-end gap-2"
									onsubmit={(e) => {
										e.preventDefault();
										void addCategory();
									}}
								>
									<Input
										bind:value={categoryName}
										placeholder="Category name"
										maxlength={60}
										class="w-44"
									/>
									<label class="flex items-center gap-1 text-[11px] text-muted-foreground">
										<input type="checkbox" bind:checked={categoryRecurring} /> recurring
									</label>
									<Button
										type="submit"
										variant="outline"
										size="xs"
										disabled={categoryBusy || !categoryName.trim()}>Add category</Button
									>
								</form>
							{/if}
						</div>
					{/if}
				</div>

				{#if effectiveView === 'overview'}
					<h2 class="sr-only">Workspace overview</h2>
					{#if selected.permissions.analysisRead}
						<Analysis workspace={selected} plan={null} period={null} />
					{/if}
					{#if selected.permissions.contributionRead}
						<Contributions
							workspace={selected}
							workspaces={data.workspaces}
							plan={null}
							period={null}
						/>
					{/if}
				{/if}
				{#if effectiveView === 'budget'}
					{#if selected.permissions.contributionRead}
						<Contributions
							workspace={selected}
							workspaces={data.workspaces}
							plan={selectedPlan}
							period={selectedPeriod}
						/>
					{/if}
				{/if}
				{#if effectiveView === 'expenses'}
					<h2 class="sr-only">Expenses and accounts</h2>
					<ExpensesBasket
						workspace={selected}
						openSignal={basketRequest}
						onConsumeOpen={() => (basketRequest = 0)}
					/>
					<AccountsLedger workspace={selected} />
				{/if}
				{#if effectiveView === 'analysis'}
					<h2 class="sr-only">Plan analysis</h2>
					<Analysis workspace={selected} plan={selectedPlan} period={selectedPeriod} />
				{/if}
				{#if effectiveView === 'settings' && selected.permissions.workspaceRead}
					<AccountsLedger workspace={selected} />
				{/if}
			{:else}
				<div
					class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card p-8 text-center"
				>
					<span
						class="grid size-10 place-items-center rounded-lg bg-accent"
						style="color: var(--accent-teal)"
					>
						<Wallet size={20} strokeWidth={1.75} />
					</span>
					<h2 class="text-base font-semibold">Create your first workspace</h2>
					<p class="max-w-sm text-xs leading-relaxed text-muted-foreground">
						A workspace is the privacy boundary: members share its accounts, plans and expenses.
						Start with one for yourself, or one for the family.
					</p>
					{#if canCreate}
						<form
							class="mt-2 flex w-full max-w-sm items-center gap-2"
							onsubmit={(e) => {
								e.preventDefault();
								void createWorkspace();
							}}
						>
							<Input bind:value={createName} placeholder="Family, Personal, …" maxlength={80} />
							<Button
								type="submit"
								variant="primary"
								size="xs"
								disabled={createBusy || !createName.trim()}
							>
								<Plus size={14} /> Create
							</Button>
						</form>
						{#if createError}
							<p class="text-xs text-danger">{createError}</p>
						{/if}
					{:else}
						<p class="text-xs text-muted-foreground">
							Ask an administrator for <code class="font-mono">finance:workspace.manage</code> to create
							one.
						</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>

	{#if selected && availableViews.length > 0}
		<AppTabBar
			items={availableViews.map((item) => ({ id: item.id, label: item.label }))}
			active={effectiveView ?? ''}
			onSelect={(id) => setView(id as FinanceView)}
			fabLabel={selected.permissions.expenseWrite &&
			availableViews.some((item) => item.id === 'expenses')
				? 'Add expense'
				: undefined}
			onFab={selected.permissions.expenseWrite &&
			availableViews.some((item) => item.id === 'expenses')
				? addExpense
				: undefined}
		/>
	{/if}
</section>

{#if removeTarget}
	<Confirm
		heading={`Remove ${removeTarget.name || removeTarget.username || 'this member'}?`}
		description="They lose access to this workspace's plans, expenses and accounts. You can invite them again."
		confirmLabel="Remove"
		onConfirm={() => void removeMember()}
		onClose={() => (removeTarget = null)}
	/>
{/if}

{#if archiveOpen && selected}
	<Confirm
		heading={`Archive ${selected.name}?`}
		description="The workspace disappears from every member's list. Plans and history stay in the database, but the app has no unarchive action in MVP."
		confirmLabel="Archive"
		onConfirm={() => void archiveWorkspace()}
		onClose={() => (archiveOpen = false)}
	/>
{/if}

{#if planArchiveOpen && selectedPlan}
	<Confirm
		heading={`Archive ${selectedPlan.name}?`}
		description="The plan disappears from the selector and its periods stop generating. Its categories and budget history stay in the database."
		confirmLabel="Archive"
		onConfirm={() => {
			void archivePlan();
			planArchiveOpen = false;
		}}
		onClose={() => (planArchiveOpen = false)}
	/>
{/if}
