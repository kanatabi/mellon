import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import WorkspaceSheet from './WorkspaceSheet.svelte';

const workspaces = [
	{ id: 'ws-1', name: 'Family', role: 'admin' },
	{ id: 'ws-2', name: 'Personal', role: 'member' }
];

function renderSheet(overrides: { canCreate?: boolean } = {}) {
	const onSelect = vi.fn();
	const onSettings = vi.fn();
	const onNewWorkspace = vi.fn();
	const onClose = vi.fn();
	render(WorkspaceSheet, {
		props: {
			open: true,
			workspaces,
			currentId: 'ws-1',
			onSelect,
			onSettings,
			onNewWorkspace,
			onClose,
			...overrides
		}
	});
	return { onSelect, onSettings, onNewWorkspace, onClose };
}

describe('WorkspaceSheet', () => {
	it('lists every workspace and marks the current one with a check and inset border', () => {
		renderSheet();
		expect(screen.getByRole('heading', { name: 'Workspaces' })).toBeTruthy();
		expect(
			screen.getByText('Switch the privacy boundary for plans, budgets and expenses.')
		).toBeTruthy();

		const current = screen.getByRole('button', { name: /Family/ });
		const other = screen.getByRole('button', { name: /Personal/ });
		expect(current.getAttribute('aria-current')).toBe('true');
		expect(current.className).toContain('border-2');
		expect(current.className).toContain('border-brand');
		expect(other.className).toContain('border-transparent');
		expect(current.querySelector('svg')).toBeTruthy();
		expect(other.getAttribute('aria-current')).toBeNull();
		expect(other.className).toContain('hover:bg-accent/60');
	});

	it('selects a workspace and closes the sheet', async () => {
		const { onSelect } = renderSheet();
		await fireEvent.click(screen.getByRole('button', { name: /Personal/ }));
		expect(onSelect).toHaveBeenCalledWith('ws-2');
	});

	it('routes the footer doors to settings and creation', async () => {
		const { onSettings, onNewWorkspace } = renderSheet();
		await fireEvent.click(screen.getByRole('button', { name: 'Workspace settings' }));
		expect(onSettings).toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'New workspace' }));
		expect(onNewWorkspace).toHaveBeenCalled();
	});

	it('hides creation without workspace-manage permission', () => {
		renderSheet({ canCreate: false });
		expect(screen.queryByRole('button', { name: 'New workspace' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Workspace settings' })).toBeTruthy();
	});
});
