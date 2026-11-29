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
