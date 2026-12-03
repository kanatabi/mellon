// The formatting toolbar — the compose typing state's seven template doors
// (DESIGN-PORTAL §5.4/§6.6): 44px targets, templates only, and the editor
// keeps focus through a tap (mousedown swallowed).
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import FormattingToolbar from './FormattingToolbar.svelte';

const labels = ['Bold', 'Italic', 'Heading 2', 'List', 'Quote', 'Link', 'Image'];

describe('the formatting toolbar', () => {
	it('renders the seven template doors, each a labelled 44px touch target', () => {
		const { getByRole } = render(FormattingToolbar, { props: { onapply: () => {} } });
		const bar = getByRole('group', { name: 'Markdown formatting' });
		for (const label of labels) {
			const btn = getByRole('button', { name: label });
			expect(btn.className).toContain('touch-target');
			expect(btn.className).toContain('size-11');
		}
		expect(bar.querySelectorAll('button')).toHaveLength(7);
	});

	it('reports the door that was tapped — one onapply per button', async () => {
		const onapply = vi.fn();
		const { getByRole } = render(FormattingToolbar, { props: { onapply } });
		const kinds = ['bold', 'italic', 'heading', 'list', 'quote', 'link', 'image'];
		for (let i = 0; i < labels.length; i++) {
			getByRole('button', { name: labels[i] }).click();
			expect(onapply).toHaveBeenLastCalledWith(kinds[i]);
		}
		expect(onapply).toHaveBeenCalledTimes(7);
	});

	it('captures the selection on first contact, before the click applies', () => {
		const oncapture = vi.fn();
		const onapply = vi.fn();
		const { getByRole } = render(FormattingToolbar, { props: { onapply, oncapture } });
		const btn = getByRole('button', { name: 'Bold' });
		btn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(oncapture).toHaveBeenCalledTimes(1);
		expect(onapply).not.toHaveBeenCalled(); // capture never applies
		btn.dispatchEvent(new Event('touchstart', { bubbles: true }));
		expect(oncapture).toHaveBeenCalledTimes(2);
		btn.click();
		expect(onapply).toHaveBeenCalledWith('bold');
	});

	it('swallows mousedown so the editor never blurs mid-typing', async () => {
		const { getByRole } = render(FormattingToolbar, { props: { onapply: () => {} } });
		const btn = getByRole('button', { name: 'Bold' });
		const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		btn.dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
	});

	it('fits the phone band: cancels the shell padding, no min gap, 44px doors (40 at <=350)', () => {
		const { getByRole } = render(FormattingToolbar, { props: { onapply: () => {} } });
		const bar = getByRole('group', { name: 'Markdown formatting' });
		// full-bleed to the content box: cancels the shell's 16px (<sm) /
		// 24px (sm) padding without escaping the main's scroll clip
		expect(bar.className).toContain('-mx-4');
		expect(bar.className).toContain('sm:-mx-6');
		// no min gap: justify-between owns the leftover space
		expect(bar.className).not.toContain('gap-1');
		// 6px gutters: the band starts at the content box, so the first/last
		// doors still sit ~19px from the screen edges at 390
		expect(bar.className).toContain('px-1.5');
		// tiny phones (<=350 viewport / <=292px column) drop to 40px visible
		// boxes; touch-target keeps the 44px hit frame
		const bold = getByRole('button', { name: 'Bold' });
		expect(bold.className).toContain('@max-[18.25rem]/editor:size-10');
		// the arithmetic the classes encode (viewport - 24 mx - 2 border):
		// 390 -> 364 - 12 gutters = 352 >= 308; 360 -> 334 - 12 = 322; the
		// 320 fallback: 294 - 12 = 282 >= 7 * 40
		expect(390 - 24 - 2 - 12).toBeGreaterThanOrEqual(7 * 44);
		expect(360 - 24 - 2 - 12).toBeGreaterThanOrEqual(7 * 44);
		expect(320 - 24 - 2 - 12).toBeGreaterThanOrEqual(7 * 40);
	});
});
