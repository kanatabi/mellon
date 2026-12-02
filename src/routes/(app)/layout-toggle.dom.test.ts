// The two-click bug, pinned (S2 round): the layout's onOpenChange wrapped
// navRail.setOpen in a SECOND negation (the rail's setter already stores the
// inverse of its open parameter), so `collapsed` ended up == open — the
// toggle inverted, and with the writable-derived override semantics the
// visible behavior became state-dependent (the owner's "collapses only on
// the second click"). This drives the REAL layout's footer toggle and
// asserts one click = one flip, in both directions, with persistence
// following every click.
//
// Rail E (DESIGN-PORTAL §4.1) starts the nav rail COLLAPSED on a fresh visit,
// so the first click here EXPANDS — the second collapses again.
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it } from 'vitest';
import { navRail } from '#lib/rails.svelte.ts';
import Fixture from './layout-toggle-fixture.svelte';

function railState(): string | undefined {
	return document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state') ?? undefined;
}

describe('the rail toggle loop (one click, one flip)', () => {
	it('starts collapsed, then flips on EVERY click and persists each time', async () => {
		const { getByRole } = render(Fixture);

		// fresh visit: the design's 56px rail
		expect(railState()).toBe('collapsed');
		expect(navRail.collapsed).toBe(true);

		// click 1 — expand, immediately
		getByRole('button', { name: 'Expand sidebar' }).click();
		await tick();
		expect(railState()).toBe('expanded');
		expect(navRail.collapsed).toBe(false);
		expect(localStorage.getItem('mellon.rail.nav')).toBe('0');

		// click 2 — collapse again (the bug left the second click doing nothing)
		getByRole('button', { name: 'Collapse' }).click();
		await tick();
		expect(railState()).toBe('collapsed');
		expect(navRail.collapsed).toBe(true);
		expect(localStorage.getItem('mellon.rail.nav')).toBe('1');
	});
});
