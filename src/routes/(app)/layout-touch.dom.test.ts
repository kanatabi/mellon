// The shell's touch and naming foundation (PLAN §5.3, DESIGN-PORTAL §5.5/§8):
// the mobile icon controls keep their designed visible box, carry the 44px
// touch overlay from layout.css, and every icon-only control has an
// accessible name. Rendered through the REAL layout so the wiring is tested
// where it ships, not on a copy.
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './layout-toggle-fixture.svelte';

function classTokens(el: Element): string[] {
	return el.className.split(/\s+/);
}

function control(container: HTMLElement, name: string): HTMLElement {
	const el = container.querySelector<HTMLElement>(`[aria-label="${name}"]`);
	expect(el, `control named "${name}"`).toBeTruthy();
	return el as HTMLElement;
}

describe('the shell icon controls', () => {
	it('name every icon-only control (no unnamed mobile buttons)', () => {
		const { container } = render(Fixture);
		// the layout renders all four; the breakpoint classes decide which is
		// visible at a given width — the NAME must exist at every width.
		for (const name of ['Open navigation', 'Search', 'Notifications', 'Account menu for probe']) {
			expect(control(container, name)).toBeTruthy();
		}
	});

	it('carries the 44px touch frame on the mobile-only controls', () => {
		const { container } = render(Fixture);
		for (const name of ['Open navigation', 'Search']) {
			expect(classTokens(control(container, name))).toContain('touch-target');
		}
	});

	it('carries the mobile-only frame on controls that also live on desktop', () => {
		const { container } = render(Fixture);
		for (const name of ['Notifications', 'Account menu for probe']) {
			const tokens = classTokens(control(container, name));
			expect(tokens).toContain('max-lg:touch-target');
			// desktop keeps its own target: no unscoped overlay
			expect(tokens).not.toContain('touch-target');
		}
	});

	it('keeps the visible boxes the design sized', () => {
		const { container } = render(Fixture);
		// 36px topbar controls stay 36px; the frame is the overlay, never a size
		expect(classTokens(control(container, 'Search'))).toContain('size-9');
		expect(classTokens(control(container, 'Notifications'))).toContain('size-9');
		expect(classTokens(control(container, 'Account menu for probe'))).toContain('h-9');
		// the hamburger keeps the rail block's 28px icon box, not a 44px one
		expect(classTokens(control(container, 'Open navigation'))).toContain('size-7');
		expect(classTokens(control(container, 'Open navigation'))).not.toContain('size-11');
	});

	it('puts the OS top inset on the topbar (and no fake status bar)', () => {
		const { container } = render(Fixture);
		const header = container.querySelector('header');
		expect(header).toBeTruthy();
		// min-h, not h: the inset adds height instead of squeezing the 56px row
		expect(classTokens(header as HTMLElement)).toContain('safe-top');
		expect(classTokens(header as HTMLElement)).toContain('min-h-14');
	});
});

describe('the mobile nav sheet', () => {
	it('pads from the BOTTOM safe area, not the left one', () => {
		// the sheet is inset-y-0 (full height): its last row sits under the
		// home indicator unless the bottom band follows the bottom inset. The
		// class string lands on the sidebar container in the desktop tree and
		// on the sheet content below lg — one source, both branches.
		const { container } = render(Fixture);
		const root = container.querySelector('[data-slot="sidebar-container"]');
		expect(root).toBeTruthy();
		const tokens = classTokens(root as HTMLElement).join(' ');
		expect(tokens).toContain('env(safe-area-inset-bottom)');
		expect(tokens).not.toContain('pb-[calc(1.25rem+env(safe-area-inset-left))]');
	});
});
