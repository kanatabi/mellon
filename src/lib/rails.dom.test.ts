// Rail E's pre-paint contract (review round 2): the stored state must be
// known BEFORE hydration, not adopted by a mount effect. The class reads
// localStorage in its constructor; AppSidebar's inline parser-time script
// stamps the same key onto the SSR markup (tested in app-sidebar.dom.test.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { Rail } from './rails.svelte.ts';

const KEY = 'mellon.rail.probe';

describe('rail preference adoption', () => {
	beforeEach(() => localStorage.removeItem(KEY));

	it('reads the stored value at construction, before any effect runs', () => {
		localStorage.setItem(KEY, '0');
		expect(new Rail('probe', true).collapsed).toBe(false);

		localStorage.setItem(KEY, '1');
		expect(new Rail('probe', false).collapsed).toBe(true);
	});

	it('keeps the per-rail default when the browser has no key', () => {
		expect(new Rail('probe', true).collapsed).toBe(true);
		expect(new Rail('probe').collapsed).toBe(false);
	});

	it('persists the open value through setOpen', () => {
		const rail = new Rail('probe');
		rail.setOpen(false);
		expect(localStorage.getItem(KEY)).toBe('1');
		rail.setOpen(true);
		expect(localStorage.getItem(KEY)).toBe('0');
	});
});
