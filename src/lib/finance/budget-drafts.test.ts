import { describe, expect, it } from 'vitest';
import type { FinanceBudget, FinanceBudgetLine } from '#lib/api/types.ts';
import { mergeLineAmounts } from './budget-drafts.ts';

function line(id: string, amountMinor: number, children: number): FinanceBudgetLine {
	return {
		id,
		periodId: 'per-1',
		kind: 'expense',
		categoryId: `cat-${id}`,
		accountId: null,
		amountMinor,
		recurring: true,
		version: 1,
		subItems: Array.from({ length: children }, (_, index) => ({
			id: `${id}-sub-${index}`,
			periodId: 'per-1',
			categoryId: `cat-${id}`,
			categoryItemId: `ci-${id}-${index}`,
			name: `Sub ${index}`,
			amountMinor,
			sortOrder: index,
			version: 1
		}))
	};
}

function budget(lines: FinanceBudgetLine[]): FinanceBudget {
	return {
		period: {
			id: 'per-1',
			planId: 'plan-1',
			startsOn: '2026-11-01',
			endsOn: '2026-11-30',
			plannedIncomeMinor: 1_000_000,
			version: 1,
			status: 'current'
		},
		lines,
		plannedIncomeMinor: 1_000_000,
		allocatedMinor: lines.reduce((sum, row) => sum + row.amountMinor, 0),
		unallocatedMinor: 0,
		spentMinor: 0,
		plannedSavingsMinor: 0,
		fundedMinor: 0,
		savingsExpectedMinor: 0
	};
}

describe('budget line draft merging', () => {
	it('takes the derived amount when a second sub-item grows the line', () => {
		const previous = budget([line('line-1', 400_000, 1)]);
		const next = budget([line('line-1', 500_000, 2)]);
		const merged = mergeLineAmounts(previous, next, { 'line-1': 400_000 });
		expect(merged['line-1']).toBe(500_000);
	});

	it('drops the stale draft when the last sub-item is removed', () => {
		const previous = budget([line('line-1', 500_000, 2)]);
		const next = budget([line('line-1', 0, 0)]);
		const merged = mergeLineAmounts(previous, next, { 'line-1': 500_000 });
		expect(merged['line-1']).toBe(0);
	});

	it('preserves unsaved drafts on free-text lines', () => {
		const previous = budget([line('line-1', 100_000, 0)]);
		const next = budget([line('line-1', 100_000, 0)]);
		const merged = mergeLineAmounts(previous, next, { 'line-1': 250_000 });
		expect(merged['line-1']).toBe(250_000);
	});

	it('drops rows that left the period', () => {
		const merged = mergeLineAmounts(null, budget([]), { gone: 1 });
		expect(merged.gone).toBeUndefined();
	});
});
