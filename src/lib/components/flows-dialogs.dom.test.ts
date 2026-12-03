// The two heavy dialogs of the flows family: the type-to-confirm delete
// (the arm, the verbatim failure, the outlined danger verb) and the
// save-confirm gate (one changed attribute per line, the diff door, the
// ink save verb). Frame 07 Dialogs.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import DeleteDialog from './DeleteDialog.svelte';
import SaveConfirmDialog from './SaveConfirmDialog.svelte';

// happy-dom's Web Animations cancel throws when a block unmounts mid-transition;
// the flows' outs are not what these tests measure — stub them to instant.
vi.mock('svelte/transition', () => ({
	fade: () => ({ duration: 0 })
}));

/** Types into the arm field the way a keyboard does: value + input event. */
function typeValue(input: HTMLInputElement, value: string) {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('DeleteDialog — the type-to-confirm arm', () => {
	it('stays disarmed until the exact object is retyped, then deletes', async () => {
		const onConfirm = vi.fn().mockResolvedValue(undefined);
		const onClose = vi.fn();
		render(DeleteDialog, {
			props: {
				heading: 'Delete "on-keeping-a-private-ledger"?',
				description: 'This removes the post for good.',
				confirmText: 'on-keeping-a-private-ledger',
				onConfirm,
				onClose
			}
		});
		const dialog = screen.getByRole('alertdialog');
		expect(dialog.textContent).toContain('Delete "on-keeping-a-private-ledger"?');
		// The object being deleted is shown, selectable.
		expect(dialog.textContent).toContain('on-keeping-a-private-ledger');

		const verb = screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement;
		expect(verb.disabled).toBe(true);

		await typeValue(
			screen.getByPlaceholderText('on-keeping-a-private-ledger') as HTMLInputElement,
			'on-keeping'
		);
		expect(verb.disabled).toBe(true);

		await typeValue(
			screen.getByPlaceholderText('on-keeping-a-private-ledger') as HTMLInputElement,
			'on-keeping-a-private-ledger'
		);
		expect(verb.disabled).toBe(false);

		await fireEvent.click(verb);
		await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
	});

	it('the destructive verb is the outlined danger, not a fill', () => {
		render(DeleteDialog, {
			props: {
				heading: 'h',
				description: 'd',
				confirmText: 'slug',
				onConfirm: () => Promise.resolve(),
				onClose: () => {}
			}
		});
		const verb = screen.getByRole('button', { name: 'Delete' });
		expect(verb.className).toContain('border-danger');
		expect(verb.className).toContain('text-danger');
		for (const banned of ['bg-brand', 'bg-danger', 'bg-foreground']) {
			expect(verb.className.split(/\s+/), 'the verb must not carry ' + banned).not.toContain(
				banned
			);
		}
	});

	it('a rejected delete answers with the wire copy verbatim, and stays open', async () => {
		const onConfirm = vi.fn().mockRejectedValue(new ApiError(409, 'pinned at v13 — unpin first'));
		const onClose = vi.fn();
		render(DeleteDialog, {
			props: {
				heading: 'h',
				description: 'd',
				confirmText: 'slug',
				onConfirm,
				onClose
			}
		});
		await typeValue(screen.getByPlaceholderText('slug') as HTMLInputElement, 'slug');
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		const failure = await screen.findByRole('alert');
		expect(failure.textContent).toContain('pinned at v13 — unpin first');
		expect(onClose).not.toHaveBeenCalled();
		// The verb re-arms for the retry once the failure lands.
		await waitFor(() =>
			expect((screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled).toBe(
				false
			)
		);
	});

	it('Cancel closes without deleting', async () => {
		const onConfirm = vi.fn();
		const onClose = vi.fn();
		render(DeleteDialog, {
			props: {
				heading: 'h',
				description: 'd',
				confirmText: 'slug',
				onConfirm,
				onClose
			}
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
		expect(onConfirm).not.toHaveBeenCalled();
	});
});

describe('SaveConfirmDialog — the what-changed gate', () => {
	it('lists the changed attributes one per line and saves on the verb', async () => {
		const onConfirm = vi.fn();
		const onCheckDiff = vi.fn();
		const onClose = vi.fn();
		render(SaveConfirmDialog, {
			props: {
				heading: 'Publish changes?',
				changed: ['Title', 'Tags', 'Cover'],
				confirmLabel: 'Publish',
				onConfirm,
				onCheckDiff,
				onClose
			}
		});
		const dialog = screen.getByRole('alertdialog');
		for (const attr of ['Title', 'Tags', 'Cover']) {
			expect(dialog.textContent).toContain(attr);
		}
		expect(dialog.querySelectorAll('ul li')).toHaveLength(3);

		await fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
		expect(onConfirm).toHaveBeenCalledTimes(1);
		// The diff door is a real alternative, not decoration.
		expect(dialog.querySelectorAll('button')).toHaveLength(3); // Cancel + Check diff + Publish
	});

	it('Check diff fires its own path; the empty list says so honestly', async () => {
		const onConfirm = vi.fn();
		const onCheckDiff = vi.fn();
		render(SaveConfirmDialog, {
			props: {
				heading: 'Save changes?',
				changed: [],
				confirmLabel: 'Save draft',
				onConfirm,
				onCheckDiff,
				onClose: () => {}
			}
		});
		expect(screen.getByRole('alertdialog').textContent).toContain('no changes detected');
		await fireEvent.click(screen.getByRole('button', { name: 'Check diff' }));
		expect(onCheckDiff).toHaveBeenCalledTimes(1);
		expect(onConfirm).not.toHaveBeenCalled();
	});

	it('create mode: no head to diff against, so the door is absent', () => {
		render(SaveConfirmDialog, {
			props: {
				heading: 'Save changes?',
				changed: ['Body'],
				confirmLabel: 'Save draft',
				canDiff: false,
				onConfirm: () => {},
				onCheckDiff: () => {},
				onClose: () => {}
			}
		});
		const dialog = screen.getByRole('alertdialog');
		expect(screen.queryByRole('button', { name: 'Check diff' })).toBeNull();
		expect(dialog.textContent).toContain(
			'Nothing is saved yet — there is no head to diff against.'
		);
	});

	it('the save verb is the ink fill, uniform with the cancel', () => {
		render(SaveConfirmDialog, {
			props: {
				heading: 'h',
				changed: [],
				confirmLabel: 'Save draft',
				onConfirm: () => {},
				onCheckDiff: () => {},
				onClose: () => {}
			}
		});
		const verb = screen.getByRole('button', { name: 'Save draft' });
		const cancel = screen.getByRole('button', { name: 'Cancel' });
		expect(verb.className.split(/\s+/)).toContain('bg-foreground');
		expect(verb.className).toContain('text-card');
		for (const cls of ['h-8', 'px-3.5', 'text-[13px]']) {
			expect(cancel.className, 'Cancel lacks ' + cls).toContain(cls);
			expect(verb.className, 'the verb lacks ' + cls).toContain(cls);
		}
	});
});
