/**
 * The finance data epoch. Charts listen to it, so any successful mutation
 * (budget, sub-item, expense, account, contribution, plan) refetches the
 * analysis without a full-page reload. Module scope is deliberate: the
 * surfaces live in different components under one finance page.
 */
let revision = $state(0);

export function financeRevision(): number {
	return revision;
}

export function bumpFinanceRevision(): void {
	revision += 1;
}
