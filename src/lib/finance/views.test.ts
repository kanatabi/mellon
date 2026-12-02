import { describe, expect, it } from 'vitest';
import { FINANCE_VIEWS, parseFinanceView, visibleFinanceViews } from './views.ts';

const all = {
	read: true,
	planRead: true,
	expenseRead: true,
	analysisRead: true,
	workspaceRead: true,
	workspaceManage: true
};

describe('finance desktop views', () => {
	it('parses every registered view', () => {
		for (const view of FINANCE_VIEWS) expect(parseFinanceView(view.id)).toBe(view.id);
	});
	it('falls back to overview for missing/unknown values', () => {
		expect(parseFinanceView(null)).toBe('overview');
		expect(parseFinanceView('')).toBe('overview');
		expect(parseFinanceView('bogus')).toBe('overview');
	});
	it('handles manage-only and write-only permission sets', () => {
		const manageOnly = visibleFinanceViews({
			read: false,
			planRead: false,
			expenseRead: false,
			analysisRead: false,
			workspaceRead: false,
			workspaceManage: true
		});
		expect(manageOnly.map((row) => row.id)).toEqual(['settings']);
		const writeOnly = visibleFinanceViews({
			read: false,
			planRead: false,
			expenseRead: false,
			analysisRead: false,
			workspaceRead: false,
			workspaceManage: false
		});
		expect(writeOnly).toHaveLength(0);
	});
	it('separates Accounts (read) from workspace Settings (manage/read)', () => {
		const expenseOnly = visibleFinanceViews({
			...all,
			workspaceRead: false,
			workspaceManage: false
		}).map((row) => row.id);
		expect(expenseOnly).toContain('accounts');
		expect(expenseOnly).not.toContain('settings');

		const workspaceReadOnly = visibleFinanceViews({
			...all,
			read: false,
			planRead: false,
			expenseRead: false,
			analysisRead: false,
			workspaceManage: false
		}).map((row) => row.id);
		expect(workspaceReadOnly).toEqual(['accounts', 'settings']);
	});
	it('shows only readable surfaces', () => {
		expect(visibleFinanceViews(all).map((row) => row.id)).toEqual(
			FINANCE_VIEWS.map((row) => row.id)
		);
		expect(visibleFinanceViews({ ...all, planRead: false }).map((row) => row.id)).not.toContain(
			'budget'
		);
		expect(visibleFinanceViews({ ...all, analysisRead: false }).map((row) => row.id)).not.toContain(
			'analysis'
		);
		expect(visibleFinanceViews({ ...all, expenseRead: false }).map((row) => row.id)).not.toContain(
			'expenses'
		);
		expect(
			visibleFinanceViews({
				...all,
				expenseRead: false,
				workspaceRead: false,
				workspaceManage: false
			}).map((row) => row.id)
		).not.toContain('settings');
		expect(
			visibleFinanceViews({
				...all,
				workspaceRead: false,
				workspaceManage: false
			}).map((row) => row.id)
		).toContain('accounts');
	});
});
