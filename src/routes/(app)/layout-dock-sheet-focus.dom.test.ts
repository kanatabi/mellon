// The button-level focus contract for the More door (review round 2): a user
// close (Escape, X, backdrop) must land focus on More, not on <body>. Bits UI
// restores focus to whatever held it before the sheet opened, so the shell
// takes over through the sheet's close-auto-focus hook. This mounts the REAL
// layout with the REAL mobile sheet (matchMedia forced below lg).
import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-toggle-fixture.svelte';

const originalMatchMedia = window.matchMedia;

beforeAll(() => {
	// IsMobile reads this at construction; report the phone/tablet band so
	// AppSidebar renders the sheet branch the dock opens.
	window.matchMedia = ((query: string) =>
		({
			matches: query.includes('max-width: 1023px'),
			media: query,
			onchange: null,
			addEventListener: () => {},
			removeEventListener: () => {},
			addListener: () => {},
			removeListener: () => {},
			dispatchEvent: () => false
		}) as unknown as MediaQueryList) as typeof window.matchMedia;
});

afterAll(() => {
	window.matchMedia = originalMatchMedia;
});

afterEach(() => {
	page.url = new URL('http://localhost/');
});

async function settle() {
	await tick();
	await new Promise((resolve) => setTimeout(resolve, 400));
}

describe('the More sheet close-autofocus', () => {
	it('returns focus to More after Escape closes a Ctrl+B-opened sheet', async () => {
		render(Fixture);
		const more = screen.getByRole('button', { name: 'More' });

		// Open through the global sidebar shortcut, exactly the repro: focus
		// was NOT on More, so Bits's pre-focus memory is not the button.
		await fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
		await settle();
		expect(screen.getByRole('dialog')).toBeTruthy();
		expect(document.activeElement).not.toBe(more);

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
	});

	it('returns focus to More after the sheet is opened from More and dismissed', async () => {
		render(Fixture);
		const more = screen.getByRole('button', { name: 'More' });

		await fireEvent.click(more);
		await settle();
		expect(screen.getByRole('dialog')).toBeTruthy();

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
	});
});
