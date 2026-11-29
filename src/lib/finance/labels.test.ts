import { describe, expect, it } from 'vitest';
import { accountTypeLabel, copyModeLabel, ledgerKindLabel, recurrenceLabel } from './labels.ts';

describe('finance labels', () => {
	it('never exposes wire enum spellings', () => {
		expect(accountTypeLabel('credit_card')).toBe('Credit card');
		expect(accountTypeLabel('ewallet')).toBe('E-wallet');
		expect(copyModeLabel('recurring_only')).toBe('Recurring only');
		expect(ledgerKindLabel('debt_payment')).toBe('Debt payment');
		expect(recurrenceLabel('semiannual')).toBe('Semiannual');
		for (const value of ['credit_card', 'ewallet', 'debt_payment', 'recurring_only']) {
			expect([
				accountTypeLabel('credit_card'),
				accountTypeLabel('ewallet'),
				ledgerKindLabel('debt_payment'),
				copyModeLabel('recurring_only')
			]).not.toContain(value);
		}
	});
});
