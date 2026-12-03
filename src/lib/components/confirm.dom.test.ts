// The house confirm (D15) — the native confirm()'s replacement. Pins the
// choice flow, the frame 07 verb anatomy (uniform heights, 13px labels) and
// the destructive grammar (the OUTLINED danger verb, never a fill).
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import Confirm from './Confirm.svelte';

describe('the house confirm', () => {
	it('Confirm fires onConfirm, Cancel fires onClose — neither double-fires', async () => {
		const onConfirm = vi.fn();
		const onClose = vi.fn();
		const { getByRole, rerender } = render(Confirm, {
			props: {
				heading: 'Drop NEW_KEY_2 from this secret?',
				onConfirm,
				onClose
			}
		});
		const dialog = getByRole('alertdialog');
		expect(dialog.textContent).toContain('Drop NEW_KEY_2 from this secret?');

		// Cancel: close, no confirm
		getByRole('button', { name: 'Cancel' }).click();
		await tick();
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(onConfirm).not.toHaveBeenCalled();

		// Confirm: the verb, not the close
		await rerender({ heading: 'h', onConfirm, onClose });
		getByRole('button', { name: 'Confirm' }).click();
		await tick();
		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	it('the verbs are UNIFORM — the frame 07 action row (the D16 report)', async () => {
		const { getByRole } = render(Confirm, {
			props: {
				heading: 'h',
				confirmLabel: 'Leave',
				onConfirm: () => {},
				onClose: () => {}
			}
		});
		// frame 07: both verbs are 32px boxes with 14px side padding and
		// 13px medium labels — a taller verb beside a shrunk cancel renders
		// the footer crooked (the owner's screenshot, D16).
		const cancel = getByRole('button', { name: 'Cancel' });
		const verb = getByRole('button', { name: 'Leave' });
		for (const cls of ['h-8', 'px-3.5', 'text-[13px]']) {
			expect(cancel.className, 'Cancel lacks ' + cls).toContain(cls);
			expect(verb.className, 'the verb lacks ' + cls).toContain(cls);
		}
		expect(cancel.className).not.toContain('h-auto');
		expect(verb.className).not.toContain('h-auto');
	});

	it('the destructive verb is the outlined danger, never a fill', async () => {
		const { getByRole } = render(Confirm, {
			props: {
				heading: 'h',
				confirmLabel: 'Drop key',
				destructive: true,
				onConfirm: () => {},
				onClose: () => {}
			}
		});
		const verb = getByRole('button', { name: 'Drop key' });
		expect(verb.className).toContain('border-danger');
		expect(verb.className).toContain('text-danger');
		// The frame retires the filled verbs: neither the violet nor the
		// danger fill may arm a dialog.
		for (const banned of ['bg-brand', 'bg-danger', 'bg-foreground']) {
			expect(verb.className.split(/\s+/), 'the verb must not carry ' + banned).not.toContain(
				banned
			);
		}
	});

	it('the plain verb is the ink fill, and the warning tile arms the destructive', async () => {
		const destructive = render(Confirm, {
			props: {
				heading: 'h',
				confirmLabel: 'Publish',
				destructive: false,
				onConfirm: () => {},
				onClose: () => {}
			}
		});
		const verb = destructive.getByRole('button', { name: 'Publish' });
		expect(verb.className.split(/\s+/)).toContain('bg-foreground');
		expect(verb.className).toContain('text-card');
		expect(verb.className.split(/\s+/)).not.toContain('bg-brand');
		destructive.unmount();

		const armed = render(Confirm, {
			props: {
				heading: 'h',
				onConfirm: () => {},
				onClose: () => {}
			}
		});
		// The destructive question carries the danger tile; the plain one
		// carries the neutral help tile (frame 07's two head icons).
		expect(armed.getByRole('alertdialog').innerHTML).toContain('text-danger');
	});
});
