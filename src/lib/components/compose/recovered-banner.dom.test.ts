// The recovered banner — the autosave recovery state (DESIGN-PORTAL
// §5.4/§7): spec copy, stale clause, and the touch contract — Review 36
// visible, Restore 40, Discard quiet, all carrying the 44px hit frame.
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import RecoveredBanner from './RecoveredBanner.svelte';

/** Let the banner's fade-in run out before teardown — happy-dom's
 *  Animation.cancel throws on a mid-flight abort, and an unhandled
 *  rejection fails the whole file. */
const settle = () => new Promise((r) => setTimeout(r, 200));

function mount(over: Record<string, unknown> = {}) {
	return render(RecoveredBanner, {
		props: {
			stamp: '14:02',
			onreview: () => {},
			onrestore: () => {},
			ondiscard: () => {},
			...over
		}
	});
}

describe('the recovered banner', () => {
	it('carries the spec copy with the buffer stamp', async () => {
		const { getByRole } = mount();
		const banner = getByRole('status');
		expect(banner.textContent).toContain('Recovered unsaved changes from 14:02.');
		await settle();
	});

	it('keeps the honest stale clause when head moved on', async () => {
		const { getByRole } = mount({ stale: true });
		expect(getByRole('status').textContent).toContain('The post was saved elsewhere since.');
		await settle();
	});

	it('fires exactly its own verb — Review, Restore, Discard', async () => {
		const onreview = vi.fn();
		const onrestore = vi.fn();
		const ondiscard = vi.fn();
		const { getByRole } = mount({ stamp: '09:15', onreview, onrestore, ondiscard });
		getByRole('button', { name: 'Review' }).click();
		expect(onreview).toHaveBeenCalledTimes(1);
		getByRole('button', { name: 'Restore' }).click();
		expect(onrestore).toHaveBeenCalledTimes(1);
		getByRole('button', { name: 'Discard' }).click();
		expect(ondiscard).toHaveBeenCalledTimes(1);
		await settle();
	});

	it('paints the §5.5 touch contract: Review 36, Restore 40, Discard quiet, 44px hit frames', async () => {
		const { getByRole } = mount();
		const review = getByRole('button', { name: 'Review' });
		const restore = getByRole('button', { name: 'Restore' });
		const discard = getByRole('button', { name: 'Discard' });
		// the visible boxes (§5.4): Review 36, Restore 40, Discard quiet
		expect(review.className).toContain('h-9');
		expect(restore.className).toContain('h-10');
		// quiet = no fill, no box — text on the banner's surface
		expect(discard.className).not.toContain('bg-brand');
		expect(discard.className).not.toContain('border');
		// the invisible 44px (48dp coarse) hit frame on every action
		for (const btn of [review, restore, discard]) {
			expect(btn.className).toContain('touch-target');
		}
		// the banner's 84px anatomy: 10px padding + 16px line + 8px gap + 40px row
		const banner = getByRole('status');
		expect(banner.className).toContain('p-2.5');
		expect(banner.className).toContain('gap-2');
		await settle();
	});
});
