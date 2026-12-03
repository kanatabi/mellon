// The preview engine's dark decision (owner QA 2026-12-03, deferred item):
// mermaid read `data-theme` (the palette FAMILY) instead of `data-mode` (the
// resolved light|dark), so a custom dark palette painted a light diagram.
import { afterEach, describe, expect, it } from 'vitest';
import { isDarkMode } from './mermaid-preview.ts';

afterEach(() => {
	delete document.documentElement.dataset.theme;
	delete document.documentElement.dataset.mode;
});

describe('mermaid theme resolution', () => {
	it('reads the resolved mode from data-mode, not the palette family', () => {
		document.documentElement.dataset.theme = 'portal';
		document.documentElement.dataset.mode = 'dark';
		expect(isDarkMode()).toBe(true);

		// a family literally named dark in LIGHT mode must not get dark mermaid
		document.documentElement.dataset.theme = 'dark';
		document.documentElement.dataset.mode = 'light';
		expect(isDarkMode()).toBe(false);

		// every custom palette family is mode-agnostic
		document.documentElement.dataset.theme = 'custom-amethyst';
		document.documentElement.dataset.mode = 'dark';
		expect(isDarkMode()).toBe(true);
		document.documentElement.dataset.mode = 'light';
		expect(isDarkMode()).toBe(false);
	});
});
