// The stacked (phone) dashboard must not reserve the desktop span: the
// entry's height is inline (the grid span), so the max-width rule has to
// release THE ENTRY and let the card hug its rows. happy-dom has no
// layout engine, so this is a CSS text guard on that rule body (the same
// pattern as platform-touch.test.ts); the DOM fit is pinned in
// home-page.dom.test.ts and needs-you/rows.test.ts.
//
// The slice is deliberate: the sibling `[data-dashboard-grid]` rule also
// sets `height: auto !important`, so a whole-block assertion would stay
// green if the entry's line were deleted. This guard reads the entry
// rule's own braces; the negative control (deleting that line) fails.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CARD_BORDER_PX,
	CARD_GAP_PX,
	CARD_HEADER_PX,
	CARD_PAD_PX,
	cardBodyHeightPx,
	spanHeightPx
} from './layout.ts';
import { needsYouBodyHeightPx } from './widgets/needs-you/rows.ts';

const css = readFileSync(new URL('../../routes/layout.css', import.meta.url), 'utf8');

/** The `max-width: 767px` stack block (the dashboard's phone layout). */
function stackedBlock(): string {
	const start = css.indexOf('@media (max-width: 767px)');
	expect(start, '@media (max-width: 767px) missing from layout.css').toBeGreaterThan(-1);
	const end = css.indexOf('\n}\n', start);
	expect(end, 'the stack block is not closed').toBeGreaterThan(start);
	return css.slice(start, end + 1);
}

/** ONLY the `[data-widget-entry]` rule body inside the stack block. */
function stackedEntryRule(): string {
	const block = stackedBlock();
	const match = block.match(/\[data-widget-entry\]\s*\{([^}]*)\}/);
	expect(match, '[data-widget-entry] rule missing from the stack block').not.toBeNull();
	return match![1];
}

describe('the stacked dashboard (phone)', () => {
	it('releases the ENTRY height (not just the canvas) so each card hugs its rows', () => {
		const rule = stackedEntryRule();
		// the entry is the element whose inline height is the desktop span;
		// the canvas rule's auto height must not satisfy this assertion
		expect(rule).toMatch(/height:\s*auto\s*!important/);
		// stacking is a prerequisite for auto height: static, full width
		expect(rule).toContain('position: static !important');
		expect(rule).toContain('width: 100% !important');
	});

	it('the auto card is content + chrome — 10px shorter than the desktop span', () => {
		const content = needsYouBodyHeightPx(3);
		const chrome = 2 * (CARD_BORDER_PX + CARD_PAD_PX) + CARD_HEADER_PX + CARD_GAP_PX;
		const auto = content + chrome;
		expect(content).toBe(148);
		expect(chrome).toBe(66);
		expect(auto).toBe(214);
		// the phone hug is the desktop span minus the desktop's unused body
		// space — the two numbers move together, never a hardcoded 214
		expect(spanHeightPx(4) - auto).toBe(cardBodyHeightPx(4) - content);
		expect(auto).toBeLessThan(spanHeightPx(4));
	});
});
