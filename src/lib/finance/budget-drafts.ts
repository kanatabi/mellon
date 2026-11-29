import type { FinanceBudget } from '#lib/api/types.ts';

/**
 * Merge server line amounts into the Budget page's draft map.
 *
 * A line with sub-item allocations has a DERIVED amount: the server recomputes
 * it from the children on every sub-item write. Keeping an old draft there
 * makes the read-only field (and the dirty check) disagree with the API, and
 * after the last child is deleted it can write an amount the user never typed.
 * Derived rows therefore always take the server value; free-text rows keep
 * unsaved drafts.
 */
export function mergeLineAmounts(
	previous: FinanceBudget | null,
	next: FinanceBudget,
	current: Record<string, number>
): Record<string, number> {
	const amounts: Record<string, number> = { ...current };
	const derivedBefore = new Set(
		(previous?.lines ?? []).filter((line) => line.subItems.length > 0).map((line) => line.id)
	);
	for (const line of next.lines) {
		if (line.subItems.length > 0 || derivedBefore.has(line.id)) {
			amounts[line.id] = line.amountMinor;
		} else if (!(line.id in amounts)) {
			amounts[line.id] = line.amountMinor;
		}
	}
	for (const id of Object.keys(amounts)) {
		if (!next.lines.some((line) => line.id === id)) delete amounts[id];
	}
	return amounts;
}
