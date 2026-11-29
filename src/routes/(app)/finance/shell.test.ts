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
	it('keeps the mobile header and expense/plan dialogs wired', () => {
		expect(source).toContain('lg:hidden');
		expect(source).toContain('text-2xl');
		expect(source).toContain('max-w-[60vw]');
		expect(source).toContain('<PlanDialog');
		expect(source).toContain('<ExpenseDialog');
		expect(source).toContain('<ExpensesList');
		expect(expenseDialog).toContain('Select.Root');
		expect(expenseDialog).toContain('Calendar');
		expect(planDialog).toContain('Dialog.Root');
		expect(planDialog).toContain('financeCategoryCreate');
	});
	it('keeps sub-item budgets and account tabs in the rebuilt surfaces', () => {
		expect(source).toContain('Sub-items');
		expect(source).toContain('line.subItems.length > 0');
		expect(source).toContain('line.subItems.length === 0 ? line.amountMinor : 0');
		expect(source).toContain('await loadPeriods(targetPlan, ++periodsGen)');
		expect(source).toContain('await loadBudget(periodId, ++budgetGen)');
		expect(source).toContain('{plansError}');
		expect(source).toContain('financeBudgetSubItemCreate');
		expect(accountsLedger).toContain('role="tablist"');
		expect(accountsLedger).toContain("tab = 'ledger'");
	});
	it('filters the sub-nav and write actions by effective permissions', () => {
		expect(source).toContain('visibleFinanceViews(');
		expect(source).toContain('{#each availableViews as item');
		expect(source).toContain('(planCanWrite || (selected?.permissions.budgetWrite ?? false))');
		expect(source).toContain("availableViews.some((item) => item.id === 'expenses')");
		expect(source).toContain("class:hidden={effectiveView !== 'budget'}");
		expect(source).toContain("effectiveView !== 'settings'");
		expect(source).toContain('!selected.permissions.workspaceManage');
		expect(source).not.toContain('<select');
		expect(source).toContain('Workspace selector (mobile)');
		expect(source).toContain('selected.permissions.contributionRead');
		expect(source).toContain('selected.permissions.workspaceRead');
	});
});

describe('finance shell polish (Stream A)', () => {
	it('aligns the plan, period and add-expense controls on one h-9 row', () => {
		expect(source).toContain('flex flex-wrap items-center justify-between');
		// items-end: the mobile workspace caption adds height above its select,
		// so bottoms (not centers) are what keep every 36px control level.
		expect(source).toContain('<div class="flex flex-wrap items-end gap-2">');
		expect(source).toContain('flex h-9 min-w-36 items-center');
		expect(source).toContain('flex h-9 min-w-40 items-center');
		expect(source).toContain('class="h-9 px-3"');
	});

	it('summarises the period with StatCards in IDR', () => {
		expect(source).toContain("import StatCard from '#lib/components/finance/StatCard.svelte'");
		expect(source).toContain('label="Planned income"');
		expect(source).toContain('label="Allocated"');
		expect(source).toContain('label="Unallocated"');
		expect(source).toContain('label="Spent"');
		expect(source).toContain('`IDR ${format(budget.plannedIncomeMinor)}`');
		expect(source).toContain('`IDR ${format(budget.spentMinor)}`');
		expect(source).toContain("tone={unallocatedPreview < 0 ? 'danger' : 'default'}");
		expect(source).not.toContain('planned {budget.plannedIncomeMinor}');
	});

	it('collapses sub-items per line, expanded by default', () => {
		expect(source).toContain('let collapsedLines = $state<Record<string, boolean>>({});');
		expect(source).toContain('function toggleLine(id: string)');
		expect(source).toContain('function expandLine(id: string)');
		expect(source).toContain('aria-expanded={!collapsedLines[line.id]}');
		expect(source).toContain('Sub-items ({line.subItems.length})');
		expect(source).toContain('!collapsedLines[line.id] && (line.subItems.length > 0');
		expect(source).toContain('expandLine(line.id)');
		expect(source).toContain('expandLine(lineID)');
	});

	it('uses MoneyInput for budget money fields', () => {
		expect(source).toContain("import MoneyInput from '#lib/components/finance/MoneyInput.svelte'");
		expect(source).toContain('bind:value={lineAmounts[line.id]}');
		expect(source).toContain('bind:value={subItemAmounts[sub.id]}');
		expect(source).toContain('bind:value={subItemAmount}');
		expect(source).not.toContain('type="number"');
	});

	it('removed the Generate periods control (the client method stays)', () => {
		expect(source).not.toContain('Generate periods');
		expect(source).not.toContain('ensurePeriods');
	});

	it('gives archive a danger accent and the copy mode a human label', () => {
		expect(source).toContain('variant="danger"');
		expect(source).toContain('copyModeLabel(selectedPlan.budgetCopyMode)');
		expect(source).not.toContain('{selectedPlan.budgetCopyMode}');
	});

	it('feeds the mobile tab bar per-view icons and accessible labels', () => {
		expect(source).toContain('icon: viewIcons[item.id]');
		expect(source).toContain('overview: LayoutDashboard');
		expect(source).toContain('budget: Wallet');
		expect(source).toContain('expenses: Receipt');
		expect(source).toContain('analysis: ChartPie');
		expect(source).toContain('settings: Settings');
	});

	it('saves on the first click by deferring the no-op check to the handler', () => {
		// The click blurs the MoneyInput, which commits; an equality-disabled
		// button would be disabled before the click lands.
		expect(source).toContain('if (amount === line.amountMinor) return;');
		expect(source).not.toContain('lineAmounts[line.id] === line.amountMinor');
		expect(source).not.toContain('subItemAmounts[sub.id] === sub.amountMinor');
		expect(source).toContain('disabled={savingLineId === line.id}');
		expect(source).toContain('disabled={savingSubItemId === sub.id}');
	});

	it('clamps negative budget amounts instead of leaving a dead Add button', () => {
		expect(source).toContain('if (next !== null && next < 0)');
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
