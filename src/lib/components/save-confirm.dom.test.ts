// The save-confirm gate (owner call 2026-11-21, compose round §5.4): the
// changed METADATA by name, the body as a pointer to the diff page, the
// rev-relative summary, and the busy-aware dismissal contract.
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SaveConfirmDialog from './SaveConfirmDialog.svelte';

function mount(over: Record<string, unknown> = {}) {
	const onConfirm = vi.fn();
	const onCheckDiff = vi.fn();
	const onClose = vi.fn();
	const { getByRole, getByText } = render(SaveConfirmDialog, {
		props: {
			heading: 'Publish changes?',
			changed: ['Title', 'Tags'],
			bodyChanged: true,
			rev: 7,
			confirmLabel: 'Publish',
			canDiff: true,
			onConfirm,
			onCheckDiff,
			onClose,
			...over
		}
	});
	return { getByRole, getByText, onConfirm, onCheckDiff, onClose };
}

describe('the save/publish confirm', () => {
	it('sums the rows relative to the head revision and points at the diff', () => {
		const { getByText } = mount();
		expect(getByText(/3 fields changed since rev 7/)).toBeTruthy();
		expect(getByText(/Check the diff for the exact lines, or publish now/)).toBeTruthy();
	});

	it('lists the changed metadata by NAME plus the Body row — never the values', () => {
		const { getByRole } = mount();
		const dialog = getByRole('alertdialog');
		for (const name of ['Title', 'Tags', 'Body']) {
			expect(dialog.textContent).toContain(name);
		}
		// Subtitle/Cover did not change — they never show
		expect(dialog.textContent).not.toContain('Subtitle');
		expect(dialog.textContent).not.toContain('Cover');
	});

	it('the verb in the summary follows the confirm label', () => {
		const { getByText } = mount({ heading: 'Save changes?', confirmLabel: 'Save draft' });
		expect(getByText(/or save now/)).toBeTruthy();
	});

	it('renders Publish date / Social preview rows and never the false zero state', () => {
		const { getByRole } = mount({
			changed: ['Publish date', 'Social preview'],
			bodyChanged: false
		});
		const dialog = getByRole('alertdialog');
		expect(dialog.textContent).toContain('Publish date');
		expect(dialog.textContent).toContain('Social preview');
		expect(dialog.textContent).toContain('2 fields changed since rev 7');
		expect(dialog.textContent).not.toContain('no changes detected');
	});

	it('create mode names no rev and explains there is nothing to diff', () => {
		const { getByText } = mount({
			changed: ['Title', 'Subtitle', 'Tags', 'Cover'],
			bodyChanged: true,
			rev: null,
			canDiff: false
		});
		expect(getByText(/Nothing is saved yet — there is no head to diff against/)).toBeTruthy();
	});

	it('Check diff fires its door and stays busy — a stray key confirms nothing', async () => {
		const { getByRole, onConfirm, onCheckDiff, onClose } = mount();
		getByRole('button', { name: 'Check diff' }).click();
		expect(onCheckDiff).toHaveBeenCalledTimes(1);
		expect(onConfirm).not.toHaveBeenCalled();
		// after Check diff the dialog stays busy — Cancel must not stand it down
		getByRole('button', { name: 'Cancel' }).click();
		expect(onClose).not.toHaveBeenCalled();
		expect(onConfirm).not.toHaveBeenCalled();
	});

	it('the confirm button fires exactly the verb', async () => {
		const { getByRole, onConfirm, onCheckDiff } = mount();
		getByRole('button', { name: 'Publish' }).click();
		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(onCheckDiff).not.toHaveBeenCalled();
	});

	it('a dirty-nothing edit (reverted) says so instead of listing rows', () => {
		const { getByText } = mount({ changed: [], bodyChanged: false });
		expect(getByText('no changes detected')).toBeTruthy();
	});
});
