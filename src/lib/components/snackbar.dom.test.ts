// The snackbar's card (frame 01 Snackbars): one standing flash, the kind's
// tile, the title/description lines, the in-card accent action, and the
// dismiss. The flash MODULE's lifetimes are pinned in flash.dom.test.ts;
// this file pins what the card renders and does.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Snackbar from './Snackbar.svelte';
import { dismissFlash, flash } from '#lib/flash.svelte.ts';

// happy-dom's Web Animations cancel throws when the card unmounts mid-fly;
// the slide is not what this file measures — stub it to instant.
vi.mock('svelte/transition', () => ({
	fly: () => ({ duration: 0 })
}));

afterEach(() => {
	dismissFlash();
});

function card() {
	return document.querySelector('[role="alert"], [role="status"]') as HTMLElement;
}

describe('the snackbar card', () => {
	it('the ok card: status role, the quiet brand tile, title and description', () => {
		flash({ kind: 'ok', title: 'Budget saved', description: 'Allocation updated for December.' });
		render(Snackbar);
		const el = card();
		expect(el.getAttribute('role')).toBe('status');
		expect(el.textContent).toContain('Budget saved');
		expect(el.textContent).toContain('Allocation updated for December.');
		// The frame's tile grammar: ok rides the quiet brand surface.
		expect(el.querySelector('.bg-accent-subtle')).toBeTruthy();
		expect(el.querySelector('.text-diff-add')).toBeTruthy();
	});

	it('the danger card is an alert on the muted tile', () => {
		flash({
			kind: 'danger',
			title: "Couldn't publish post",
			description: 'pinned at v13 — unpin first'
		});
		render(Snackbar);
		const el = card();
		expect(el.getAttribute('role')).toBe('alert');
		expect(el.textContent).toContain('pinned at v13 — unpin first');
		expect(el.querySelector('.bg-muted')).toBeTruthy();
		expect(el.querySelector('.text-danger')).toBeTruthy();
	});

	it("the action is the frame's accent text link: it runs and retires the card", async () => {
		const run = vi.fn();
		flash({
			kind: 'warn',
			title: 'Save conflict',
			description: 'someone saved first',
			action: { label: 'Review diff', run }
		});
		render(Snackbar);
		const action = screen.getByRole('button', { name: 'Review diff' });
		// The accent link carries no border — it is text, not a chip.
		expect(action.className).not.toContain('border');
		await fireEvent.click(action);
		expect(run).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(card()).toBeNull());
	});

	it('the dismiss button retires the card', async () => {
		flash({ kind: 'ok', title: 'Saved' });
		render(Snackbar);
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
		await waitFor(() => expect(card()).toBeNull());
	});
});
