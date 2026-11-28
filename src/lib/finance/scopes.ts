/**
 * The finance app's scope vocabulary — ONE list shared by the rail gate, the
 * page door and the tests. It mirrors migration 0019 and
 * internal/scopes/scopes.go; `finance:read` is the broad read and implies
 * every granular read, but ANY finance grant opens the app shell.
 */
export const FINANCE_SCOPES = [
	'finance:read',
	'finance:workspace.read',
	'finance:plan.read',
	'finance:expense.read',
	'finance:analysis.read',
	'finance:contribution.read',
	'finance:plan.write',
	'finance:budget.write',
	'finance:expense.write',
	'finance:contribution.write',
	'finance:workspace.manage'
] as const;

export function hasFinanceScope(held: (scope: string) => boolean): boolean {
	return FINANCE_SCOPES.some(held);
}
