import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
const basket = readFileSync(
	new URL('../../../lib/components/finance/ExpensesBasket.svelte', import.meta.url),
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
	it('keeps the mobile header and basket sheet reachable', () => {
		expect(source).toContain('lg:hidden');
		expect(source).toContain('text-2xl');
		expect(source).toContain('max-w-[60vw]');
		expect(source).toContain('openSignal={basketRequest}');
		expect(source).toContain('addExpense');
		expect(basket).toContain('{#if isMobile}');
		expect(basket).toContain('lastOpenSignal');
		expect(basket).toContain('onConsumeOpen');
	});
	it('filters the sub-nav and write actions by effective permissions', () => {
		expect(source).toContain('visibleFinanceViews(');
		expect(source).toContain('{#each availableViews as item');
		expect(source).toContain('{#if planCanWrite && availableViews.some');
		expect(source).toContain("availableViews.some((item) => item.id === 'expenses')");
		expect(source).toContain("class:hidden={effectiveView !== 'budget'}");
		expect(source).toContain("class:hidden={effectiveView !== 'settings'}");
		expect(source).toContain('selected.permissions.contributionRead');
		expect(source).toContain('selected.permissions.workspaceRead');
	});
});
