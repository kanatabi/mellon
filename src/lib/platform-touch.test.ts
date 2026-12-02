// The cross-platform touch contract (DESIGN-PORTAL §5.5, PLAN §5.3) lives in
// layout.css as two utilities; vitest runs node here, so this is a text guard
// on the RULES, not a rendering test. The DOM tests prove the shell and the
// button family carry the classes; this one proves what the classes mean:
// visible box untouched, 44px hit frame, 48dp on coarse pointers, safe-area
// env() with no phone-chrome imitations.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../routes/layout.css', import.meta.url), 'utf8');

/** The slice between two `@utility` definitions (the rule itself, no prose). */
function utility(name: string, next: string): string {
	const start = css.indexOf(`@utility ${name}`);
	const end = css.indexOf(`@utility ${next}`);
	expect(start, `@utility ${name} missing from layout.css`).toBeGreaterThan(-1);
	expect(end, `@utility ${next} missing from layout.css`).toBeGreaterThan(start);
	return css.slice(start, end);
}

const touch = utility('touch-target', 'safe-top');
const safeTop = utility('safe-top', 'safe-bottom');
const safeBottom = utility('safe-bottom', 'shimmer');

describe('the touch-target utility', () => {
	it('keeps the hit frame invisible and outside layout', () => {
		// the overlay must be an absolutely positioned ::after — no padding,
		// no size on the target itself, so the visible control cannot grow
		expect(touch).toContain('&::after');
		expect(touch).toContain('position: absolute');
		expect(touch).toContain('background: transparent');
		expect(touch).not.toContain('padding');
		expect(touch).not.toMatch(/(^|[^-\w])(width|height):\s*\d/m); // no sizes on the target
	});

	it('is at least 44×44, and 48 under a coarse pointer (48dp)', () => {
		expect(touch).toContain('width: max(100%, 2.75rem)'); // 44px
		expect(touch).toContain('height: max(100%, 2.75rem)');
		expect(touch).toMatch(/@media \(pointer: coarse\)/);
		expect(touch).toContain('width: max(100%, 3rem)'); // 48dp
		expect(touch).toContain('height: max(100%, 3rem)');
	});

	it('centres the frame on the control so the visible box stays put', () => {
		expect(touch).toContain('top: 50%');
		expect(touch).toContain('left: 50%');
		expect(touch).toContain('translate(-50%, -50%)');
	});
});

describe('the safe-area utilities', () => {
	it('pads from the OS insets and nothing else', () => {
		expect(safeTop).toContain('padding-top: max(0px, env(safe-area-inset-top))');
		expect(safeBottom).toContain('padding-bottom: max(0px, env(safe-area-inset-bottom))');
		// no drawn status bar, home indicator or keyboard: the utilities only
		// consume what the platform reports (env() is 0 without an inset)
		for (const rule of [safeTop, safeBottom]) {
			expect(rule).not.toMatch(/height|background|content:/);
		}
	});
});
