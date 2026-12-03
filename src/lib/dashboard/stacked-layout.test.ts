// The stacked (phone) dashboard must not reserve the desktop span: the
// entry's height is inline (the grid span), so the max-width rule has to
// release it and let the card hug its rows. happy-dom has no layout
// engine, so this is the CSS text guard for that rule (the same pattern
// as the touch-target utilities); the DOM fit itself is pinned in
// home-page.dom.test.ts and needs-you/rows.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cardBodyHeightPx, spanHeightPx } from './layout.ts';
import { NEED_BADGE_HEIGHT_PX, NEED_ROW_HEIGHT_PX } from './widgets/needs-you/rows.ts';

const css = readFileSync(new URL('../../routes/layout.css', import.meta.url), 'utf8');

/** The `max-width: 767px` stack block (the dashboard's phone layout). */
function stackedBlock(): string {
	const start = css.indexOf('@media (max-width: 767px)');
	expect(start).toBeGreaterThan(-1);
	const end = css.indexOf('\n}\n', start);
	expect(end).toBeGreaterThan(start);
	return css.slice(start, end + 1);
}

describe('the stacked dashboard (phone)', () => {
	it('releases the entry height so each card hugs its content — no reserved span', () => {
		const block = stackedBlock();
		expect(block).toContain('[data-widget-entry]');
		expect(block).toContain('position: static !important');
		expect(block).toContain('height: auto !important');
	});

	it('the auto card is the content plus the shared chrome — 10px shorter than the desktop span', () => {
		const content = 3 * NEED_ROW_HEIGHT_PX + NEED_BADGE_HEIGHT_PX;
		const auto = spanHeightPx(4) - (cardBodyHeightPx(4) - content);
		expect(content).toBe(148);
		expect(auto).toBe(214); // 148 content + 66 chrome
		expect(auto).toBeLessThan(spanHeightPx(4)); // no desktop dead space on phone
	});
});
