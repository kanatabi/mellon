// The More sheet's close contract (review round 2, updated for the
// redesign): a user close (X, Escape, backdrop) must land focus on the dock's
// More button, not on <body>. Bits UI restores focus to whatever held it
// before the sheet opened, so the sheet takes over through its
// close-auto-focus hook. This mounts the REAL layout with the REAL More sheet
// (matchMedia forced below lg) and the REAL dock.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page } from '$app/state';
import Fixture from './layout-toggle-fixture.svelte';

const originalMatchMedia = window.matchMedia;

beforeAll(() => {
	// IsMobile reads this at construction; report the phone/tablet band so
	// AppSidebar renders the More sheet the dock opens.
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

async function openMore() {
	render(Fixture);
	const more = screen.getByRole('button', { name: 'More' });
	await fireEvent.click(more);
	await settle();
	return { more, dialog: screen.getByRole('dialog') as HTMLElement };
}

describe('the More sheet close-autofocus', () => {
	it('targets the More sheet, not the old sidebar drawer', async () => {
		const { dialog } = await openMore();

		expect(dialog.hasAttribute('data-more-sheet')).toBe(true);
		expect(dialog.querySelector('[data-slot="sidebar"]')).toBeNull();
	});

	it('returns focus to More after the X closes the sheet', async () => {
		const { more, dialog } = await openMore();

		await fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
		expect(more.getAttribute('aria-expanded')).toBe('false');
	});

	it('returns focus to More after Escape closes the sheet', async () => {
		const { more } = await openMore();

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
	});

	it('returns focus to More after a backdrop press closes the sheet', async () => {
		const { more } = await openMore();
		const overlay = document.querySelector('[data-slot="sheet-overlay"]') as HTMLElement;

		// happy-dom gives every node a zero-size rect, so the outside-click
		// check needs coordinates beyond it (Bits compares clientX/Y to the
		// dialog rect).
		await fireEvent.pointerDown(overlay, {
			button: 0,
			pointerType: 'mouse',
			clientX: -10,
			clientY: -10
		});
		await fireEvent.click(overlay);
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
	});

	it('keeps Ctrl+B opening the mobile navigation, now the More sheet', async () => {
		render(Fixture);
		const more = screen.getByRole('button', { name: 'More' });

		// Opened through the global shortcut, away from More: the focus
		// return must not depend on the opener still holding focus.
		await fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
		await settle();
		expect(screen.getByRole('dialog').hasAttribute('data-more-sheet')).toBe(true);
		expect(document.activeElement).not.toBe(more);

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		await settle();

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(more);
	});
});
