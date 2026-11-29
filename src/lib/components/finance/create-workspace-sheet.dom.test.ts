import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinanceWorkspace } from '#lib/api/types.ts';
import CreateWorkspaceSheet from './CreateWorkspaceSheet.svelte';

const api = vi.hoisted(() => ({
	financeWorkspaceCreate: vi.fn()
}));
const invalidateAll = vi.hoisted(() => vi.fn());

vi.mock('#lib/api/client.ts', () => ({
	client: api,
	errorText: (e: unknown) => (e instanceof Error ? e.message : String(e))
}));
vi.mock('$app/navigation', () => ({ invalidateAll }));

const workspace = { id: 'ws-new', name: 'Family' } as FinanceWorkspace;

function renderSheet(onClose = vi.fn()) {
	const onCreated = vi.fn();
	render(CreateWorkspaceSheet, {
		props: { open: true, onCreated, onClose }
	});
	return { onCreated, onClose };
}

beforeEach(() => {
	api.financeWorkspaceCreate.mockReset();
	invalidateAll.mockReset();
});

describe('CreateWorkspaceSheet', () => {
	it('creates the workspace, refreshes page data and hands back the row', async () => {
		api.financeWorkspaceCreate.mockResolvedValue(workspace);
		const { onCreated } = renderSheet();

		const name = (await screen.findByLabelText('Workspace name')) as HTMLInputElement;
		await fireEvent.input(name, { target: { value: '  Family  ' } });
		await fireEvent.submit(name.closest('form')!);

		await waitFor(() =>
			expect(api.financeWorkspaceCreate).toHaveBeenCalledWith({ name: 'Family' })
		);
		expect(invalidateAll).toHaveBeenCalledTimes(1);
		expect(onCreated).toHaveBeenCalledWith(workspace);
	});

	it('shows the API error and stays open for a retry', async () => {
		api.financeWorkspaceCreate.mockRejectedValue(new Error('name already taken'));
		const { onCreated } = renderSheet();

		const name = (await screen.findByLabelText('Workspace name')) as HTMLInputElement;
		await fireEvent.input(name, { target: { value: 'Family' } });
		await fireEvent.submit(name.closest('form')!);

		await waitFor(() =>
			expect(screen.getByRole('alert').textContent).toContain('name already taken')
		);
		expect(onCreated).not.toHaveBeenCalled();
		expect(screen.getByLabelText('Workspace name')).toBeTruthy();
	});

	it('cancels without writing', async () => {
		const { onCreated } = renderSheet();
		await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(api.financeWorkspaceCreate).not.toHaveBeenCalled();
		expect(onCreated).not.toHaveBeenCalled();
	});
});
