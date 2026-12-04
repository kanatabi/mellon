// The photo-detail page MOUNTS — the v4.0.0 production 500 was a hydration
// throw (`bind:ref={undefined}` against Button's `ref = $bindable(null)`),
// invisible to every gate: SSR never runs bindings, build doesn't execute,
// and no test constructed the page. A route-mount smoke is the layer that
// catches this class. (users-page.dom.test.ts is the pattern.)
//
// The fidelity round adds the page header (parent hop, title line, page
// verbs), the contained preview with its viewer toolbar, and the frame's
// metadata rail — the metadata FORM and its save-enable logic stay under test.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fixture from './photo-page-fixture.svelte';

// happy-dom has no layout: give ResizeObserver a deterministic 400×300 content
// box so the fitted stage is 400×300 for the 4×3 fixture.
const originalResizeObserver = globalThis.ResizeObserver;

class ResizeObserverStub {
	private cb: ResizeObserverCallback;

	constructor(cb: ResizeObserverCallback) {
		this.cb = cb;
	}

	observe() {
		this.cb(
			[{ contentRect: { width: 400, height: 300 } } as ResizeObserverEntry],
			this as unknown as ResizeObserver
		);
	}

	unobserve() {}
	disconnect() {}
}

beforeAll(() => {
	globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
});

afterAll(() => {
	if (originalResizeObserver) globalThis.ResizeObserver = originalResizeObserver;
	else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
});

describe('the photo page mounts (the hydration-500 round)', () => {
	it('renders the preview canvas without throwing', () => {
		const { getByRole } = render(Fixture);
		expect(getByRole('img')).toBeTruthy(); // the darkroom canvas
	});
});

describe('the photo page — the EXIF block (Round B)', () => {
	it('shows the honest empty state when no EXIF was captured', () => {
		render(Fixture);
		expect(screen.getByText('no EXIF — uploaded before capture')).toBeTruthy();
	});

	it('renders the frame rows when a capture exists', () => {
		render(Fixture, {
			props: {
				exif: {
					takenAt: '2024-04-01T05:39:00Z',
					camera: 'Fujifilm X100VI',
					lens: '23mm f2',
					shutter: '1/250',
					iso: 640,
					aperture: 2.8
				}
			}
		});
		expect(screen.getByText('Camera')).toBeTruthy();
		expect(screen.getByText('Fujifilm X100VI')).toBeTruthy();
		expect(screen.getByText('1/250 · f/2.8 · ISO 640')).toBeTruthy();
		expect(screen.getByText('Taken')).toBeTruthy();
		expect(screen.queryByText('no EXIF — uploaded before capture')).toBeNull();
	});
});

describe('the photo page header (§14.4)', () => {
	it('names the photo and its dimensions/date, not the stored filename', () => {
		render(Fixture);
		expect(screen.getByRole('heading', { level: 1, name: 'a fixture photo' })).toBeTruthy();
		expect(screen.getByText('4×3 · created 21 Nov 2026')).toBeTruthy();

		const header = document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
		expect(header.textContent).not.toContain('hero.webp');
		expect(screen.queryByText('hero.webp')).toBeNull(); // the old canvas chip is gone
		expect(screen.getByText('4 × 3')).toBeTruthy(); // the canvas size chip stays
	});

	it('carries the page verbs: download, copy link, open image and details', () => {
		render(Fixture);
		expect(screen.getByRole('button', { name: /Download/ })).toBeTruthy();
		expect(screen.getAllByRole('button', { name: /Copy link/ }).length).toBeGreaterThan(0);
		const open = screen.getByRole('link', { name: 'Open image' });
		expect(open.getAttribute('href')).toBe('http://localhost/api/media/hero.webp');
		expect(open.getAttribute('target')).toBe('_blank');
		expect(screen.getByRole('button', { name: 'Open details' })).toBeTruthy();
	});

	it('puts the parent hop INLINE with the title row, not above it', () => {
		render(Fixture);
		const header = document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
		const row = header.querySelector<HTMLElement>('[data-slot="page-header-row"]')!;
		const lead = header.querySelector<HTMLElement>('[data-slot="page-header-lead"]')!;
		const back = screen.getByRole('link', { name: /Photos/ });
		const title = screen.getByRole('heading', { level: 1 });

		expect(lead.contains(back)).toBe(true);
		expect(lead.nextElementSibling?.contains(title)).toBe(true);
		expect(row.contains(back)).toBe(true);
		expect(row.contains(title)).toBe(true);
		// the old above-the-title crumb block must not come back
		expect(header.querySelector('[data-slot="page-header-meta"]')).toBeNull();
		expect(back.getAttribute('href')).toBe('/photos');
	});
});

describe('the preview canvas (contain, never cover)', () => {
	it('contains the image in a scrollable viewport by default', () => {
		render(Fixture);
		const image = screen.getByRole('img');
		const viewport = document.querySelector<HTMLElement>('[data-slot="photo-viewport"]')!;

		expect(image.classList.contains('object-contain')).toBe(true);
		expect(image.classList.contains('object-cover')).toBe(false);
		expect(image.dataset.fit).toBe('true');
		expect(viewport.classList.contains('overflow-auto')).toBe(true);
		expect(viewport.contains(image)).toBe(true);
	});

	// Chromium-verified (dev app + real lumen): at 150/200% the layout box
	// reaches both scroll extremes — scroll 0 shows the true top/left edge,
	// max scroll shows the trailing edge, for portrait and panorama.
	it('renders the frame toolbar with real zoom, fit/actual, copy and open controls', async () => {
		render(Fixture);
		await tick();
		const toolbar = screen.getByRole('toolbar', { name: 'Preview controls' });
		const image = screen.getByRole('img');
		const stage = document.querySelector<HTMLElement>('[data-slot="photo-stage"]')!;
		const viewport = document.querySelector<HTMLElement>('[data-slot="photo-viewport"]')!;
		const zoomIn = within(toolbar).getByRole('button', { name: 'Zoom in' });
		const zoomOut = within(toolbar).getByRole('button', { name: 'Zoom out' });

		const fit = within(toolbar).getByRole('button', { name: 'Fit to view' });
		const actual = within(toolbar).getByRole('button', { name: 'Actual size' });
		expect(fit.getAttribute('aria-pressed')).toBe('true');
		expect(actual.getAttribute('aria-pressed')).toBe('false');
		expect(within(toolbar).getByText('100%')).toBeTruthy();
		expect(within(toolbar).getByRole('button', { name: 'Copy image link' })).toBeTruthy();
		expect(stage.classList.contains('m-auto')).toBe(true);
		expect(stage.contains(image)).toBe(true);
		// the stub's 400×300 content box yields the 4×3 fitted box
		expect(stage.style.width).toBe('400px');
		expect(stage.style.height).toBe('300px');
		expect(stage.style.transform).toBe('');

		const open = within(toolbar).getByRole('link', { name: 'Open image in new tab' });
		expect(open.getAttribute('href')).toBe('http://localhost/api/media/hero.webp');
		expect(open.getAttribute('target')).toBe('_blank');

		// Fit zoom is LAYOUT: the fitted box grows; no transform is involved.
		await fireEvent.click(zoomIn);
		expect(within(toolbar).getByText('125%')).toBeTruthy();
		expect(stage.style.width).toBe('500px');
		expect(stage.style.height).toBe('375px');
		expect(stage.style.transform).toBe('');

		await fireEvent.click(zoomIn);
		expect(within(toolbar).getByText('150%')).toBeTruthy();
		expect(stage.style.width).toBe('600px');
		expect(stage.style.height).toBe('450px');
		expect(stage.style.transform).toBe('');

		await fireEvent.click(zoomOut);
		expect(within(toolbar).getByText('125%')).toBeTruthy();
		expect(stage.style.width).toBe('500px');

		await fireEvent.click(zoomOut);
		expect(within(toolbar).getByText('100%')).toBeTruthy();
		expect(stage.style.width).toBe('400px');

		await fireEvent.click(zoomOut);
		expect(within(toolbar).getByText('75%')).toBeTruthy();
		expect(stage.style.width).toBe('300px');

		await fireEvent.click(actual);
		await tick();
		expect(image.dataset.fit).toBe('false');
		expect(actual.getAttribute('aria-pressed')).toBe('true');
		expect(stage.style.transform).toBe('');
		expect(stage.style.width).toBe('4px');
		expect(stage.style.height).toBe('3px');

		// entering 1:1 is the origin of the stored-pixel view
		viewport.scrollLeft = 120;
		viewport.scrollTop = 80;
		await fireEvent.click(actual);
		await tick();
		await tick();
		expect(viewport.scrollLeft).toBe(0);
		expect(viewport.scrollTop).toBe(0);

		await fireEvent.click(fit);
		await tick();
		expect(image.dataset.fit).toBe('true');
		expect(fit.getAttribute('aria-pressed')).toBe('true');
		expect(stage.style.width).toBe('400px');
		expect(stage.style.height).toBe('300px');
		expect(stage.style.transform).toBe('');
	});
});

describe('the metadata rail (the frame anatomy)', () => {
	it('shows the frame groups and the 356px rail', () => {
		render(Fixture);
		const rail = document.querySelector<HTMLElement>('aside[aria-label="Photo details"]')!;

		expect(rail.className).toContain('w-[356px]');
		expect(screen.getAllByText('METADATA').length).toBeGreaterThan(0);
		expect(screen.getAllByText('Alt text').length).toBeGreaterThan(0);
		expect(screen.getAllByText('Collection').length).toBeGreaterThan(0);
		expect(screen.getByRole('switch', { name: 'Public gallery' })).toBeTruthy();
		expect(screen.getAllByText('USED IN · 0').length).toBeGreaterThan(0);
		expect(screen.getAllByText('PUBLIC URL').length).toBeGreaterThan(0);
		expect(screen.queryByText('FILE')).toBeNull();
	});
});

describe('the photo page header at 390', () => {
	it('keeps the copy column whole and turns the verbs icon-only', () => {
		render(Fixture);
		const header = document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
		const row = header.querySelector<HTMLElement>('[data-slot="page-header-row"]')!;
		const copy = row.querySelector<HTMLElement>('[data-slot="page-header-lead"]')!
			.nextElementSibling as HTMLElement;

		// the copy column owns the title and the size line (the 390 collapse
		// put these in a zero-width column; presence + ownership is the
		// invariant the responsive fix protects)
		expect(copy.contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
		expect(copy.textContent).toContain('a fixture photo');
		expect(copy.textContent).toContain('4×3');
		expect(copy.textContent).not.toContain('hero.webp');

		const actions = header.querySelector<HTMLElement>('[data-slot="page-header-actions"]')!;
		const controls = [...actions.querySelectorAll<HTMLElement>('button, a')];
		expect(controls).toHaveLength(4);
		for (const control of controls) {
			// below sm the label is sr-only: the control keeps its accessible
			// name but contributes icon width only (no unbreakable text)
			const clone = control.cloneNode(true) as HTMLElement;
			clone.querySelectorAll('.sr-only').forEach((node) => node.remove());
			expect(clone.textContent?.trim()).toBe('');
			expect(control.getAttribute('title')).toBeTruthy();
			expect(control.getAttribute('aria-label') || control.textContent?.trim()).toBeTruthy();
		}
	});
});

describe('the photo metadata form', () => {
	it('starts clean with Save disabled', () => {
		render(Fixture);
		const save = screen.getByRole('button', { name: 'Save changes' });
		expect((save as HTMLButtonElement).disabled).toBe(true);
	});

	it('enables Save when the gallery switch flips the draft', async () => {
		render(Fixture);
		const toggle = screen.getByRole('switch', { name: 'Public gallery' });
		expect(toggle.getAttribute('aria-checked')).toBe('false');
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-checked')).toBe('true');
		const save = screen.getByRole('button', { name: 'Save changes' });
		expect((save as HTMLButtonElement).disabled).toBe(false);
	});

	it('keeps the action row to Save and Delete', () => {
		render(Fixture);
		const save = screen.getByRole('button', { name: 'Save changes' });
		const remove = screen.getByRole('button', { name: 'Delete image' });
		const row = save.parentElement!;
		expect(row).toBe(remove.parentElement);
		expect([...row.children]).toEqual([save, remove]);
		expect(row.querySelector('p')).toBeNull();
		expect(screen.queryByText('not published to the gallery')).toBeNull();
	});

	it('arms the delete dialog with the photo id', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: /Delete image/ }));
		expect(screen.getByText('Delete this image?')).toBeTruthy();
		expect(screen.getByText(/No post embeds this one/)).toBeTruthy();
	});
});
