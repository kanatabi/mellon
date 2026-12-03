// The photo-detail page MOUNTS — the v4.0.0 production 500 was a hydration
// throw (`bind:ref={undefined}` against Button's `ref = $bindable(null)`),
// invisible to every gate: SSR never runs bindings, build doesn't execute,
// and no test constructed the page. A route-mount smoke is the layer that
// catches this class. (users-page.dom.test.ts is the pattern.)
//
// The fidelity round adds the page header (parent hop, title line, page
// verbs) — the metadata FORM and its save-enable logic stay under test.
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './photo-page-fixture.svelte';

describe('the photo page mounts (the hydration-500 round)', () => {
	it('renders the preview canvas without throwing', () => {
		const { getByRole } = render(Fixture);
		expect(getByRole('img')).toBeTruthy(); // the darkroom canvas
	});
});

describe('the photo page — the EXIF block (Round B)', () => {
	it('shows the honest empty state when no EXIF was captured', () => {
		const { getByText } = render(Fixture);
		// the resolution echoes in the block's header — present in BOTH states
		expect(getByText('exif · 4×3')).toBeTruthy();
		expect(getByText('no EXIF — uploaded before capture')).toBeTruthy();
	});

	it('renders the curated rows when a capture exists', () => {
		const { getByText } = render(Fixture, {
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
		expect(getByText('camera')).toBeTruthy();
		expect(getByText('Fujifilm X100VI')).toBeTruthy();
		expect(getByText('f/2.8')).toBeTruthy();
		expect(getByText('1/250')).toBeTruthy();
	});
});

describe('the photo page header (§14.4)', () => {
	it('names the photo and its file line, with the parent hop', () => {
		render(Fixture);
		expect(screen.getByRole('heading', { level: 1, name: 'a fixture photo' })).toBeTruthy();
		expect(screen.getByText('hero.webp · 4×3 · created 21 Nov 2026')).toBeTruthy();
		expect(screen.getByRole('link', { name: /Photos/ }).getAttribute('href')).toBe('/photos');
	});

	it('carries the page verbs: download, copy link and open image', () => {
		render(Fixture);
		expect(screen.getByRole('button', { name: /Download/ })).toBeTruthy();
		// the header verb and the pane's URL-row icon both copy the link
		expect(screen.getAllByRole('button', { name: /Copy link/ }).length).toBeGreaterThan(0);
		const open = screen.getByRole('link', { name: /Open image/ });
		expect(open.getAttribute('href')).toBe('http://localhost/api/media/hero.webp');
		expect(open.getAttribute('target')).toBe('_blank');
	});

	it('renders the filename and size chips on the canvas', () => {
		render(Fixture);
		expect(screen.getAllByText('hero.webp').length).toBeGreaterThan(0);
		expect(screen.getByText('4 × 3')).toBeTruthy();
	});
});

describe('the photo page header at 390', () => {
	it('keeps the copy column whole and turns the verbs icon-only', () => {
		render(Fixture);
		const header = document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
		const row = header.querySelector<HTMLElement>('[data-slot="page-header-row"]')!;
		const copy = row.firstElementChild as HTMLElement;

		// the copy column owns the title and the file line (the 390 collapse
		// put these in a zero-width column; presence + ownership is the
		// invariant the responsive fix protects)
		expect(copy.contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
		expect(copy.textContent).toContain('a fixture photo');
		expect(copy.textContent).toContain('hero.webp');

		const actions = header.querySelector<HTMLElement>('[data-slot="page-header-actions"]')!;
		const controls = [...actions.querySelectorAll<HTMLElement>('button, a')];
		expect(controls).toHaveLength(3);
		for (const control of controls) {
			// below sm the label is sr-only: the control keeps its accessible
			// name but contributes icon width only (no unbreakable text)
			const clone = control.cloneNode(true) as HTMLElement;
			clone.querySelectorAll('.sr-only').forEach((node) => node.remove());
			expect(clone.textContent?.trim()).toBe('');
			expect(control.getAttribute('title')).toBeTruthy();
			expect(control.textContent?.trim()).toBeTruthy();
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

	it('keeps the action row to Save and Delete, echo above it', () => {
		render(Fixture);
		const save = screen.getByRole('button', { name: 'Save changes' });
		const remove = screen.getByRole('button', { name: 'Delete image' });
		const row = save.parentElement!;
		expect(row).toBe(remove.parentElement);
		expect([...row.children]).toEqual([save, remove]);
		expect(row.querySelector('p')).toBeNull();

		const echo = screen.getByText('not published to the gallery');
		expect(row.contains(echo)).toBe(false);
	});

	it('arms the delete dialog with the photo id', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: /Delete image/ }));
		expect(screen.getByText('Delete this image?')).toBeTruthy();
		expect(screen.getByText(/No post embeds this one/)).toBeTruthy();
	});
});
