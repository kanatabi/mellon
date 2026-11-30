<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ChartPie,
		ChevronDown,
		Ellipsis,
		LoaderCircle,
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
	import * as Select from '#lib/components/ui/select/index.js';
	import { ApiError, client, errorText } from '#lib/api/client.ts';
	import type {
		FinanceBudget,
		FinanceBudgetLine,
		FinanceBudgetSubItem,
		FinanceCategory,
		FinanceExpense,
		FinanceInvite,
		FinanceMember,
		FinancePeriod,
		FinancePerson,
		FinancePlan,
		FinanceRole
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import AccountsLedger from '#lib/components/finance/AccountsLedger.svelte';
	import ExpensesList from '#lib/components/finance/ExpensesList.svelte';
	import PlanDialog from '#lib/components/finance/PlanDialog.svelte';
	import ExpenseDialog from '#lib/components/finance/ExpenseDialog.svelte';
	import Contributions from '#lib/components/finance/Contributions.svelte';
	import Analysis from '#lib/components/finance/Analysis.svelte';
	import AppTabBar from '#lib/components/AppTabBar.svelte';
	import CreateSheet from '#lib/components/finance/CreateSheet.svelte';
	import CreateWorkspaceSheet from '#lib/components/finance/CreateWorkspaceSheet.svelte';
	import WorkspaceSheet from '#lib/components/finance/WorkspaceSheet.svelte';
	import MoneyInput from '#lib/components/finance/MoneyInput.svelte';
	import StatCard from '#lib/components/finance/StatCard.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { mergeLineAmounts } from '#lib/finance/budget-drafts.ts';
	import { copyModeLabel } from '#lib/finance/labels.ts';
	import { bumpFinanceRevision } from '#lib/finance/revision.svelte.ts';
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
		setView('expenses');
		editingExpense = null;
		expenseDialogOpen = true;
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
	let planDialogOpen = $state(false);
	let planDialogEdit = $state(false);
	let workspaceSheetOpen = $state(false);
	let createWorkspaceOpen = $state(false);
	let createSheetOpen = $state(false);
	let expenseDialogOpen = $state(false);
	let editingExpense = $state<FinanceExpense | null>(null);
	let expenseRevision = $state(0);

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
	let periodsError = $state<string | null>(null);
	let plansGen = 0;
	let plansError = $state<string | null>(null);
	let planId = $state<string | null>(null);
	let periods = $state<FinancePeriod[]>([]);
	let periodsGen = 0;
	let periodId = $state<string | null>(null);
	let categories = $state<FinanceCategory[]>([]);
	let budget = $state<FinanceBudget | null>(null);
	let budgetLoading = $state(false);
	let budgetError = $state<string | null>(null);
	let budgetGen = 0;
	let lineAmounts = $state<Record<string, number>>({});
	let budgetNarrow = $state(false);
	let subItemAmounts = $state<Record<string, number>>({});
	let subItemLine = $state<string | null>(null);
	let subItemName = $state('');
	let subItemAmount = $state(0);
	let lineSavingIds = $state<string[]>([]);
	let subItemSavingIds = $state<string[]>([]);
	// Per-row promise chains serialize auto-saves without dropping a second
	// commit that lands while the first request is in flight.
	const lineChains: Record<string, Promise<void>> = {};
	const subItemChains: Record<string, Promise<void>> = {};
	let creatingSubItem = $state(false);
	let planBusy = $state(false);
	// Absent key = expanded: sub-item detail is visible until the user folds it.
	let collapsedLines = $state<Record<string, boolean>>({});

	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);

	const viewIcons = {
		overview: LayoutDashboard,
		budget: Wallet,
		expenses: Receipt,
		analysis: ChartPie,
		settings: Settings
	} satisfies Record<FinanceView, typeof LayoutDashboard>;

	// The dock carries four destinations; Settings lives behind the workspace
	// avatar (Workspace settings) instead of competing for an icon slot.
	const navItems = $derived(availableViews.filter((item) => item.id !== 'settings'));
	const canAddExpense = $derived(
		(selected?.permissions.expenseWrite ?? false) &&
			availableViews.some((item) => item.id === 'expenses')
	);

	function workspaceInitials(name: string): string {
		const parts = name.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return '·';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
	}

	function toggleLine(id: string) {
		collapsedLines = { ...collapsedLines, [id]: !collapsedLines[id] };
	}

	function expandLine(id: string) {
		if (!collapsedLines[id]) return;
		collapsedLines = { ...collapsedLines, [id]: false };
	}

	const selectedPlan = $derived(plans.find((plan) => plan.id === planId) ?? null);
	const selectedPeriod = $derived(periods.find((period) => period.id === periodId) ?? null);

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
		periodsError = null;
		if (!workspaceID) return;
		if (currentView !== 'budget' && currentView !== 'analysis') return;
		void loadPlans(workspaceID, gen);
	});

	async function loadPlans(workspaceID: string, gen: number) {
		plansError = null;
		try {
			const rows = await client.financePlans(workspaceID);
			if (gen !== plansGen) return;
			plans = rows;
			// A linked plan in the URL wins; otherwise keep the plan the user
			// is on. Only a vanished selection falls back to the first row, so a
			// refresh never rebinds the plan dialog to another plan mid-edit.
			const linkedPlan = page.url.searchParams.get('plan');
			const preferred = rows.some((row) => row.id === linkedPlan)
				? linkedPlan
				: rows.some((row) => row.id === planId)
					? planId
					: null;
			const chosen = preferred ?? rows[0]?.id ?? null;
			planId = chosen;
			lastPlanParam = chosen;
			if (chosen && chosen !== linkedPlan) replaceQuery({ plan: chosen, period: null });
		} catch (e) {
			if (gen !== plansGen) return;
			plansError = errorText(e);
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
		budgetLoading = false;
		if (!id) return;
		void loadBudget(id, gen);
	});

	async function loadBudget(id: string, gen: number) {
		budgetError = null;
		budgetLoading = true;
		try {
			const row = await client.financeBudget(id);
			if (gen !== budgetGen) return;
			const previous = budget;
			budget = row;
			// Derived lines always take the server amount; free-text lines keep
			// their drafts so an unrelated refresh does not clobber typing.
			lineAmounts = mergeLineAmounts(previous, row, lineAmounts);
			const subAmounts: Record<string, number> = { ...subItemAmounts };
			for (const line of row.lines) {
				for (const sub of line.subItems) {
					if (!(sub.id in subAmounts)) subAmounts[sub.id] = sub.amountMinor;
				}
			}
			for (const id of Object.keys(subAmounts)) {
				if (!row.lines.some((line) => line.subItems.some((sub) => sub.id === id)))
					delete subAmounts[id];
			}
			subItemAmounts = subAmounts;
		} catch (e) {
			if (gen !== budgetGen) return;
			budgetError = errorText(e);
		} finally {
			if (gen === budgetGen) budgetLoading = false;
		}
	}

	function saveLine(lineID: string, nextAmount?: number) {
		const amount = Math.max(0, nextAmount ?? lineAmounts[lineID] ?? 0);
		lineAmounts[lineID] = amount;
		if (!lineSavingIds.includes(lineID)) lineSavingIds = [...lineSavingIds, lineID];
		const previous = lineChains[lineID] ?? Promise.resolve();
		let next!: Promise<void>;
		next = previous
			.then(() => performLineSave(lineID, amount))
			.catch(() => undefined)
			.finally(() => {
				if (lineChains[lineID] === next) {
					delete lineChains[lineID];
					lineSavingIds = lineSavingIds.filter((id) => id !== lineID);
				}
			});
		lineChains[lineID] = next;
	}

	async function performLineSave(lineID: string, amount: number) {
		const line = budget?.lines.find((row) => row.id === lineID);
		if (!budget || !line || amount === line.amountMinor) return;
		const periodID = budget.period.id;
		try {
			await client.financeBudgetLineUpdate(lineID, amount, line.recurring, line.version);
			bumpFinanceRevision();
			await loadBudget(periodID, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				delete lineAmounts[lineID];
				lineAmounts = { ...lineAmounts };
				bumpFinanceRevision();
				await loadBudget(periodID, budgetGen);
				flash({ kind: 'danger', title: 'Line changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not save the line', description: errorText(e) });
			}
		}
	}

	async function createSubItem(lineID: string) {
		if (!periodId || creatingSubItem || !subItemName.trim()) return;
		const amount = Math.max(0, subItemAmount);
		creatingSubItem = true;
		// A new child must be visible the moment it lands, even if the row was
		// folded before the form opened.
		expandLine(lineID);
		try {
			await client.financeBudgetSubItemCreate(periodId, lineID, {
				name: subItemName.trim(),
				amountMinor: amount
			});
			bumpFinanceRevision();
			subItemName = '';
			subItemAmount = 0;
			subItemLine = null;
			await loadBudget(periodId, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				bumpFinanceRevision();
				await loadBudget(periodId, budgetGen);
				flash({ kind: 'danger', title: 'Sub-item changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not add the sub-item', description: errorText(e) });
			}
		} finally {
			creatingSubItem = false;
		}
	}

	function saveSubItem(id: string, nextAmount: number) {
		const amount = Math.max(0, nextAmount);
		subItemAmounts[id] = amount;
		if (!subItemSavingIds.includes(id)) subItemSavingIds = [...subItemSavingIds, id];
		const previous = subItemChains[id] ?? Promise.resolve();
		let next!: Promise<void>;
		next = previous
			.then(() => performSubItemSave(id, amount))
			.catch(() => undefined)
			.finally(() => {
				if (subItemChains[id] === next) {
					delete subItemChains[id];
					subItemSavingIds = subItemSavingIds.filter((row) => row !== id);
				}
			});
		subItemChains[id] = next;
	}

	async function performSubItemSave(id: string, amount: number) {
		const current = budget?.lines.flatMap((line) => line.subItems).find((sub) => sub.id === id);
		if (!periodId || !current || amount === current.amountMinor) return;
		try {
			await client.financeBudgetSubItemUpdate(id, amount, current.version);
			bumpFinanceRevision();
			await loadBudget(periodId, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				delete subItemAmounts[id];
				subItemAmounts = { ...subItemAmounts };
				bumpFinanceRevision();
				await loadBudget(periodId, budgetGen);
				flash({ kind: 'danger', title: 'Sub-item changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not save the sub-item', description: errorText(e) });
			}
		}
	}

	async function removeSubItem(id: string, version: number) {
		if (!periodId) return;
		try {
			await client.financeBudgetSubItemDelete(id, version);
			bumpFinanceRevision();
			await loadBudget(periodId, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				bumpFinanceRevision();
				await loadBudget(periodId, budgetGen);
				flash({ kind: 'danger', title: 'Sub-item changed — reloaded' });
			} else {
				flash({
					kind: 'danger',
					title: 'Could not remove the sub-item',
					description: errorText(e)
				});
			}
		}
	}

	function beginAddSubItem(line: FinanceBudgetLine) {
		subItemLine = line.id;
		subItemName = '';
		subItemAmount = line.subItems.length === 0 ? line.amountMinor : 0;
		expandLine(line.id);
	}

	async function addLine(category: FinanceCategory) {
		if (!periodId || planBusy) return;
		try {
			await client.financeBudgetLineCreate(periodId, {
				kind: 'expense',
				categoryId: category.id,
				amountMinor: 0
			});
			bumpFinanceRevision();
			await loadBudget(periodId, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				bumpFinanceRevision();
				await loadBudget(periodId, budgetGen);
				flash({ kind: 'danger', title: 'Line already exists — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not add the line', description: errorText(e) });
			}
		}
	}

	async function removeLine(lineID: string) {
		const line = budget?.lines.find((row) => row.id === lineID);
		if (!line) return;
		const periodID = budget?.period.id;
		if (!periodID) return;
		try {
			await client.financeBudgetLineDelete(lineID, line.version);
			bumpFinanceRevision();
			await loadBudget(periodID, budgetGen);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				bumpFinanceRevision();
				await loadBudget(periodID, budgetGen);
				flash({ kind: 'danger', title: 'Line changed — reloaded' });
			} else {
				flash({ kind: 'danger', title: 'Could not remove the line', description: errorText(e) });
			}
		}
	}

	async function copyLastPeriod() {
		if (!periodId || planBusy) return;
		planBusy = true;
		try {
			const result = await client.financeCopyLastPeriod(periodId);
			bumpFinanceRevision();
			await loadBudget(periodId, budgetGen);
			flash({ kind: 'ok', title: `Copied ${result.created} line(s), skipped ${result.skipped}` });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not copy the last period', description: errorText(e) });
		} finally {
			planBusy = false;
		}
	}

	$effect(() => {
		const query = window.matchMedia('(max-width: 767px)');
		const sync = () => (budgetNarrow = query.matches);
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});

	const availableCategories = $derived(
		categories.filter((category) => !budget?.lines.some((line) => line.categoryId === category.id))
	);
	const unallocatedPreview = $derived(
		(budget?.plannedIncomeMinor ?? 0) - (budget?.allocatedMinor ?? 0)
	);
</script>

<svelte:head>
	<title>Finance · mellon</title>
</svelte:head>

{#snippet allocationToggle(line: FinanceBudgetLine, folded: boolean)}
	{#if line.kind === 'expense' && (line.subItems.length > 0 || subItemLine === line.id)}
		<button
			type="button"
			class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
			aria-label={line.subItems.length === 0
				? `${folded ? 'Show' : 'Hide'} sub-item form for ${line.category?.name ?? line.kind}`
				: `${folded ? 'Show' : 'Hide'} ${line.subItems.length} sub-item${line.subItems.length === 1 ? '' : 's'} for ${line.category?.name ?? line.kind}`}
			aria-expanded={!folded}
			aria-controls={`subitems-${line.id}`}
			onclick={() => toggleLine(line.id)}
		>
			<ChevronDown
				size={14}
				class="transition-transform duration-200 ease-out motion-reduce:transition-none {folded
					? '-rotate-90'
					: ''}"
			/>
		</button>
	{/if}
{/snippet}

{#snippet allocationMoney(line: FinanceBudgetLine)}
	<span class="inline-flex items-center gap-1">
		<MoneyInput
			variant="ghost"
			autoWidth
			minWidth={80}
			currency=""
			ariaLabel={`Amount for ${line.category?.name ?? line.kind}`}
			bind:value={lineAmounts[line.id]}
			onCommit={(next) => {
				const amount = Math.max(0, next ?? 0);
				lineAmounts[line.id] = amount;
				void saveLine(line.id, amount);
			}}
			disabled={!budgetCanWrite || line.subItems.length > 0}
		/>
		{#if lineSavingIds.includes(line.id)}
			<LoaderCircle
				size={12}
				class="animate-spin text-muted-foreground"
				aria-label="Saving amount"
			/>
		{/if}
	</span>
{/snippet}

{#snippet allocationMenu(line: FinanceBudgetLine)}
	{#if budgetCanWrite}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger
				aria-label={`Actions for ${line.category?.name ?? line.kind}`}
				class="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			>
				<Ellipsis size={16} />
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-44 rounded-lg p-1">
				{#if line.kind === 'expense'}
					<DropdownMenu.Item
						class="rounded-md px-2 py-1.5 text-xs"
						onSelect={() => beginAddSubItem(line)}>Add sub-item</DropdownMenu.Item
					>
				{/if}
				<DropdownMenu.Item
					class="rounded-md px-2 py-1.5 text-xs text-danger"
					onSelect={() => void removeLine(line.id)}>Remove allocation</DropdownMenu.Item
				>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
{/snippet}

{#snippet subItemMenu(sub: FinanceBudgetSubItem)}
	{#if budgetCanWrite}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger
				aria-label={`Actions for ${sub.name}`}
				class="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			>
				<Ellipsis size={16} />
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-44 rounded-lg p-1">
				<DropdownMenu.Item
					class="rounded-md px-2 py-1.5 text-xs text-danger"
					onSelect={() => void removeSubItem(sub.id, sub.version)}
					>Remove sub-item</DropdownMenu.Item
				>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
{/snippet}

{#snippet allocationPanel(line: FinanceBudgetLine, folded: boolean)}
	{#if line.kind === 'expense'}
		<div
			id={`subitems-${line.id}`}
			class="grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none {folded
				? 'grid-rows-[0fr] opacity-0'
				: 'grid-rows-[1fr] opacity-100'}"
			aria-hidden={folded}
			inert={folded}
		>
			<div class="min-h-0 overflow-hidden">
				{#if line.subItems.length > 0 || (budgetCanWrite && subItemLine === line.id)}
					<div
						class="flex flex-col gap-2 border-t border-border/60 bg-background/60 px-3 py-2.5 transition-transform duration-200 ease-out motion-reduce:transition-none {folded
							? '-translate-y-1'
							: 'translate-y-0'}"
					>
						{#each line.subItems as sub (sub.id)}
							<div class="flex flex-wrap items-center justify-end gap-2">
								<span class="mr-auto text-[11px] text-muted-foreground">{sub.name}</span>
								<span class="inline-flex items-center gap-1">
									<MoneyInput
										variant="ghost"
										autoWidth
										minWidth={80}
										currency=""
										ariaLabel={`Amount for ${sub.name}`}
										bind:value={subItemAmounts[sub.id]}
										onCommit={(next) => {
											const amount = Math.max(0, next ?? 0);
											subItemAmounts[sub.id] = amount;
											void saveSubItem(sub.id, amount);
										}}
										disabled={!budgetCanWrite}
									/>
									{#if subItemSavingIds.includes(sub.id)}
										<LoaderCircle
											size={12}
											class="animate-spin text-muted-foreground"
											aria-label="Saving amount"
										/>
									{/if}
								</span>
								{@render subItemMenu(sub)}
							</div>
						{/each}
						{#if budgetCanWrite && subItemLine === line.id}
							<form
								class="flex flex-wrap items-end gap-2 border-t border-border pt-2"
								onsubmit={(e) => {
									e.preventDefault();
									void createSubItem(line.id);
								}}
							>
								<label class="flex flex-col gap-1 text-[10px] text-muted-foreground"
									>Sub-item<Input bind:value={subItemName} maxlength={80} class="w-36" /></label
								>
								<div class="flex flex-col gap-1">
									<span class="text-[10px] text-muted-foreground">Amount</span>
									<MoneyInput
										variant="ghost"
										autoWidth
										minWidth={80}
										currency=""
										ariaLabel="Sub-item amount"
										bind:value={subItemAmount}
										onCommit={(next) => {
											if (next !== null && next < 0) subItemAmount = 0;
										}}
									/>
								</div>
								<Button type="submit" variant="primary" size="xs" disabled={!subItemName.trim()}
									>Add sub-item</Button
								>
							</form>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
{/snippet}

<section
	class="flex scroll-pb-[calc(7rem+env(safe-area-inset-bottom))] flex-col gap-5 pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-0"
>
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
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
			<div class="flex flex-wrap items-center gap-2">
				{#if effectiveView === 'budget' || effectiveView === 'analysis'}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger
							aria-label={`Plan selector: ${selectedPlan?.name ?? 'No plans yet'}`}
							class="flex h-9 min-w-36 items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 text-xs focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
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
							{#if (planCanWrite || (selected?.permissions.budgetWrite ?? false)) && availableViews.some((item) => item.id === 'budget')}
								<DropdownMenu.Separator class="my-1" />
								{#if planCanWrite}
									<DropdownMenu.Item
										class="rounded-md px-2 py-1.5 text-xs"
										onSelect={() => {
											planDialogEdit = false;
											planDialogOpen = true;
										}}><Plus size={13} /> New plan</DropdownMenu.Item
									>
								{/if}
								{#if selectedPlan}
									<DropdownMenu.Item
										class="rounded-md px-2 py-1.5 text-xs"
										onSelect={() => {
											planDialogEdit = true;
											planDialogOpen = true;
										}}>Plan settings</DropdownMenu.Item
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
								class="flex h-9 min-w-40 items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 font-mono text-[11px] focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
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
				{#if plansError}
					<p class="max-w-56 text-[11px] text-danger">{plansError}</p>
				{/if}
				{#if selected.permissions.expenseWrite && availableViews.some((item) => item.id === 'expenses')}
					<Button variant="primary" size="xs" class="h-9 px-3" onclick={addExpense}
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

			<Select.Root
				type="single"
				items={data.workspaces.map((workspace) => ({ value: workspace.id, label: workspace.name }))}
				value={selectedId ?? undefined}
				onValueChange={(id) => {
					if (id) selectedId = id;
				}}
			>
				<Select.Trigger
					aria-label="Workspace selector"
					class="h-10 w-full justify-between rounded-md border-border bg-card px-3 text-left"
				>
					<Select.Value placeholder="Select workspace" />
				</Select.Trigger>
				<Select.Content>
					{#each data.workspaces as workspace (workspace.id)}
						<Select.Item value={workspace.id} label={workspace.name} />
					{:else}
						<div class="px-2 py-1.5 text-xs text-muted-foreground">No workspaces yet.</div>
					{/each}
				</Select.Content>
			</Select.Root>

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
					class:hidden={effectiveView !== 'settings' ||
						(!selected.permissions.workspaceRead && !selected.permissions.workspaceManage)}
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="flex flex-col gap-0.5">
							<h2 class="text-lg font-semibold tracking-tight">{selected.name}</h2>
							<p class="text-xs text-muted-foreground">
								{selected.defaultCurrency} · {selected.timezone} · your role: {selected.role}
							</p>
						</div>
						{#if selected.permissions.workspaceManage}
							<Button variant="danger" size="xs" onclick={() => (archiveOpen = true)}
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
									>{copyModeLabel(selectedPlan.budgetCopyMode)}</span
								>
							{/if}
						</div>
					</div>

					{#if periodsError}
						<p class="text-xs text-danger">{periodsError}</p>
					{/if}

					{#if selectedPlan && selectedPeriod && budget}
						<div class="flex flex-col gap-2 border-t border-border pt-3">
							<div class="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 xl:grid-cols-4">
								<StatCard
									label="Planned income"
									value={`IDR ${format(budget.plannedIncomeMinor)}`}
									tone="brand"
									help="Income expected for this period."
								/>
								<StatCard
									label="Allocated"
									value={`IDR ${format(budget.allocatedMinor)}`}
									help="Total money assigned to category allocations in this period."
								/>
								<StatCard
									label={unallocatedPreview < 0 ? 'Over-allocated' : 'Unallocated'}
									value={`IDR ${format(Math.abs(unallocatedPreview))}`}
									tone={unallocatedPreview < 0 ? 'danger' : 'default'}
									help={unallocatedPreview < 0
										? 'Allocations exceed planned income by this amount.'
										: 'Planned income not yet assigned to allocations.'}
									hint={budget.plannedIncomeMinor === 0 && unallocatedPreview < 0
										? 'No planned income is set for this period.'
										: undefined}
								/>
								<StatCard
									label="Spent"
									value={`IDR ${format(budget.spentMinor)}`}
									help="Expenses recorded in this period."
								/>
							</div>
							{#if budgetCanWrite}
								<div class="flex justify-end">
									<Button
										variant="outline"
										size="xs"
										disabled={planBusy}
										onclick={() => void copyLastPeriod()}>Copy last period</Button
									>
								</div>
							{/if}
						</div>
					{/if}

					{#if selectedPeriod}
						{#if budgetLoading}
							<p class="text-xs text-muted-foreground">Loading budget…</p>
						{:else if budgetError}
							<p class="flex flex-wrap items-center gap-2 text-xs text-danger">
								{budgetError}
								<button
									type="button"
									class="underline underline-offset-2 hover:text-foreground"
									onclick={() => periodId && void loadBudget(periodId, ++budgetGen)}>Retry</button
								>
							</p>
						{:else if !budget}
							<p class="text-xs text-muted-foreground">No budget for this period.</p>
						{:else}
							{#if budgetNarrow}
								<div class="flex flex-col gap-2">
									{#each budget.lines as line (line.id)}
										{@const folded = collapsedLines[line.id] ?? false}
										<article class="overflow-hidden rounded-lg border border-border bg-card">
											<div class="flex flex-col gap-2.5 p-3">
												<div class="flex items-center gap-2">
													{@render allocationToggle(line, folded)}
													<span class="min-w-0 flex-1 truncate text-sm font-medium"
														>{line.category?.name ?? line.kind}</span
													>
													{#if line.kind !== 'expense'}
														<span class="shrink-0 text-[10px] text-muted-foreground"
															>{line.kind}</span
														>
													{/if}
													{@render allocationMoney(line)}
													{@render allocationMenu(line)}
												</div>
											</div>
											{@render allocationPanel(line, folded)}
										</article>
									{:else}
										<p
											class="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground"
										>
											No allocations yet — add a category allocation below.
										</p>
									{/each}
								</div>
							{:else}
								<div class="rounded-lg border border-border">
									<table class="w-full table-fixed text-sm">
										<colgroup>
											<col class="w-[55%]" />
											<col class="w-[35%]" />
											<col class="w-[10%]" />
										</colgroup>
										<thead
											class="bg-background text-[10px] tracking-wide text-muted-foreground uppercase"
										>
											<tr>
												<th class="px-3 py-2 text-left font-medium">Category / Allocation</th>
												<th class="px-3 py-2 text-right font-medium">Amount</th>
												<th class="px-2 py-2"></th>
											</tr>
										</thead>
										<tbody class="divide-y divide-border">
											{#each budget.lines as line (line.id)}
												{@const folded = collapsedLines[line.id] ?? false}
												<tr>
													<td class="px-3 py-2">
														<div class="flex items-center gap-1.5">
															{@render allocationToggle(line, folded)}
															<span>{line.category?.name ?? line.kind}</span>
															{#if line.kind !== 'expense'}
																<span class="text-[10px] text-muted-foreground">{line.kind}</span>
															{/if}
														</div>
													</td>
													<td class="px-3 py-2">
														<div class="flex justify-end">{@render allocationMoney(line)}</div>
													</td>
													<td class="px-2 py-2">
														<div class="flex justify-end">{@render allocationMenu(line)}</div>
													</td>
												</tr>
												{#if line.kind === 'expense'}
													<tr>
														<td colspan="3" class="p-0">
															{@render allocationPanel(line, folded)}
														</td>
													</tr>
												{/if}
											{:else}
												<tr>
													<td colspan="3" class="px-3 py-3 text-xs text-muted-foreground">
														No allocations yet — add a category allocation below.
													</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{/if}
							{#if budgetCanWrite && availableCategories.length > 0}
								<div class="flex flex-wrap items-center gap-1.5">
									<span class="text-[11px] text-muted-foreground">Add allocation:</span>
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
					<h2 class="sr-only">Expenses</h2>
					<ExpensesList
						workspace={selected}
						revision={expenseRevision}
						onEdit={(expense) => {
							editingExpense = expense;
							expenseDialogOpen = true;
						}}
					/>
				{/if}
				{#if effectiveView === 'analysis'}
					<h2 class="sr-only">Plan analysis</h2>
					<Analysis workspace={selected} plan={selectedPlan} period={selectedPeriod} />
				{/if}
				{#if effectiveView === 'settings' && (selected.permissions.workspaceRead || selected.permissions.expenseRead)}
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

	{#if selected}
		<PlanDialog
			bind:open={planDialogOpen}
			workspace={selected}
			plan={planDialogEdit ? selectedPlan : null}
			period={selectedPeriod}
			onSaved={(saved) => {
				bumpFinanceRevision();
				if (!selected) return;
				if (saved) {
					// A plan create/rename reports the row: reload the list and
					// select it, keeping the URL and both selectors in step.
					void (async () => {
						await loadPlans(selected.id, ++plansGen);
						selectPlan(saved.id);
					})();
					return;
				}
				// In-dialog writes (planned income, categories) refresh the
				// CURRENT plan only. Reloading the plan list would reselect from
				// the URL and rebind this dialog to another plan mid-edit.
				const currentPlan = planId;
				if (!currentPlan) return;
				void (async () => {
					await loadPeriods(currentPlan, ++periodsGen);
					if (periodId) await loadBudget(periodId, ++budgetGen);
				})();
			}}
			onClose={() => (planDialogOpen = false)}
		/>
		<ExpenseDialog
			bind:open={expenseDialogOpen}
			workspace={selected}
			expense={editingExpense}
			onSaved={() => {
				expenseRevision++;
				bumpFinanceRevision();
			}}
			onClose={() => {
				expenseDialogOpen = false;
				editingExpense = null;
			}}
		/>
	{/if}

	{#if selected}
		<WorkspaceSheet
			bind:open={workspaceSheetOpen}
			workspaces={data.workspaces}
			currentId={selectedId}
			onSelect={(id) => (selectedId = id)}
			onSettings={() => setView('settings')}
			onNewWorkspace={() => (createWorkspaceOpen = true)}
			{canCreate}
		/>
		<CreateWorkspaceSheet
			bind:open={createWorkspaceOpen}
			onCreated={(workspace) => {
				selectedId = workspace.id;
				flash({ kind: 'ok', title: `Created ${workspace.name}` });
			}}
		/>
		<CreateSheet
			bind:open={createSheetOpen}
			workspace={selected.name}
			canExpense={canAddExpense}
			onExpense={addExpense}
			onLedger={() => setView('settings')}
		/>
	{/if}

	{#if selected}
		<AppTabBar
			items={navItems.map((item) => ({
				id: item.id,
				label: item.label,
				icon: viewIcons[item.id]
			}))}
			active={effectiveView ?? ''}
			onSelect={(id) => setView(id as FinanceView)}
			workspaceLabel={selected.name}
			workspaceInitials={workspaceInitials(selected.name)}
			onWorkspace={() => (workspaceSheetOpen = true)}
			fabLabel={canAddExpense ? 'Create' : undefined}
			onFab={canAddExpense ? () => (createSheetOpen = true) : undefined}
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
