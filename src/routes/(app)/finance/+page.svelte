<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ChevronDown,
		CornerDownRight,
		Ellipsis,
		LoaderCircle,
		Lock,
		Plus,
		Search,
		UserPlus,
		Wallet,
		X
	} from 'lucide-svelte';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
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
		FinancePlanAnalysis,
		FinanceRole
	} from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import Confirm from '#lib/components/Confirm.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import AccountsLedger from '#lib/components/finance/AccountsLedger.svelte';
	import ExpensesList from '#lib/components/finance/ExpensesList.svelte';
	import PlanDialog from '#lib/components/finance/PlanDialog.svelte';
	import ExpenseDialog from '#lib/components/finance/ExpenseDialog.svelte';
	import Contributions from '#lib/components/finance/Contributions.svelte';
	import Analysis from '#lib/components/finance/Analysis.svelte';
	import CreateWorkspaceSheet from '#lib/components/finance/CreateWorkspaceSheet.svelte';
	import FinanceTabs from '#lib/components/finance/FinanceTabs.svelte';
	import WorkspacePicker from '#lib/components/finance/WorkspacePicker.svelte';
	import MoneyInput from '#lib/components/finance/MoneyInput.svelte';
	import ProgressBar from '#lib/components/finance/visuals/ProgressBar.svelte';
	import { registerDockFab } from '#lib/dock-fab.svelte.ts';
	import { registerTopbarContext } from '#lib/topbar-context.svelte.ts';
	import { flash } from '#lib/flash.svelte.ts';
	import { mergeLineAmounts } from '#lib/finance/budget-drafts.ts';
	import { bumpFinanceRevision, financeRevision } from '#lib/finance/revision.svelte.ts';
	import {
		FINANCE_VIEWS,
		parseFinanceView,
		visibleFinanceViews,
		type FinanceView
	} from '#lib/finance/views.ts';
	import type { PageData } from './$types';

	// The finance app shell: a top view strip owns the six surfaces, the
	// header workspace chip opens the switcher sheet, and the page proves
	// creation, the roster and the invite flow against the real API.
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
	// The topbar names the selected workspace (`Finance / Family`, the frame's
	// crumb). The shell reads the LOAD's first workspace for the first paint
	// (the page's own selectedId default), so SSR already carries the label;
	// this registration only keeps it honest after an in-page workspace switch.
	registerTopbarContext(() => (selected ? [selected.name] : []));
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

	// The mobile FAB is the page's own Add expense action: same permission
	// gate and same sheet as the desktop header button, so there is exactly
	// one visible action per viewport (DESIGN-PORTAL §5.1).
	const canAddExpense = $derived(
		Boolean(selected?.permissions.expenseWrite) &&
			availableViews.some((item) => item.id === 'expenses')
	);
	registerDockFab(
		{ id: 'finance.add-expense', label: 'Add expense', onclick: addExpense },
		() => canAddExpense
	);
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
	let inviteRole = $state<FinanceRole>('member');
	type SentInvite = {
		id: string;
		workspaceId: string;
		username: string;
		role: FinanceRole;
		createdAt: string;
	};
	// lumen's wire lists only the caller's inbox; invites created from this
	// screen are kept here so the frame's pending rows can be resent/revoked.
	let sentInvites = $state<SentInvite[]>([]);
	const visibleSentInvites = $derived(
		sentInvites.filter((invite) => invite.workspaceId === selected?.id)
	);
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
	let createWorkspaceOpen = $state(false);
	let expenseDialogOpen = $state(false);
	let editingExpense = $state<FinanceExpense | null>(null);
	let expenseRevision = $state(0);

	// ---- Settings: workspace fields, saved as one versioned patch ----
	let wsName = $state('');
	let wsCurrency = $state('');
	let wsTimezone = $state('');
	let wsBusy = $state(false);
	let wsError = $state<string | null>(null);
	let wsSaved = $state(false);
	let wsSeedKey = '';

	const wsDirty = $derived(
		Boolean(selected) &&
			(wsName.trim() !== selected!.name ||
				wsCurrency.trim().toUpperCase() !== selected!.defaultCurrency ||
				wsTimezone.trim() !== selected!.timezone)
	);

	$effect(() => {
		if (!selected) return;
		const key = `${selected.id}:${selected.version}`;
		if (key === wsSeedKey) return;
		wsSeedKey = key;
		wsName = selected.name;
		wsCurrency = selected.defaultCurrency;
		wsTimezone = selected.timezone;
		wsError = null;
		wsSaved = false;
	});

	async function saveWorkspace() {
		if (!selected || wsBusy || !wsDirty) return;
		const name = wsName.trim();
		const currency = wsCurrency.trim().toUpperCase();
		const timezone = wsTimezone.trim();
		if (!name) {
			wsError = 'A workspace needs a name.';
			return;
		}
		if (!currency) {
			wsError = 'A workspace needs a currency.';
			return;
		}
		if (!timezone) {
			wsError = 'A workspace needs a timezone.';
			return;
		}
		wsBusy = true;
		wsError = null;
		wsSaved = false;
		try {
			await client.financeWorkspaceUpdate(
				selected.id,
				{ name, defaultCurrency: currency, timezone },
				selected.version
			);
			await invalidateAll();
			wsSaved = true;
			flash({ kind: 'ok', title: 'Workspace saved' });
		} catch (e) {
			wsError = errorText(e);
			if (e instanceof ApiError && e.status === 409) await invalidateAll();
		} finally {
			wsBusy = false;
		}
	}

	function resetWorkspaceDraft() {
		if (!selected) return;
		wsName = selected.name;
		wsCurrency = selected.defaultCurrency;
		wsTimezone = selected.timezone;
		wsError = null;
		wsSaved = false;
	}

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
		const handle = inviteUsername.trim();
		const username = handle.replace(/^@/, '');
		const role = inviteRole;
		try {
			const created = await client.financeInviteCreate(selected.id, handle, role);
			sentInvites = [
				{
					id: created.id,
					workspaceId: selected.id,
					username,
					role,
					createdAt: created.createdAt
				},
				...sentInvites.filter((invite) => invite.id !== created.id)
			];
			inviteUsername = '';
			inviteRole = 'member';
			closePeople();
			peopleError = null;
			flash({ kind: 'ok', title: 'Invitation sent' });
		} catch (e) {
			inviteError = errorText(e);
		} finally {
			inviteBusy = false;
		}
	}

	async function resendSentInvite(invite: SentInvite) {
		if (!selected || inviteBusy) return;
		inviteBusy = true;
		inviteError = null;
		try {
			const created = await client.financeInviteCreate(
				selected.id,
				`@${invite.username}`,
				invite.role
			);
			sentInvites = sentInvites.map((row) =>
				row.id === invite.id ? { ...row, id: created.id, createdAt: created.createdAt } : row
			);
			flash({ kind: 'ok', title: 'Invitation resent' });
		} catch (e) {
			inviteError = errorText(e);
		} finally {
			inviteBusy = false;
		}
	}

	async function revokeSentInvite(invite: SentInvite) {
		if (!selected || inviteBusy) return;
		inviteBusy = true;
		inviteError = null;
		try {
			await client.financeInviteRevoke(selected.id, invite.id);
			sentInvites = sentInvites.filter((row) => row.id !== invite.id);
			flash({ kind: 'ok', title: 'Invitation revoked' });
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
	// Settings lists plans but must not bind the Budget/Analysis selector or
	// rewrite ?plan= while the reader is on another surface.
	let settingsPlans = $state<FinancePlan[]>([]);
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
	// Category groups fold the same way; absent = expanded (the frame's default).
	let collapsedGroups = $state<Record<string, boolean>>({});
	let budgetTab = $state<'allocation' | 'contributions'>('allocation');
	let budgetQuery = $state('');
	let addingLine = $state(false);
	// The plan analysis row is the only read that carries spent-per-category.
	// It feeds the Actual/Left/Progress columns without inventing line-level
	// money the API does not expose.
	let budgetAnalysis = $state<FinancePlanAnalysis | null>(null);
	let budgetAnalysisError = $state<string | null>(null);
	let budgetAnalysisGen = 0;

	const format = (minor: number) => new Intl.NumberFormat('id-ID').format(minor);

	function toggleLine(id: string) {
		collapsedLines = { ...collapsedLines, [id]: !collapsedLines[id] };
	}

	function toggleGroup(key: string) {
		collapsedGroups = { ...collapsedGroups, [key]: !collapsedGroups[key] };
	}

	function groupDomId(key: string): string {
		return `budget-group-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
	}

	function expandLine(id: string) {
		if (!collapsedLines[id]) return;
		collapsedLines = { ...collapsedLines, [id]: false };
	}

	const selectedPlan = $derived(plans.find((plan) => plan.id === planId) ?? null);
	const selectedPeriod = $derived(periods.find((period) => period.id === periodId) ?? null);

	// The header month is workspace-level and must not depend on which surface
	// is open. The overview read is the existing source for that month (the
	// same one the Overview cards use), so fetch it whenever the workspace
	// changes instead of borrowing the Budget/Analysis period state.
	let headerMonth = $state<string | null>(null);
	let headerMonthGen = 0;
	$effect(() => {
		const workspaceID = selectedId;
		const gen = ++headerMonthGen;
		headerMonth = null;
		if (!workspaceID) return;
		void client
			.financeOverview(workspaceID)
			.then((overview) => {
				if (gen !== headerMonthGen) return;
				headerMonth = overview.month;
			})
			.catch(() => {
				if (gen !== headerMonthGen) return;
				headerMonth = null;
			});
	});

	// A selected period wins on Budget/Analysis; every other view falls back to
	// the workspace's current month. Both values are server data, and an
	// unavailable month stays omitted rather than being guessed.
	function monthLabel(value: string | null | undefined): string | null {
		if (!value) return null;
		const [year, month] = value.split('-').map(Number);
		if (!year || !month) return null;
		return new Intl.DateTimeFormat('en', {
			month: 'short',
			year: 'numeric',
			timeZone: 'UTC'
		}).format(new Date(Date.UTC(year, month - 1, 1)));
	}
	const periodLabel = $derived(monthLabel(selectedPeriod?.startsOn ?? headerMonth));
	const subtitleParts = $derived(
		[selected?.name, periodLabel, selected?.defaultCurrency ?? data.meta.defaultCurrency].filter(
			(part): part is string => Boolean(part)
		)
	);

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

	$effect(() => {
		// Every successful finance mutation bumps this epoch. Reading it here
		// is what makes Actual/Total repaint after a same-view expense save.
		financeRevision();
		const planID = planId;
		const periodID = periodId;
		const visible = effectiveView === 'budget';
		const gen = ++budgetAnalysisGen;
		budgetAnalysis = null;
		budgetAnalysisError = null;
		if (!visible || !planID || !periodID) return;
		void client
			.financePlanAnalysis(planID, periodID)
			.then((analysis) => {
				if (gen !== budgetAnalysisGen) return;
				budgetAnalysis = analysis;
			})
			.catch((e) => {
				if (gen !== budgetAnalysisGen) return;
				budgetAnalysisError = errorText(e);
			});
	});

	$effect(() => {
		const workspaceID = selectedId;
		const visible = effectiveView === 'settings';
		settingsPlans = [];
		if (!visible || !workspaceID) return;
		void client
			.financePlans(workspaceID)
			.then((rows) => {
				settingsPlans = rows;
			})
			.catch(() => {
				settingsPlans = [];
			});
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

	interface BudgetGroup {
		key: string;
		label: string;
		lines: FinanceBudgetLine[];
		planned: number;
		spent: number | null;
	}

	const budgetGroups = $derived.by<BudgetGroup[]>(() => {
		if (!budget) return [];
		const needle = budgetQuery.trim().toLowerCase();
		const spendByCategory: Record<string, number> = {};
		for (const row of budgetAnalysis?.categories ?? []) {
			spendByCategory[row.categoryId] = row.spentMinor;
		}
		const groups: Record<string, BudgetGroup> = {};
		for (const line of budget.lines) {
			const label = line.category?.name ?? line.kind.replace('_', ' ');
			if (
				needle &&
				!label.toLowerCase().includes(needle) &&
				!line.subItems.some((sub) => sub.name.toLowerCase().includes(needle))
			)
				continue;
			const key = line.categoryId ?? `line:${line.id}`;
			let group = groups[key];
			if (!group) {
				group = {
					key,
					label,
					lines: [],
					planned: 0,
					spent: line.categoryId && budgetAnalysis ? (spendByCategory[line.categoryId] ?? 0) : null
				};
				groups[key] = group;
			}
			group.lines.push(line);
			group.planned += line.amountMinor;
		}
		return Object.values(groups);
	});

	const budgetFiltered = $derived(budgetQuery.trim().length > 0);
	const budgetTotal = $derived(budgetGroups.reduce((sum, group) => sum + group.planned, 0));
	const budgetLineCount = $derived(
		budgetGroups.reduce((sum, group) => sum + group.lines.length, 0)
	);
	const budgetSubItemCount = $derived(
		budgetGroups.reduce(
			(sum, group) => sum + group.lines.reduce((n, line) => n + line.subItems.length, 0),
			0
		)
	);
	const budgetSpendKnown = $derived(budgetAnalysis !== null);
	// Filtered totals keep the same scope as the filtered planned total; the
	// unfiltered total is the period's own spent figure. While the analysis
	// request is pending or failed the value stays unknown, never zero.
	const budgetSpentTotal = $derived(
		!budgetSpendKnown
			? null
			: budgetFiltered
				? budgetGroups.reduce((sum, group) => sum + (group.spent ?? 0), 0)
				: budgetAnalysis!.accrual.spentMinor
	);
	const budgetLeftTotal = $derived(
		budgetSpentTotal === null ? null : budgetTotal - budgetSpentTotal
	);
	const budgetPct = (spent: number | null, planned: number) => {
		if (spent === null) return null;
		if (planned <= 0) return spent > 0 ? 100 : 0;
		return Math.round((spent / planned) * 100);
	};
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

{#snippet allocationMoney(line: FinanceBudgetLine, compact: boolean)}
	<span
		class="inline-flex items-center justify-end gap-1 {compact
			? 'w-[38%] max-w-40 shrink-0'
			: 'w-full'}"
	>
		<MoneyInput
			variant="cell"
			currency=""
			class="w-full"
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

{#snippet allocationPanel(line: FinanceBudgetLine, folded: boolean, compact: boolean)}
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
						class="transition-transform duration-200 ease-out motion-reduce:transition-none {folded
							? '-translate-y-1'
							: 'translate-y-0'}"
					>
						{#each line.subItems as sub (sub.id)}
							<div
								data-budget-subitem
								class="border-b border-border/60 px-3 py-2 pl-10 {compact
									? 'flex flex-wrap items-center gap-2'
									: 'grid grid-cols-2 items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_110px_110px_110px_minmax(150px,180px)_32px] lg:gap-3 lg:pl-16'}"
							>
								<div
									class="{compact
										? 'min-w-0 flex-1'
										: 'col-span-2'} flex min-w-0 items-center gap-1.5 lg:col-span-1"
								>
									<CornerDownRight
										size={12}
										class="shrink-0 text-muted-foreground/60"
										aria-hidden="true"
									/>
									<span class="truncate text-xs">{sub.name}</span>
								</div>
								<div
									class="flex min-w-0 shrink-0 items-center gap-2 {compact
										? 'w-[38%] max-w-40'
										: 'justify-between'} lg:justify-end"
								>
									{#if !compact}
										<span class="text-[10px] text-muted-foreground lg:hidden">Planned</span>
									{/if}
									<span
										class="inline-flex min-w-0 items-center gap-1 {compact
											? 'flex-1'
											: ''} lg:w-full"
									>
										<MoneyInput
											variant="cell"
											currency=""
											class="w-full"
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
								</div>
								{#if !compact}
									<div class="hidden items-center justify-between gap-2 lg:flex lg:justify-end">
										<span class="text-[10px] text-muted-foreground lg:hidden">Actual</span>
										<span class="font-mono text-xs text-muted-foreground">—</span>
									</div>
									<div class="hidden items-center justify-between gap-2 lg:flex lg:justify-end">
										<span class="text-[10px] text-muted-foreground lg:hidden">Left</span>
										<span class="font-mono text-xs text-muted-foreground">—</span>
									</div>
									<div class="hidden items-center justify-between gap-2 lg:flex lg:justify-start">
										<span class="text-[10px] text-muted-foreground lg:hidden">Progress</span>
										<span class="text-[10px] text-muted-foreground">—</span>
									</div>
								{/if}
								<div class="flex justify-end lg:col-span-1">
									{@render subItemMenu(sub)}
								</div>
							</div>
						{/each}
						{#if budgetCanWrite && subItemLine === line.id}
							<form
								class="flex flex-wrap items-end gap-2 border-b border-border/60 px-3 py-2 pl-10"
								onsubmit={(e) => {
									e.preventDefault();
									void createSubItem(line.id);
								}}
							>
								<label class="flex flex-col gap-1 text-[10px] text-muted-foreground"
									>Sub-item<Input bind:value={subItemName} maxlength={80} class="h-8 w-40" /></label
								>
								<div class="flex flex-col gap-1">
									<span class="text-[10px] text-muted-foreground">Amount</span>
									<MoneyInput
										variant="cell"
										currency=""
										class="w-28"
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

{#snippet workspaceVisibility()}
	<span class="text-[10px] text-muted-foreground">Visible to every member</span>
{/snippet}

{#snippet membersRoleCaptions()}
	<span class="font-mono text-[10px] text-muted-foreground">admin · member</span>
{/snippet}

<section class="flex min-w-0 flex-col gap-4">
	<header class="flex flex-col gap-3">
		<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
			<div class="flex min-w-0 flex-col gap-1">
				<h1 class="text-xl leading-7 font-semibold tracking-tight lg:text-2xl lg:leading-[34px]">
					<span class="lg:hidden">{viewTitle}</span>
					<span class="hidden lg:inline">Finance</span>
				</h1>
				{#if subtitleParts.length > 0}
					<p
						class="flex flex-wrap items-center gap-x-1.5 text-xs leading-relaxed text-muted-foreground"
					>
						{#each subtitleParts as part, index (index)}
							{#if index > 0}<span aria-hidden="true">·</span>{/if}
							<span class="min-w-0 truncate">{part}</span>
						{/each}
					</p>
				{/if}
			</div>
			{#if selected}
				<div class="flex flex-wrap items-center gap-2">
					<WorkspacePicker
						workspaces={data.workspaces}
						currentId={selectedId}
						onSelect={(id) => (selectedId = id)}
						onSettings={() => setView('settings')}
						onNewWorkspace={() => (createWorkspaceOpen = true)}
						{canCreate}
					/>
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
					{#if effectiveView === 'budget'}
						{#if budgetCanWrite && selectedPeriod}
							<Button
								variant="quiet"
								class="h-9 gap-1.5 px-3"
								disabled={planBusy}
								onclick={() => void copyLastPeriod()}>Copy last period</Button
							>
						{/if}
						{#if planCanWrite && selectedPlan}
							<Button
								variant="quiet"
								class="h-9 gap-1.5 px-3"
								onclick={() => {
									planDialogEdit = true;
									planDialogOpen = true;
								}}><Plus size={14} /> Add category</Button
							>
						{/if}
					{/if}
					{#if canAddExpense}
						<Button
							variant="primary"
							size="mobile"
							class="h-9 px-3 max-lg:hidden"
							onclick={addExpense}><Plus size={14} /> Add expense</Button
						>
					{/if}
				</div>
			{/if}
		</div>
		{#if selected}
			<FinanceTabs items={availableViews} active={effectiveView} onSelect={setView} />
		{/if}
	</header>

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
				class="grid gap-4 xl:grid-cols-[minmax(0,2.6fr)_minmax(0,1fr)]"
				class:hidden={effectiveView !== 'settings' ||
					(!selected.permissions.workspaceRead && !selected.permissions.workspaceManage)}
			>
				<div class="flex min-w-0 flex-col gap-4">
					<SectionCard title="Workspace" actions={workspaceVisibility}>
						<form
							class="flex flex-col gap-3"
							onsubmit={(e) => {
								e.preventDefault();
								void saveWorkspace();
							}}
						>
							<div class="grid gap-3 md:grid-cols-[minmax(0,2.4fr)_minmax(0,0.75fr)_minmax(0,1fr)]">
								<label class="flex min-w-0 flex-col gap-1.5">
									<span
										class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
										>Name</span
									>
									<Input
										bind:value={wsName}
										maxlength={80}
										autocomplete="off"
										disabled={!selected.permissions.workspaceManage || wsBusy}
									/>
								</label>
								<label class="flex min-w-0 flex-col gap-1.5">
									<span
										class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
										>Currency</span
									>
									<Input
										bind:value={wsCurrency}
										maxlength={3}
										autocomplete="off"
										class="font-mono uppercase"
										disabled={!selected.permissions.workspaceManage || wsBusy}
									/>
								</label>
								<label class="flex min-w-0 flex-col gap-1.5">
									<span
										class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
										>Timezone</span
									>
									<Input
										bind:value={wsTimezone}
										autocomplete="off"
										class="font-mono"
										disabled={!selected.permissions.workspaceManage || wsBusy}
									/>
								</label>
							</div>
							{#if wsError}
								<p class="text-xs text-danger" role="alert">{wsError}</p>
							{:else if wsSaved}
								<p class="text-xs text-muted-foreground" aria-live="polite">saved</p>
							{/if}
							<div class="flex flex-wrap items-center gap-2">
								{#if selected.permissions.workspaceManage}
									<Button
										type="submit"
										variant="primary"
										class="h-9 rounded-lg px-4"
										disabled={wsBusy || !wsDirty}>{wsBusy ? 'Saving…' : 'Save workspace'}</Button
									>
									<Button
										type="button"
										variant="quiet"
										class="h-9 rounded-lg px-4"
										disabled={wsBusy || !wsDirty}
										onclick={resetWorkspaceDraft}>Cancel</Button
									>
								{:else}
									<p class="text-[11px] text-muted-foreground">
										Changing the workspace needs
										<code class="font-mono">finance:workspace.manage</code>.
									</p>
								{/if}
								<span class="ml-auto text-[11px] text-muted-foreground">
									your role: {selected.role}
								</span>
							</div>
						</form>
					</SectionCard>

					<SectionCard
						title="Members"
						description={`${members.length} ${members.length === 1 ? 'person' : 'people'} · roles decide what each member can change`}
						actions={membersRoleCaptions}
					>
						<div class="flex flex-col gap-3">
							{#if membersLoading}
								<p class="text-xs text-muted-foreground">Loading the roster…</p>
							{:else if membersError}
								<p class="text-xs text-danger">{membersError}</p>
							{:else}
								<ul class="divide-y divide-border">
									{#each members as member (member.userId)}
										<li class="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
											<div class="flex min-w-0 items-center gap-2">
												<span
													class="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[10px] font-semibold"
													aria-hidden="true"
												>
													{(member.name || member.username || '?').slice(0, 2).toUpperCase()}
												</span>
												<span class="flex min-w-0 flex-col">
													<span class="flex items-center gap-1.5">
														<span class="truncate text-sm"
															>{member.name || member.username || member.userId}</span
														>
														{#if member.userId === me}
															<span
																class="rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-medium"
																>you</span
															>
														{/if}
													</span>
													<span class="text-[11px] text-muted-foreground"
														>@{member.username || 'unknown'}</span
													>
												</span>
											</div>
											<div class="flex items-center gap-1">
												{#if selected.permissions.workspaceManage && !(member.role === 'admin' && adminCount <= 1)}
													<Select.Root
														type="single"
														items={[
															{ value: 'admin', label: 'Admin' },
															{ value: 'member', label: 'Member' }
														]}
														value={member.role}
														disabled={roleBusyId === member.userId}
														onValueChange={(next) => {
															if (next && next !== member.role)
																void setRole(member, next as FinanceRole);
														}}
													>
														<Select.Trigger
															aria-label={`Role for ${member.name || member.username}`}
															class="h-8 w-24 justify-between rounded-md text-xs"
														>
															<Select.Value />
														</Select.Trigger>
														<Select.Content>
															<Select.Item value="admin" label="Admin" />
															<Select.Item value="member" label="Member" />
														</Select.Content>
													</Select.Root>
												{:else if member.role === 'admin'}
													<span
														class="inline-flex h-8 w-24 items-center justify-between rounded-md border border-border bg-card px-2 text-xs"
														aria-label={`Role for ${member.name || member.username}: Admin`}
													>
														Admin
														<Lock size={12} class="text-muted-foreground" aria-hidden="true" />
													</span>
												{:else}
													<StatusBadge label="Member" tone="neutral" />
												{/if}
												{#if selected.permissions.workspaceManage}
													<DropdownMenu.Root>
														<DropdownMenu.Trigger
															aria-label={`Actions for ${member.name || member.username}`}
															class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
														>
															<Ellipsis size={15} />
														</DropdownMenu.Trigger>
														<DropdownMenu.Content align="end" class="w-56 rounded-lg p-1">
															{#if member.role === 'admin' && adminCount <= 1}
																<DropdownMenu.Item
																	disabled
																	class="rounded-md px-2 py-1.5 text-xs text-danger"
																	>Remove member</DropdownMenu.Item
																>
																<p
																	class="px-2 pb-1 text-[10px] leading-relaxed text-muted-foreground"
																>
																	A workspace needs at least one admin.
																</p>
															{:else}
																<DropdownMenu.Item
																	class="rounded-md px-2 py-1.5 text-xs text-danger"
																	onSelect={() => (removeTarget = member)}
																	>Remove member</DropdownMenu.Item
																>
															{/if}
														</DropdownMenu.Content>
													</DropdownMenu.Root>
												{/if}
											</div>
										</li>
									{/each}
								</ul>
							{/if}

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
									class="flex flex-col gap-1.5 border-t border-border pt-3"
									onsubmit={(e) => {
										e.preventDefault();
										void invite();
									}}
								>
									<label
										class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
										for="invite-user">Invite by username</label
									>
									<div class="flex flex-wrap items-start gap-2">
										<div
											class="relative min-w-0 flex-1"
											onfocusout={(e) => {
												const next = e.relatedTarget as Node | null;
												if (!(e.currentTarget as HTMLElement).contains(next)) closePeople();
											}}
										>
											<Input
												id="invite-user"
												bind:value={inviteUsername}
												placeholder="@ type a username"
												autocomplete="off"
												class="h-9 w-full"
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
																<span class="text-[11px] text-muted-foreground"
																	>@{person.username}</span
																>
															</button>
														{/each}
													{/if}
												</div>
											{/if}
										</div>
										<Select.Root
											type="single"
											items={[
												{ value: 'admin', label: 'Admin' },
												{ value: 'member', label: 'Member' }
											]}
											value={inviteRole}
											disabled={inviteBusy}
											onValueChange={(next) => {
												if (next) inviteRole = next as FinanceRole;
											}}
										>
											<Select.Trigger
												aria-label="Invite role"
												class="h-9 w-28 justify-between rounded-md text-xs"
											>
												<Select.Value />
											</Select.Trigger>
											<Select.Content>
												<Select.Item value="admin" label="Admin" />
												<Select.Item value="member" label="Member" />
											</Select.Content>
										</Select.Root>
										<Button
											type="submit"
											variant="primary"
											class="h-9 rounded-lg px-4"
											disabled={inviteBusy || !inviteUsername.trim()}
										>
											{inviteBusy ? 'Sending…' : 'Send invite'}
										</Button>
									</div>
									{#if inviteError}
										<p class="text-xs text-danger" role="alert">{inviteError}</p>
									{/if}
									<p class="text-[10px] text-muted-foreground">
										The invite is pending until it is accepted.
									</p>
									{#if visibleSentInvites.length > 0}
										<div class="mt-1 flex flex-col gap-1.5">
											{#each visibleSentInvites as invite (invite.id)}
												<div
													class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-1.5"
												>
													<span class="flex min-w-0 items-center gap-1.5 text-xs">
														<span
															class="size-1.5 shrink-0 rounded-full bg-accent-amber"
															aria-hidden="true"
														></span>
														<span class="truncate">
															<span class="font-mono">@{invite.username}</span>
															· {invite.role === 'admin' ? 'Admin' : 'Member'}
															· invite sent {new Date(invite.createdAt).toLocaleDateString(
																undefined,
																{ day: 'numeric', month: 'short' }
															)}
														</span>
													</span>
													<span class="flex shrink-0 items-center gap-2">
														<button
															type="button"
															class="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40"
															disabled={inviteBusy}
															onclick={() => void resendSentInvite(invite)}
														>
															Resend
														</button>
														<button
															type="button"
															class="text-[11px] text-muted-foreground underline-offset-2 hover:text-danger hover:underline disabled:opacity-40"
															disabled={inviteBusy}
															onclick={() => void revokeSentInvite(invite)}
														>
															Revoke
														</button>
													</span>
												</div>
											{/each}
											<p class="text-[10px] text-muted-foreground">
												Lumen lists only your inbox, so this shows invites sent from this screen in
												this session.
											</p>
										</div>
									{/if}
								</form>
							{/if}
						</div>
					</SectionCard>
				</div>

				<aside class="flex min-w-0 flex-col gap-4">
					<SectionCard title="Roles">
						<dl class="flex flex-col gap-3 text-xs">
							<div>
								<dt class="font-medium text-foreground">Admin</dt>
								<dd class="text-muted-foreground">
									Members, plans, workspace settings and archive.
								</dd>
							</div>
							<div>
								<dt class="font-medium text-foreground">Member</dt>
								<dd class="text-muted-foreground">
									Expenses, budgets, allocations and accounts, within their scopes.
								</dd>
							</div>
						</dl>
					</SectionCard>

					<SectionCard title="Plans">
						{#if settingsPlans.length === 0}
							<p class="text-xs text-muted-foreground">No plans yet.</p>
						{:else}
							<ul class="divide-y divide-border">
								{#each settingsPlans as plan (plan.id)}
									<li class="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
										<span class="truncate text-sm">{plan.name}</span>
										<span class="font-mono text-[10px] text-muted-foreground">{plan.status}</span>
									</li>
								{/each}
							</ul>
						{/if}
					</SectionCard>

					<SectionCard title="Archive this workspace" class="border-danger/40">
						{#if selected.permissions.workspaceManage}
							<p class="text-xs leading-relaxed text-muted-foreground">
								It leaves every member's picker. Expenses and plans stay readable in history.
								Nothing is deleted.
							</p>
							<Button
								variant="danger"
								class="mt-3 h-10 w-full rounded-lg bg-card"
								onclick={() => (archiveOpen = true)}>Archive this workspace</Button
							>
						{:else}
							<p class="text-xs leading-relaxed text-muted-foreground">
								Archiving needs <code class="font-mono">finance:workspace.manage</code>.
							</p>
						{/if}
					</SectionCard>
				</aside>
			</div>

			<div class="flex min-w-0 flex-col gap-3" class:hidden={effectiveView !== 'budget'}>
				<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<div
						role="tablist"
						aria-label="Budget surfaces"
						class="inline-flex items-center gap-1 rounded-lg bg-muted p-0.5"
					>
						<button
							type="button"
							role="tab"
							aria-selected={budgetTab === 'allocation'}
							class="h-8 rounded-md px-3 text-xs font-medium transition-colors motion-reduce:transition-none {budgetTab ===
							'allocation'
								? 'bg-card text-foreground shadow-sm'
								: 'text-muted-foreground hover:text-foreground'}"
							onclick={() => (budgetTab = 'allocation')}>Allocation</button
						>
						<button
							type="button"
							role="tab"
							aria-selected={budgetTab === 'contributions'}
							class="h-8 rounded-md px-3 text-xs font-medium transition-colors motion-reduce:transition-none {budgetTab ===
							'contributions'
								? 'bg-card text-foreground shadow-sm'
								: 'text-muted-foreground hover:text-foreground'}"
							onclick={() => (budgetTab = 'contributions')}>Contributions</button
						>
					</div>

					{#if selectedPlan && selectedPeriod && budget}
						<div class="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
							<span>
								Funded by
								<strong class="font-mono font-medium text-foreground"
									>{format(budget.fundedMinor)}</strong
								>
								of <span class="font-mono">{format(budget.savingsExpectedMinor)}</span>
							</span>
							<div class="h-1.5 w-32 overflow-hidden rounded-full bg-border" aria-hidden="true">
								<div
									class="h-full rounded-sm bg-brand"
									style={`width: ${
										budget.savingsExpectedMinor > 0
											? Math.min(
													100,
													Math.round((budget.fundedMinor / budget.savingsExpectedMinor) * 100)
												)
											: 0
									}%`}
								></div>
							</div>
							{#if selected.permissions.contributionRead}
								<button
									type="button"
									class="text-brand underline-offset-2 hover:underline"
									onclick={() => (budgetTab = 'contributions')}>Review contributions</button
								>
							{/if}
						</div>
					{/if}
				</div>

				<div class="flex min-w-0 flex-col gap-3" class:hidden={budgetTab !== 'allocation'}>
					{#if periodsError}
						<p class="text-xs text-danger">{periodsError}</p>
					{/if}

					{#if selectedPlan && selectedPeriod && budget}
						<div
							data-budget-filter
							class="flex max-w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-x-4"
						>
							<p class="min-w-0 text-xs break-words sm:mr-auto">
								<span class="text-muted-foreground">Unallocated</span>
								<strong
									class="ml-1.5 font-mono font-medium {unallocatedPreview < 0
										? 'text-danger'
										: 'text-foreground'}">{format(Math.abs(unallocatedPreview))}</strong
								>
								<span class="ml-1 text-muted-foreground"
									>of {format(budget.plannedIncomeMinor)} planned income</span
								>
								{#if unallocatedPreview < 0}
									<span class="ml-1 text-[10px] text-danger">over-allocated</span>
								{/if}
							</p>
							<div class="relative w-full max-w-full min-w-0 sm:w-auto sm:max-w-64 sm:flex-1">
								<Search
									size={13}
									class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
									aria-hidden="true"
								/>
								<Input
									bind:value={budgetQuery}
									placeholder="Find a category or line"
									aria-label="Find a category or line"
									class="h-9 w-full min-w-0 rounded-lg pr-7 pl-7 text-xs"
								/>
								{#if budgetQuery}
									<button
										type="button"
										class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
										aria-label="Clear the budget search"
										onclick={() => (budgetQuery = '')}><X size={12} /></button
									>
								{/if}
							</div>
							<p class="min-w-0 font-mono text-[11px] break-words text-muted-foreground">
								{format(budget.allocatedMinor)} planned ·
								{#if budgetAnalysisError}
									spending unavailable
								{:else if budgetAnalysis}
									{format(budgetAnalysis.accrual.spentMinor)} spent
								{:else}
									reading spending…
								{/if}
							</p>
						</div>
					{/if}

					{#if budgetAnalysisError}
						<p class="text-[11px] text-muted-foreground">
							Category spending unavailable · {budgetAnalysisError}
						</p>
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
									{#each budgetGroups as group (group.key)}
										<article class="overflow-hidden rounded-lg border border-border bg-card">
											<header
												class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/60 px-3 py-2"
											>
												<span class="flex min-w-0 items-center gap-2">
													<span class="truncate text-sm font-medium">{group.label}</span>
													<span class="text-[10px] text-muted-foreground"
														>{group.lines.length} line{group.lines.length === 1 ? '' : 's'}</span
													>
												</span>
												<span class="text-right font-mono text-xs">{format(group.planned)}</span>
											</header>
											{#if group.spent !== null}
												<div class="flex items-center gap-2 border-b border-border px-3 py-2">
													<ProgressBar
														value={budgetPct(group.spent, group.planned) ?? 0}
														label={`${group.label} spend: ${budgetPct(group.spent, group.planned)}%`}
														tone={(budgetPct(group.spent, group.planned) ?? 0) > 100
															? 'danger'
															: 'brand'}
													/>
													<span class="shrink-0 font-mono text-[10px] text-muted-foreground"
														>{format(group.spent)} spent</span
													>
												</div>
											{/if}
											{#each group.lines as line (line.id)}
												{@const folded = collapsedLines[line.id] ?? false}
												<div
													data-budget-phone-line
													class="flex flex-col gap-1.5 border-b border-border px-3 py-2.5 last:border-b-0"
												>
													<div class="flex min-w-0 items-center gap-2">
														{@render allocationToggle(line, folded)}
														<span class="min-w-0 flex-1 truncate text-sm"
															>{line.category?.name ?? line.kind.replace('_', ' ')}</span
														>
														{#if line.kind !== 'expense'}
															<span class="shrink-0 text-[10px] text-muted-foreground"
																>{line.kind.replace('_', ' ')}</span
															>
														{/if}
														{@render allocationMoney(line, true)}
														{@render allocationMenu(line)}
													</div>
													{@render allocationPanel(line, folded, true)}
												</div>
											{/each}
										</article>
									{:else}
										<p
											class="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground"
										>
											{#if budgetQuery}
												No category or line matches “{budgetQuery.trim()}”.
											{:else}
												No allocations yet — add a category allocation below.
											{/if}
										</p>
									{/each}
								</div>
								<div
									class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
								>
									{#if budgetCanWrite}
										<button
											type="button"
											class="inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
											aria-expanded={addingLine}
											onclick={() => (addingLine = !addingLine)}
										>
											<Plus size={14} aria-hidden="true" /> Add budget line
										</button>
									{/if}
									<span class="text-[10px] text-muted-foreground">
										Amounts save on commit · Tab moves down the column
									</span>
								</div>
								{#if addingLine && budgetCanWrite}
									<div
										class="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2"
									>
										{#if availableCategories.length === 0}
											<p class="text-[11px] text-muted-foreground">
												Every category already has a line in this period.
											</p>
										{:else}
											{#each availableCategories as category (category.id)}
												<button
													type="button"
													class="rounded-md border border-border px-2 py-1 text-[11px] hover:bg-accent"
													onclick={() => void addLine(category)}
												>
													+ {category.name}
												</button>
											{/each}
										{/if}
									</div>
								{/if}
							{:else}
								<div
									data-budget-table
									class="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
								>
									<div
										class="hidden min-h-10 items-center gap-3 border-b border-border bg-muted/40 px-3 text-[10px] font-medium tracking-wide text-muted-foreground uppercase lg:grid lg:grid-cols-[minmax(0,1fr)_110px_110px_110px_minmax(150px,180px)_32px]"
									>
										<span class="flex min-w-0 items-center gap-2">
											<span>Category</span>
											<span class="font-mono text-[9px] font-normal tracking-normal normal-case"
												>{budgetGroups.length} categories · {budgetLineCount} lines ·
												{budgetSubItemCount} sub-items</span
											>
										</span>
										<span class="text-right">Planned</span>
										<span class="text-right">Actual</span>
										<span class="text-right">Left</span>
										<span>Progress</span>
										<span class="sr-only">Actions</span>
									</div>

									{#each budgetGroups as group (group.key)}
										{@const pct = budgetPct(group.spent, group.planned)}
										{@const left = group.spent === null ? null : group.planned - group.spent}
										{@const groupFolded = collapsedGroups[group.key] ?? false}
										<div
											data-budget-group
											class="grid grid-cols-2 items-center gap-x-4 gap-y-1 border-b border-border bg-muted/50 px-3 py-2 lg:grid-cols-[minmax(0,1fr)_110px_110px_110px_minmax(150px,180px)_32px] lg:gap-3"
										>
											<div class="col-span-2 flex min-w-0 items-center gap-1.5 lg:col-span-1">
												<button
													type="button"
													class="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:transition-none"
													aria-label={`${groupFolded ? 'Show' : 'Hide'} ${group.lines.length} line${group.lines.length === 1 ? '' : 's'} in ${group.label}`}
													aria-expanded={!groupFolded}
													aria-controls={groupDomId(group.key)}
													onclick={() => toggleGroup(group.key)}
												>
													<ChevronDown
														size={14}
														class="transition-transform duration-200 ease-out motion-reduce:transition-none {groupFolded
															? '-rotate-90'
															: ''}"
													/>
												</button>
												<span class="truncate text-sm font-medium">{group.label}</span>
												<span class="shrink-0 text-[10px] text-muted-foreground"
													>{group.lines.length} line{group.lines.length === 1 ? '' : 's'}</span
												>
												{#if pct !== null && pct > 100}
													<span
														class="inline-flex shrink-0 items-center gap-1 text-[10px] text-accent-amber"
													>
														<span class="size-1.5 rounded-full bg-accent-amber" aria-hidden="true"
														></span>
														over plan
													</span>
												{/if}
											</div>
											<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
												<span class="text-[10px] text-muted-foreground lg:hidden">Planned</span>
												<span class="font-mono text-xs">{format(group.planned)}</span>
											</div>
											<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
												<span class="text-[10px] text-muted-foreground lg:hidden">Actual</span>
												<span class="font-mono text-xs"
													>{group.spent === null ? '—' : format(group.spent)}</span
												>
											</div>
											<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
												<span class="text-[10px] text-muted-foreground lg:hidden">Left</span>
												<span
													class="font-mono text-xs"
													class:text-accent-amber={left !== null && left < 0}
													>{left === null ? '—' : format(left)}</span
												>
											</div>
											<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-start">
												<span class="text-[10px] text-muted-foreground lg:hidden">Progress</span>
												{#if pct === null}
													<span class="text-[10px] text-muted-foreground"
														>spending is per category</span
													>
												{:else}
													<div class="flex min-w-0 flex-1 items-center gap-2 lg:w-full">
														<ProgressBar
															value={pct}
															label={`${group.label} spend: ${pct}%`}
															tone={pct > 100 ? 'amber' : 'brand'}
														/>
														<span
															class="w-9 shrink-0 text-right font-mono text-[10px] text-muted-foreground"
															>{pct}%</span
														>
													</div>
												{/if}
											</div>
											<span class="hidden lg:block" aria-hidden="true"></span>
										</div>

										{#if !groupFolded}
											<div id={groupDomId(group.key)}>
												{#each group.lines as line (line.id)}
													{@const folded = collapsedLines[line.id] ?? false}
													<div
														data-budget-line
														class="grid grid-cols-2 items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2 lg:grid-cols-[minmax(0,1fr)_110px_110px_110px_minmax(150px,180px)_32px] lg:gap-3 lg:pl-8"
													>
														<div class="col-span-2 flex min-w-0 items-center gap-1.5 lg:col-span-1">
															{#if line.kind === 'expense' && (line.subItems.length > 0 || subItemLine === line.id)}
																{@render allocationToggle(line, folded)}
															{:else}
																<CornerDownRight
																	size={12}
																	class="shrink-0 text-muted-foreground/60"
																	aria-hidden="true"
																/>
															{/if}
															<span class="min-w-0 flex-1 truncate text-sm"
																>{line.category?.name ?? line.kind.replace('_', ' ')}</span
															>
															{#if line.subItems.length > 0}
																<span class="shrink-0 text-[10px] text-muted-foreground"
																	>{line.subItems.length} sub-item{line.subItems.length === 1
																		? ''
																		: 's'}</span
																>
															{/if}
															{#if line.kind !== 'expense'}
																<span class="shrink-0 text-[10px] text-muted-foreground"
																	>{line.kind.replace('_', ' ')}</span
																>
															{/if}
														</div>
														<div
															class="flex min-w-0 items-center justify-between gap-2 lg:justify-end"
														>
															<span class="text-[10px] text-muted-foreground lg:hidden"
																>Planned</span
															>
															{#if line.subItems.length > 0}
																<span class="font-mono text-xs">{format(line.amountMinor)}</span>
															{:else}
																{@render allocationMoney(line, false)}
															{/if}
														</div>
														<div
															class="hidden min-w-0 items-center justify-between gap-2 lg:flex lg:justify-end"
														>
															<span class="text-[10px] text-muted-foreground lg:hidden">Actual</span
															>
															<span class="font-mono text-xs text-muted-foreground">—</span>
														</div>
														<div
															class="hidden min-w-0 items-center justify-between gap-2 lg:flex lg:justify-end"
														>
															<span class="text-[10px] text-muted-foreground lg:hidden">Left</span>
															<span class="font-mono text-xs text-muted-foreground">—</span>
														</div>
														<div
															class="hidden min-w-0 items-center justify-between gap-2 lg:flex lg:justify-start"
														>
															<span class="text-[10px] text-muted-foreground lg:hidden"
																>Progress</span
															>
															<span class="text-[10px] text-muted-foreground">—</span>
														</div>
														<div class="flex justify-end lg:col-span-1">
															{@render allocationMenu(line)}
														</div>
													</div>
													{#if line.kind === 'expense' && (line.subItems.length > 0 || subItemLine === line.id)}
														{@render allocationPanel(line, folded, false)}
													{/if}
												{/each}
											</div>
										{/if}
									{:else}
										<div class="border-b border-border px-3 py-4 text-xs text-muted-foreground">
											{#if budgetQuery}
												No category or line matches “{budgetQuery.trim()}”.
											{:else}
												No allocations yet — add a category allocation below.
											{/if}
										</div>
									{/each}

									<div class="border-b border-border px-3 py-2">
										<div class="flex flex-wrap items-center justify-between gap-2">
											{#if budgetCanWrite}
												<button
													type="button"
													class="inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
													aria-expanded={addingLine}
													onclick={() => (addingLine = !addingLine)}
												>
													<Plus size={14} aria-hidden="true" /> Add budget line
												</button>
											{/if}
											<span class="text-[10px] text-muted-foreground">
												Amounts save on commit · Tab moves down the column
											</span>
										</div>
										{#if addingLine && budgetCanWrite}
											<div
												class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border pt-2"
											>
												{#if availableCategories.length === 0}
													<p class="text-[11px] text-muted-foreground">
														Every category already has a line in this period.
													</p>
												{:else}
													{#each availableCategories as category (category.id)}
														<button
															type="button"
															class="rounded-md border border-border px-2 py-1 text-[11px] hover:bg-accent"
															onclick={() => void addLine(category)}
														>
															+ {category.name}
														</button>
													{/each}
												{/if}
											</div>
										{/if}
									</div>

									<div
										data-budget-total
										class="grid grid-cols-2 items-center gap-x-4 gap-y-1 bg-muted/70 px-3 py-2.5 lg:grid-cols-[minmax(0,1fr)_110px_110px_110px_minmax(150px,180px)_32px] lg:gap-3"
									>
										<span class="col-span-2 text-xs font-medium lg:col-span-1">Total</span>
										<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
											<span class="text-[10px] text-muted-foreground lg:hidden">Planned</span>
											<span class="font-mono text-xs">{format(budgetTotal)}</span>
										</div>
										<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
											<span class="text-[10px] text-muted-foreground lg:hidden">Actual</span>
											<span class="font-mono text-xs"
												>{budgetSpentTotal === null ? '—' : format(budgetSpentTotal)}</span
											>
										</div>
										<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
											<span class="text-[10px] text-muted-foreground lg:hidden">Left</span>
											<span
												class="font-mono text-xs"
												class:text-accent-amber={budgetLeftTotal !== null && budgetLeftTotal < 0}
												>{budgetLeftTotal === null ? '—' : format(budgetLeftTotal)}</span
											>
										</div>
										<div class="flex min-w-0 items-center justify-between gap-2 lg:justify-start">
											<span class="text-[10px] text-muted-foreground lg:hidden">Progress</span>
											{#if budgetSpentTotal === null}
												<span class="text-[10px] text-muted-foreground">
													{budgetAnalysisError ? 'spending unavailable' : 'reading spending…'}
												</span>
											{:else}
												<div class="flex min-w-0 flex-1 items-center gap-2 lg:w-full">
													<ProgressBar
														value={budgetPct(budgetSpentTotal, budgetTotal) ?? 0}
														label={`Total spend: ${budgetPct(budgetSpentTotal, budgetTotal) ?? 0}%`}
														tone={(budgetPct(budgetSpentTotal, budgetTotal) ?? 0) > 100
															? 'amber'
															: 'brand'}
													/>
													<span
														class="w-9 shrink-0 text-right font-mono text-[10px] text-muted-foreground"
														>{budgetPct(budgetSpentTotal, budgetTotal) ?? 0}%</span
													>
												</div>
											{/if}
										</div>
										<span class="hidden lg:block" aria-hidden="true"></span>
									</div>
								</div>
							{/if}
							<p class="text-[10px] leading-relaxed text-muted-foreground">
								Copy last period merges the missing lines and keeps every amount that already
								exists. Plan math is lumen's; the tree renders what the period returns.
							</p>
						{/if}
					{/if}
				</div>

				<div class="flex min-w-0 flex-col gap-3" class:hidden={budgetTab !== 'contributions'}>
					{#if selected.permissions.contributionRead}
						<Contributions
							workspace={selected!}
							workspaces={data.workspaces}
							plan={selectedPlan}
							period={selectedPeriod}
						/>
					{:else}
						<p
							class="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground"
						>
							Reading commitments needs <code class="font-mono">finance:contribution.read</code>.
						</p>
					{/if}
				</div>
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
			{#if effectiveView === 'accounts' && (selected.permissions.workspaceRead || selected.permissions.expenseRead)}
				<h2 class="sr-only">Accounts and ledger</h2>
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
					A workspace is the privacy boundary: members share its accounts, plans and expenses. Start
					with one for yourself, or one for the family.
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
		<CreateWorkspaceSheet
			bind:open={createWorkspaceOpen}
			onCreated={(workspace) => {
				selectedId = workspace.id;
				flash({ kind: 'ok', title: `Created ${workspace.name}` });
			}}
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
