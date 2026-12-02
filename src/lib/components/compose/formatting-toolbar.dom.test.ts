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

	it('swallows mousedown so the editor never blurs mid-typing', async () => {
		const { getByRole } = render(FormattingToolbar, { props: { onapply: () => {} } });
		const btn = getByRole('button', { name: 'Bold' });
		const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		btn.dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
	});
});
