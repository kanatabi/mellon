import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
const expenseDialog = readFileSync(
	new URL('../../../lib/components/finance/ExpenseDialog.svelte', import.meta.url),
	'utf8'
);
const planDialog = readFileSync(
	new URL('../../../lib/components/finance/PlanDialog.svelte', import.meta.url),
	'utf8'
);
const accountsLedger = readFileSync(
	new URL('../../../lib/components/finance/AccountsLedger.svelte', import.meta.url),
	'utf8'
);
const statCard = readFileSync(
	new URL('../../../lib/components/finance/StatCard.svelte', import.meta.url),
	'utf8'
);

describe('finance desktop shell source contract', () => {
	it('uses the SvelteKit router for view history and query changes', () => {
		expect(source).toContain("from '$app/navigation'");
		expect(source).toContain('pushState(url, page.state)');
		expect(source).toContain('replaceState(url, page.state)');
		expect(source).not.toContain('history.replaceState');
	});
	it('routes every plan/period control through the URL-aware selectors', () => {
		expect(source).toContain('selectPlan(plan.id)');
		expect(source).toContain('selectPeriod(period.id)');
		expect(source).toContain('lastPlanParam');
		expect(source).toContain('lastPeriodParam');
	});
	it('falls back to the first available surface and preserves a same-plan period', () => {
		expect(source).toContain('effectiveView');
		expect(source).toContain('availableViews[0]?.id');
		expect(source).toContain('if (id === planId) return;');
		expect(source).toContain('replaceQuery({ view: next })');
	});
	it('does not advertise orphan table columns', () => {
		expect(source).not.toContain('role="row"');
		expect(source).not.toContain('role="columnheader"');
	});

	it('keeps the header and expense/plan dialogs wired', () => {
		// the Finance title rides the Inter page-title scale: 20px phone,
		// 24px desktop — the branded 30px exception is retired.
		expect(source).toContain('text-xl leading-7');
		expect(source).toContain('lg:text-2xl');
		expect(source).not.toContain('font-brand');
		expect(source).not.toContain('lg:text-[30px]');
		expect(source).not.toContain('Workspace selector (mobile)');
		expect(source).toContain('<PlanDialog');
		expect(source).toContain('<ExpenseDialog');
		expect(source).toContain('<ExpensesList');
		expect(expenseDialog).toContain('Select.Root');
		expect(expenseDialog).toContain('Calendar');
		expect(planDialog).toContain('Dialog.Root');
		expect(planDialog).toContain('financeCategoryCreate');
	});
	it('keeps sub-item budgets and account tabs in the rebuilt surfaces', () => {
		expect(source).toContain('sub-item${line.subItems.length === 1');
		expect(source).toContain('line.subItems.length > 0');
		expect(source).toContain('line.subItems.length === 0 ? line.amountMinor : 0');
		expect(source).toContain('await loadPeriods(currentPlan, ++periodsGen)');
		expect(source).toContain('await loadBudget(periodId, ++budgetGen)');
		expect(source).toContain('{plansError}');
		expect(source).toContain('financeBudgetSubItemCreate');
		expect(accountsLedger).toContain('role="tablist"');
		expect(accountsLedger).toContain("tab = 'ledger'");
	});
	it('filters the view strip and write actions by effective permissions', () => {
		expect(source).toContain('visibleFinanceViews(');
		expect(source).toContain('items={availableViews}');
		expect(source).toContain('(planCanWrite || (selected?.permissions.budgetWrite ?? false))');
		expect(source).toContain("availableViews.some((item) => item.id === 'expenses')");
		expect(source).toContain("class:hidden={effectiveView !== 'budget'}");
		expect(source).toContain("effectiveView !== 'settings'");
		expect(source).toContain('!selected.permissions.workspaceManage');
		expect(source).not.toContain('<select');
		expect(source).toContain('<WorkspaceSheet');
		expect(source).toContain('<FinanceTabs');
		expect(source).toContain('<CreateWorkspaceSheet');
		expect(source).toContain('onNewWorkspace={() => (createWorkspaceOpen = true)}');
		expect(source).not.toContain("onNewWorkspace={() => setView('settings')}");
		expect(source).toContain("onSettings={() => setView('settings')}");
		expect(source).toContain('selected.permissions.contributionRead');
		expect(source).toContain('selected.permissions.workspaceRead');
	});
});

describe('finance shell polish (Stream A)', () => {
	it('aligns the plan, period and add-expense controls on one h-9 row', () => {
		expect(source).toContain('flex flex-wrap items-center justify-between');
		// The mobile workspace caption is gone (the dock avatar owns it), so the
		// header control row centers every 36px control.
		expect(source).not.toContain('Workspace selector (mobile)');
		expect(source).toContain('<div class="flex flex-wrap items-center gap-2">');
		expect(source).toContain('flex h-9 min-w-36 items-center');
		expect(source).toContain('flex h-9 min-w-40 items-center');
		expect(source).toContain('class="h-9 px-3 max-lg:hidden"');
	});

	it('summarises the period in the allocation header', () => {
		expect(source).toContain('Unallocated');
		expect(source).toContain('of {format(budget.plannedIncomeMinor)} planned income');
		expect(source).toContain('{format(budget.allocatedMinor)} planned');
		expect(source).toContain('reading spending…');
		expect(source).toContain('budgetGroups');
		expect(source).toContain('budgetPct');
		expect(source).toContain('budgetSpentTotal === null');
		expect(source).toContain('over-allocated');
		expect(source).not.toContain('planned {budget.plannedIncomeMinor}');
	});

	it('collapses sub-items in one animated panel, expanded by default', () => {
		expect(source).toContain('let collapsedLines = $state<Record<string, boolean>>({});');
		expect(source).toContain('function toggleLine(id: string)');
		expect(source).toContain('function expandLine(id: string)');
		expect(source).toContain('{@const folded = collapsedLines[line.id] ?? false}');
		expect(source).toContain('aria-expanded={!folded}');
		expect(source).toContain('sub-item form for');
		expect(source).toContain('sub-item${line.subItems.length === 1');
		// The panel is always mounted and animates grid rows 0fr ↔ 1fr.
		expect(source).toContain('transition-[grid-template-rows,opacity]');
		expect(source).toContain('grid-rows-[0fr] opacity-0');
		expect(source).toContain('grid-rows-[1fr] opacity-100');
		expect(source).toContain('duration-200');
		expect(source).toContain('inert={folded}');
		expect(source).toContain('-rotate-90');
		expect(source).toContain('expandLine(line.id)');
		expect(source).toContain('expandLine(lineID)');
	});

	it('uses ghost auto-width MoneyInputs for budget money fields', () => {
		expect(source).toContain("import MoneyInput from '#lib/components/finance/MoneyInput.svelte'");
		expect(source).toContain('variant="ghost"');
		expect(source).toContain('autoWidth');
		expect(source).toContain('minWidth={80}');
		expect(source).toContain('bind:value={lineAmounts[line.id]}');
		expect(source).toContain('bind:value={subItemAmounts[sub.id]}');
		expect(source).toContain('bind:value={subItemAmount}');
		expect(source).not.toContain('type="number"');
		expect(source).not.toContain('class="w-32"');
	});

	it('removed the Generate periods control (the client method stays)', () => {
		expect(source).not.toContain('Generate periods');
		expect(source).not.toContain('ensurePeriods');
	});

	it('gives archive a danger accent and keeps both plan doors', () => {
		expect(source).toContain('variant="danger"');
		expect(source).toContain('Plan settings');
		expect(source).toContain('Add category');
		expect(source).not.toContain('{selectedPlan.budgetCopyMode}');
	});

	it('moves the views into the top strip and drops the Finance bottom dock', () => {
		expect(source).toContain(
			"import FinanceTabs from '#lib/components/finance/FinanceTabs.svelte'"
		);
		expect(source).toContain(
			'<FinanceTabs items={availableViews} active={effectiveView} onSelect={setView} />'
		);
		expect(source).not.toContain('AppTabBar');
		expect(source).not.toContain('createSheetOpen');
		expect(source).not.toContain('lg:grid-cols-[280px_1fr]');
		expect(source).not.toContain('Finance sections');
		// No dead dock reserve: the global dock branch owns the next inset.
		expect(source).not.toContain('7rem');
		expect(source).not.toContain('env(safe-area-inset-bottom)');
	});

	it('hands the mobile FAB the same Add expense action and keeps one visible button', () => {
		expect(source).toContain("import { registerDockFab } from '#lib/dock-fab.svelte.ts'");
		expect(source).toContain("label: 'Add expense'");
		expect(source).toContain('onclick: addExpense');
		expect(source).toContain('() => canAddExpense');
		expect(source).toContain('Boolean(selected?.permissions.expenseWrite)');
		expect(source).toContain("availableViews.some((item) => item.id === 'expenses')");
		// exactly one visible Add expense on mobile; the header keeps desktop
		expect(source).toContain('class="h-9 px-3 max-lg:hidden"');
	});

	it('puts the workspace chip in the header and opens the existing sheet', () => {
		expect(source).toContain('aria-label={`Workspace: ${selected.name}`}');
		expect(source).toContain('aria-haspopup="dialog"');
		expect(source).toContain('aria-expanded={workspaceSheetOpen}');
		expect(source).toContain('onclick={() => (workspaceSheetOpen = true)}');
		expect(source).toContain('workspaceInitial(selected.name)');
		expect(source).toContain('<WorkspaceSheet');
	});

	it('loads the current month independently of the active view', () => {
		expect(source).toContain('.financeOverview(workspaceID)');
		expect(source).toContain('headerMonth = overview.month');
		expect(source).toContain('monthLabel(selectedPeriod?.startsOn ?? headerMonth)');
	});

	it('uses the design header grammar: Finance, metadata, tabs', () => {
		expect(source).toContain('<span class="lg:hidden">{viewTitle}</span>');
		expect(source).toContain('<span class="hidden lg:inline">Finance</span>');
		expect(source).toContain('subtitleParts');
		expect(source).toContain('periodLabel');
		expect(source).toContain('selected?.defaultCurrency ?? data.meta.defaultCurrency');
		expect(source).not.toContain('API {data.meta.apiVersion}');
		expect(source).not.toContain('Workspace selector');
	});

	it('marks destructive allocation actions as danger and labels the plan door honestly', () => {
		expect(source).toContain('Remove allocation');
		expect(source).toContain('Remove sub-item');
		expect(source).toContain('text-danger');
		expect(source).toContain('Plan settings');
		expect(source).not.toContain('Manage plans');
	});

	it('auto-saves allocation amounts on commit instead of rendering Save buttons', () => {
		expect(source).toContain('void saveLine(line.id, amount);');
		expect(source).toContain('void saveSubItem(sub.id, amount);');
		expect(source).toContain('lineChains');
		expect(source).toContain('subItemChains');
		expect(source).toContain('amount === line.amountMinor');
		expect(source).not.toContain('>Save</Button');
		expect(source).toContain('Remove allocation');
	});

	it('clamps negative budget amounts instead of saving them', () => {
		expect(source).toContain('const amount = Math.max(0, next ?? 0);');
		expect(source).toContain('const amount = Math.max(0, subItemAmount);');
		expect(source).not.toContain('subItemAmount < 0');
	});

	it('shows the human copy-mode labels in the plan dialog too', () => {
		expect(planDialog).toContain('COPY_MODE_LABELS.none');
		expect(planDialog).toContain('COPY_MODE_LABELS.all');
		expect(planDialog).toContain('COPY_MODE_LABELS.recurring_only');
		expect(planDialog).not.toContain("label: 'All lines'");
	});

	it('exposes the truncated StatCard value as a title', () => {
		expect(statCard).toContain('title={value}');
	});
});

describe('plan dialog current-plan refresh (regression)', () => {
	it('refreshes only the current plan for in-dialog writes', () => {
		const start = source.indexOf('onSaved={(saved) => {');
		const end = source.indexOf('onClose={() => (planDialogOpen = false)}', start);
		expect(start).toBeGreaterThan(-1);
		const block = source.slice(start, end);
		const nullPath = block.slice(block.indexOf('const currentPlan = planId;'));
		expect(nullPath).toContain('await loadPeriods(currentPlan, ++periodsGen)');
		expect(nullPath).toContain('await loadBudget(periodId, ++budgetGen)');
		// A null report (income/category write) must never reload the plan list
		// or reselect from the URL: that would rebind the open dialog.
		expect(nullPath).not.toContain('loadPlans');
		expect(nullPath).not.toContain('selectPlan');
	});

	it('preserves a valid current plan when the list reloads', () => {
		const start = source.indexOf('async function loadPlans');
		expect(start).toBeGreaterThan(-1);
		const block = source.slice(start, source.indexOf('$effect', start));
		expect(block).toContain('rows.some((row) => row.id === planId)');
		expect(block).toContain('const chosen = preferred ?? rows[0]?.id ?? null;');
	});
});

describe('plan dialog planned income', () => {
	it('uses a formatted money field instead of a number stepper', () => {
		expect(planDialog).toContain(
			"import MoneyInput from '#lib/components/finance/MoneyInput.svelte'"
		);
		expect(planDialog).toContain('ariaLabel={`Amount (${currency})`}');
		expect(planDialog).not.toContain('type="number"');
	});

	it('saves on the first click and no-ops an unchanged amount', () => {
		expect(planDialog).toContain('if (amount === incomeBaseline) return;');
		expect(planDialog).toContain('disabled={!canIncome || savingIncome}');
		expect(planDialog).not.toContain('const incomeDirty');
		expect(planDialog).not.toContain('!incomeDirty');
		// The CAS/version write is unchanged.
		expect(planDialog).toContain('financePlannedIncomeUpdate');
	});
});
