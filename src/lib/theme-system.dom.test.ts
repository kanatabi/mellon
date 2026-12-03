// The mode preferences (frame 01 User menu, 2026-12-03): light, dark and
// the real `system` mode. These exercise the runtime seam — the cookie keeps
// the PREFERENCE, while data-mode always carries the resolved light|dark the
// CSS keys on, and a matchMedia listener re-resolves when the OS flips.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
	SYSTEM_DARK_QUERY,
	resolveMode,
	setTheme,
	syncThemeFromServer,
	themeState,
	watchSystemMode
} from './theme-state.svelte.ts';

const originalMatchMedia = window.matchMedia;
let osDark = false;
const listeners = new Set<(event: MediaQueryListEvent) => void>();

function fakeMedia(query: string): MediaQueryList {
	return {
		get matches() {
			return query === SYSTEM_DARK_QUERY ? osDark : false;
		},
		media: query,
		onchange: null,
		addEventListener: (type: string, cb: (event: MediaQueryListEvent) => void) => {
			if (type === 'change') listeners.add(cb);
		},
		removeEventListener: (type: string, cb: (event: MediaQueryListEvent) => void) => {
			if (type === 'change') listeners.delete(cb);
		},
		addListener: (cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
		removeListener: (cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
		dispatchEvent: () => false
	} as unknown as MediaQueryList;
}

function flipOs(dark: boolean) {
	osDark = dark;
	const event = { matches: dark, media: SYSTEM_DARK_QUERY } as MediaQueryListEvent;
	for (const cb of listeners) cb(event);
}

beforeEach(() => {
	osDark = false;
	listeners.clear();
	window.matchMedia = ((query: string) => fakeMedia(query)) as typeof window.matchMedia;
	document.cookie = 'theme=; path=/; max-age=0';
	syncThemeFromServer({ theme: 'portal', mode: 'light' });
});

afterAll(() => {
	window.matchMedia = originalMatchMedia;
});

describe('system mode resolution', () => {
	it('resolves system against prefers-color-scheme at call time', () => {
		expect(resolveMode('system')).toBe('light');
		osDark = true;
		expect(resolveMode('system')).toBe('dark');
		// explicit preferences never consult the OS
		expect(resolveMode('light')).toBe('light');
		expect(resolveMode('dark')).toBe('dark');
	});

	it('the store keeps the preference and exposes the resolved paint', () => {
		osDark = true;
		syncThemeFromServer({ theme: 'portal', mode: 'system' });
		expect(themeState.mode).toBe('system');
		expect(themeState.resolvedMode).toBe('dark');
	});

	it('persists `system` in the composite cookie and paints the resolved mode', () => {
		osDark = true;
		setTheme('portal', 'system');
		expect(themeState.mode).toBe('system');
		expect(themeState.resolvedMode).toBe('dark');
		expect(document.documentElement.dataset.mode).toBe('dark');
		expect(document.cookie).toContain('theme=portal-system');
	});

	it('keeps persisted light/dark preferences byte-for-byte', () => {
		setTheme('portal', 'light');
		expect(document.documentElement.dataset.mode).toBe('light');
		expect(document.cookie).toContain('theme=portal-light');

		setTheme('portal', 'dark');
		expect(document.documentElement.dataset.mode).toBe('dark');
		expect(document.cookie).toContain('theme=portal-dark');
	});

	it('follows the OS only while the preference is system', () => {
		watchSystemMode();
		setTheme('portal', 'system');
		expect(themeState.resolvedMode).toBe('light');

		flipOs(true);
		expect(themeState.resolvedMode).toBe('dark');
		expect(document.documentElement.dataset.mode).toBe('dark');
		expect(document.cookie).toContain('theme=portal-system');

		// an explicit preference ignores later OS flips
		setTheme('portal', 'light');
		flipOs(false);
		flipOs(true);
		expect(themeState.resolvedMode).toBe('light');
		expect(document.documentElement.dataset.mode).toBe('light');
	});
});
