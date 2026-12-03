// The recovered banner — the autosave recovery state (DESIGN-PORTAL
// §5.4/§7): spec copy, stale clause, one row, equal 40px visible heights
// (Discard quiet but height-matched), and the 44px hit frames.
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

	it('paints ONE equal visible height on all three verbs, with 44px hit frames', async () => {
		const { getByRole } = mount();
		const review = getByRole('button', { name: 'Review' });
		const restore = getByRole('button', { name: 'Restore' });
		const discard = getByRole('button', { name: 'Discard' });
		// owner QA: the 36-vs-40 pair read as a bug — all three carry the
		// frame's primary height (40px). happy-dom computes no layout, so the
		// ONE height token per button IS the rendered contract (a browser
		// measurement of this mount is 40px for every verb).
		const heightToken = (btn: HTMLElement) => /(?:^|\s)(h-\S+)/.exec(btn.className)?.[1] ?? '';
		expect([review, restore, discard].map(heightToken)).toEqual(['h-10', 'h-10', 'h-10']);
		// quiet = no fill, no box — text on the banner's surface, still 40 high
		expect(discard.className).not.toContain('bg-brand');
		expect(discard.className).not.toContain('border');
		// the invisible 44px (48dp coarse) hit frame on every action
		for (const btn of [review, restore, discard]) {
			expect(btn.className).toContain('touch-target');
			expect(btn.className).toContain('items-center');
		}
		// the banner's compact anatomy: 10px padding, one 40px row
		const banner = getByRole('status');
		expect(banner.className).toContain('p-2.5');
		expect(banner.className).toContain('gap-2');
		await settle();
	});

	it('keeps the message and the three verbs on ONE row (owner QA 2026-12-03)', async () => {
		const { getByRole } = mount();
		const banner = getByRole('status');
		// the row direction is the contract: the old `flex-col` stacked the
		// actions under the message (two rows of chrome on the phone)
		expect(banner.className).toContain('flex-row');
		expect(banner.className).not.toContain('flex-col');
		const message = banner.querySelector('p')!;
		const actions = banner.querySelector(':scope > div')!;
		expect(message.nextElementSibling).toBe(actions);
		// the message yields; the actions never shrink or wrap
		expect(message.className).toContain('min-w-0');
		expect(actions.className).toContain('shrink-0');
		expect(actions.querySelectorAll('button')).toHaveLength(3);
		await settle();
	});
});
