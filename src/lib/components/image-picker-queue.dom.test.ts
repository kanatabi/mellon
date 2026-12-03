// The upload queue renders REAL pipeline states: enqueue → preparing →
// uploading (an honest indeterminate track — no invented percentage) → done,
// then the trash that deletes the fresh upload. uploadPhoto is stubbed so the
// test owns the phase timing; everything else is the shipped component.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminPhoto } from '#lib/api/types.ts';
import ImagePicker from './ImagePicker.svelte';
import { uploadPhoto } from '#lib/photo-upload.ts';

vi.mock('#lib/photo-upload.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/photo-upload.ts')>();
	return { ...actual, uploadPhoto: vi.fn() };
});

const PHOTO: AdminPhoto = {
	id: 'p1',
	src: '/api/media/p1.jpg',
	alt: 'Trailhead sunrise',
	width: 2400,
	height: 1600,
	exif: null,
	gallery: false,
	collection: null,
	createdAt: '2026-11-30T00:00:00.000Z'
};

beforeEach(() => vi.mocked(uploadPhoto).mockReset());

describe('the upload queue — real states, no fake progress', () => {
	it('moves the dropped file through uploading to uploaded, with a progressbar only while in flight', async () => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		vi.mocked(uploadPhoto).mockImplementation(async (_file, deps) => {
			deps?.onPhase?.('preparing');
			deps?.onPhase?.('uploading');
			await gate;
			return PHOTO;
		});

		render(ImagePicker, {
			props: { mode: 'upload' as const, photos: [], onClose: () => {} }
		});
		const file = new File(['bytes'], 'trailhead-sunrise.jpg', { type: 'image/jpeg' });
		await fireEvent.drop(screen.getByRole('group', { name: 'Drop images to upload' }), {
			dataTransfer: { files: [file] }
		});
		await tick();

		expect(screen.getByText('trailhead-sunrise.jpg')).toBeTruthy();
		const queue = screen.getByRole('list', { name: 'Upload queue' });
		expect(within(queue).getByText(/uploading/)).toBeTruthy();
		const bar = screen.getByRole('progressbar', { name: 'Uploading trailhead-sunrise.jpg' });
		// no value attribute = indeterminate; never a fabricated fraction
		expect(bar.getAttribute('aria-valuenow')).toBeNull();

		release();
		await waitFor(() => expect(within(queue).getByText(/uploaded/)).toBeTruthy());
		expect(screen.queryByRole('progressbar')).toBeNull();
		expect(screen.getByRole('button', { name: 'Delete trailhead-sunrise.jpg' })).toBeTruthy();
	});
});
