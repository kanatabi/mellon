// The root layout's theme load: it stores the user's PREFERENCE, but clamps
// an unavailable one before the pre-paint script runs — `system` must never
// reach a one-palette theme (no light block exists to paint before the client
// could correct it).
import { describe, expect, it } from 'vitest';
import { load } from './+layout.server.ts';

function themeFor(cookie: string | undefined) {
	const event = {
		cookies: { get: (name: string) => (name === 'theme' ? cookie : undefined) }
	} as never;
	return (load(event) as { theme: { theme: string; mode: string } }).theme;
}

describe('the layout theme load', () => {
	it('passes a supported preference through untouched', () => {
		expect(themeFor('portal-system')).toEqual({ theme: 'portal', mode: 'system' });
		expect(themeFor('portal-dark')).toEqual({ theme: 'portal', mode: 'dark' });
		expect(themeFor(undefined)).toEqual({ theme: 'portal', mode: 'light' });
	});

	it('clamps system on a one-palette theme before first paint', () => {
		// anp-rosepine is dark-only: system would otherwise paint light first
		expect(themeFor('anp-rosepine-system')).toEqual({ theme: 'anp-rosepine', mode: 'dark' });
		expect(themeFor('anp-rosepine-light')).toEqual({ theme: 'anp-rosepine', mode: 'dark' });
	});

	it('leaves an unknown custom theme on the both-modes assumption', () => {
		expect(themeFor('custom-midnight-system')).toEqual({
			theme: 'custom-midnight',
			mode: 'system'
		});
	});
});
