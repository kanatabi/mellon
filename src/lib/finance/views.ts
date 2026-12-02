export type FinanceView = 'overview' | 'budget' | 'expenses' | 'analysis' | 'accounts' | 'settings';

export const FINANCE_VIEWS: Array<{ id: FinanceView; label: string }> = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'budget', label: 'Budget' },
	{ id: 'expenses', label: 'Expenses' },
	{ id: 'analysis', label: 'Analysis' },
	{ id: 'accounts', label: 'Accounts' },
	{ id: 'settings', label: 'Settings' }
];

export interface FinanceViewPermissions {
	read: boolean;
	planRead: boolean;
	expenseRead: boolean;
	analysisRead: boolean;
	workspaceRead: boolean;
	workspaceManage: boolean;
}

/** Query-string view selection; unknown/absent falls back to Overview. */
export function parseFinanceView(raw: string | null | undefined): FinanceView {
	return FINANCE_VIEWS.some((item) => item.id === raw) ? (raw as FinanceView) : 'overview';
}

/** Only surfaces the member can actually read; no empty/403 views. */
export function visibleFinanceViews(permissions: FinanceViewPermissions) {
	return FINANCE_VIEWS.filter((item) => {
		switch (item.id) {
			case 'overview':
				return permissions.read;
			case 'budget':
				return permissions.planRead;
			case 'expenses':
				return permissions.expenseRead;
			case 'analysis':
				return permissions.analysisRead;
			case 'accounts':
				// Accounts & ledger is the expense-side read surface: an
				// expense-only member keeps it (the old Settings surface carried
				// the same ledger), while workspace settings stays manage/read.
				return permissions.workspaceRead || permissions.expenseRead;
			case 'settings':
				return permissions.workspaceRead || permissions.workspaceManage;
		}
	});
}
