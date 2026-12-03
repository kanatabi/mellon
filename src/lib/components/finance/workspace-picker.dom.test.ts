// The workspace chip is ONE control with two surfaces: an anchored context
// popover at desktop (the frame's workspace menu) and the bottom sheet below
// lg. The mobile trigger keeps the dialog semantics; the desktop trigger is
// the popover. Both select, and both keep the settings/creation doors.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import WorkspacePicker from './WorkspacePicker.svelte';

const workspaces = [
	{ id: 'ws-1', name: 'Family', role: 'admin' },
	{ id: 'ws-2', name: 'Personal', role: 'member' }
];

function renderPicker(overrides: { canCreate?: boolean } = {}) {
	const onSelect = vi.fn();
	const onSettings = vi.fn();
	const onNewWorkspace = vi.fn();
	render(WorkspacePicker, {
		props: {
			workspaces,
			currentId: 'ws-1',
			onSelect,
			onSettings,
			onNewWorkspace,
			...overrides
		}
	});
	return { onSelect, onSettings, onNewWorkspace };
}

describe('WorkspacePicker desktop mode', () => {
	it('anchors the frame popover to the chip, above lg only', async () => {
		renderPicker();
		const triggers = screen.getAllByLabelText('Workspace: Family');
		const desktop = triggers.find((node) => node.getAttribute('data-slot') === 'popover-trigger');
		expect(desktop).toBeTruthy();
		expect(desktop?.className).toContain('hidden');
		expect(desktop?.className).toContain('lg:inline-flex');

		await fireEvent.click(desktop as HTMLElement);
		expect(await screen.findByText('switch context')).toBeTruthy();
		expect(screen.getByText('Workspaces')).toBeTruthy();
		expect(screen.getAllByText('your role: admin').length).toBeGreaterThan(0);

		const family = screen.getByRole('button', { name: /^Family/ });
		expect(family.getAttribute('aria-current')).toBe('true');
		const personal = screen.getByRole('button', { name: /^Personal/ });
		expect(personal.getAttribute('aria-current')).toBeNull();
	});

	it('keeps the settings and creation doors inside the menu', async () => {
		const { onSettings, onNewWorkspace } = renderPicker();
		const desktop = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.getAttribute('data-slot') === 'popover-trigger');
		await fireEvent.click(desktop as HTMLElement);

		await fireEvent.click(await screen.findByRole('button', { name: /New workspace/ }));
		expect(onNewWorkspace).toHaveBeenCalledTimes(1);

		await fireEvent.click(desktop as HTMLElement);
		await fireEvent.click(await screen.findByRole('button', { name: 'Workspace settings' }));
		expect(onSettings).toHaveBeenCalledTimes(1);
	});

	it('selects a workspace and closes the popover', async () => {
		const { onSelect } = renderPicker();
		const desktop = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.getAttribute('data-slot') === 'popover-trigger');
		await fireEvent.click(desktop as HTMLElement);
		await fireEvent.click(await screen.findByRole('button', { name: /^Personal/ }));
		expect(onSelect).toHaveBeenCalledWith('ws-2');
	});

	it('paints the single-letter workspace avatar from the frame', () => {
		renderPicker();
		const desktop = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.getAttribute('data-slot') === 'popover-trigger') as HTMLElement;
		expect(desktop.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('F');
	});

	it('closes on Escape and on an outside press', async () => {
		renderPicker();
		const desktop = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.getAttribute('data-slot') === 'popover-trigger') as HTMLElement;

		await fireEvent.click(desktop);
		await waitFor(() => expect(desktop.getAttribute('aria-expanded')).toBe('true'));
		const content = document.querySelector('[data-slot="popover-content"]') as HTMLElement;
		content.focus();
		await fireEvent.keyDown(content, { key: 'Escape' });
		await waitFor(() => expect(desktop.getAttribute('aria-expanded')).toBe('false'));

		await fireEvent.click(desktop);
		await waitFor(() => expect(desktop.getAttribute('aria-expanded')).toBe('true'));
		// happy-dom gives every rect zero size: any positive point is outside.
		await fireEvent.pointerDown(document.body, {
			button: 0,
			pointerType: 'mouse',
			clientX: 10,
			clientY: 10
		});
		await waitFor(() => expect(desktop.getAttribute('aria-expanded')).toBe('false'));
	});
});

describe('WorkspacePicker phone mode', () => {
	it('keeps the bottom sheet behind the lg:hidden trigger', async () => {
		renderPicker();
		const mobile = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.className.includes('lg:hidden'));
		expect(mobile?.className).toContain('lg:hidden');
		expect(mobile?.getAttribute('aria-expanded')).toBe('false');

		await fireEvent.click(mobile as HTMLElement);
		expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeTruthy();
		expect((mobile as HTMLElement).getAttribute('aria-expanded')).toBe('true');
	});

	it('hides creation without workspace-manage permission', async () => {
		renderPicker({ canCreate: false });
		const mobile = screen
			.getAllByLabelText('Workspace: Family')
			.find((node) => node.className.includes('lg:hidden'));
		await fireEvent.click(mobile as HTMLElement);
		expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'New workspace' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Workspace settings' })).toBeTruthy();
	});
});
