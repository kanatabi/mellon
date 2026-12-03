import type {
	FinanceAccountType,
	FinanceCopyMode,
	FinanceLedgerKind,
	FinanceRecurrence
} from '#lib/api/types.ts';

/** Human copy for the finance enums. The API values are wire values — never
 *  render them directly in the UI (no `credit_card`, `recurring_only`). */

export const ACCOUNT_TYPE_LABELS: Record<FinanceAccountType, string> = {
	cash: 'Cash',
	bank: 'Bank',
	ewallet: 'E-wallet',
	credit_card: 'Credit card',
	loan: 'Loan'
};

export function accountTypeLabel(type: FinanceAccountType): string {
	return ACCOUNT_TYPE_LABELS[type] ?? type;
}

export const COPY_MODE_LABELS: Record<FinanceCopyMode, string> = {
	none: 'Start clean',
	all: 'Copy all',
	recurring_only: 'Recurring only'
};

export function copyModeLabel(mode: FinanceCopyMode): string {
	return COPY_MODE_LABELS[mode] ?? mode;
}

export const RECURRENCE_LABELS: Record<FinanceRecurrence, string> = {
	weekly: 'Weekly',
	monthly: 'Monthly',
	quarterly: 'Quarterly',
	semiannual: 'Semiannual',
	yearly: 'Yearly'
};

export function recurrenceLabel(recurrence: FinanceRecurrence): string {
	return RECURRENCE_LABELS[recurrence] ?? recurrence;
}

export const LEDGER_KIND_LABELS: Record<FinanceLedgerKind, string> = {
	expense: 'Expense',
	income: 'Income',
	transfer: 'Transfer',
	debt_payment: 'Debt payment',
	interest: 'Interest'
};

export function ledgerKindLabel(kind: FinanceLedgerKind): string {
	return LEDGER_KIND_LABELS[kind] ?? kind;
}
