import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api/client.ts';
import type { AdminPhoto } from './api/types.ts';
import type { PhotoExif } from './exif.ts';
import { isImageFile, PhotoUploadError, uploadPhoto } from './photo-upload.ts';
import { MAX_UPLOAD_BYTES } from './upload.ts';

/** A File-shaped stand-in: the pipeline reads size/name/type, never the bytes. */
function fakeFile(size: number, name = 'dawn.png', type = 'image/png'): File {
	return { size, name, type } as File;
}

const PHOTO: AdminPhoto = {
	id: 'p1',
	src: '/api/media/p1',
	alt: 'dawn',
	width: 1600,
	height: 1200,
	exif: null,
	gallery: false,
	collection: null,
	createdAt: '2026-11-30T00:00:00.000Z'
};

const EXIF: PhotoExif = { camera: 'Fujifilm X100V', iso: 400 };

describe('uploadPhoto — size gate', () => {
	it('rejects over the 100 MB ceiling before any capture or request', async () => {
		const captureExif = vi.fn();
		const addPhoto = vi.fn();
		const err = await uploadPhoto(fakeFile(MAX_UPLOAD_BYTES + 1), {
			captureExif,
			addPhoto
		}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(PhotoUploadError);
		expect((err as PhotoUploadError).code).toBe('too-large');
		expect((err as PhotoUploadError).message).toBe('over the 100 MB limit');
		expect(captureExif).not.toHaveBeenCalled();
		expect(addPhoto).not.toHaveBeenCalled();
	});

	it('lets the exact ceiling through (lumen owns the > boundary)', async () => {
		const captureExif = vi.fn(async () => null);
		const addPhoto = vi.fn(async () => PHOTO);
		const photo = await uploadPhoto(fakeFile(MAX_UPLOAD_BYTES), { captureExif, addPhoto });
		expect(photo).toBe(PHOTO);
		expect(addPhoto).toHaveBeenCalledTimes(1);
	});
});

describe('uploadPhoto — EXIF capture', () => {
	it('captures BEFORE upload and ships the curated set with the file', async () => {
		const file = fakeFile(2048, 'street.jpg', 'image/jpeg');
		const calls: string[] = [];
		const captureExif = vi.fn(async (f: File) => {
			expect(f).toBe(file);
			calls.push('exif');
			return EXIF;
		});
		const addPhoto = vi.fn(async (p: { file: Blob; name: string; exif?: PhotoExif | null }) => {
			calls.push('upload');
			expect(p.file).toBe(file);
			expect(p.name).toBe('street.jpg');
			expect(p.exif).toBe(EXIF);
			return PHOTO;
		});
		await expect(uploadPhoto(file, { captureExif, addPhoto })).resolves.toBe(PHOTO);
		expect(calls).toEqual(['exif', 'upload']);
	});

	it('captures null for a PNG and still uploads (capture is advice, not a gate)', async () => {
		const addPhoto = vi.fn(async (p: { file: Blob; name: string; exif?: PhotoExif | null }) => {
			expect(p.exif).toBeNull();
			return PHOTO;
		});
		await expect(
			uploadPhoto(fakeFile(10), { captureExif: async () => null, addPhoto })
		).resolves.toBe(PHOTO);
	});
});

describe('uploadPhoto — API failures keep lumen’s copy verbatim', () => {
	it('forwards an ApiError message', async () => {
		const err = await uploadPhoto(fakeFile(10), {
			captureExif: async () => null,
			addPhoto: async () => {
				throw new ApiError(413, 'photo exceeds the media ceiling');
			}
		}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(PhotoUploadError);
		expect((err as PhotoUploadError).code).toBe('failed');
		expect((err as PhotoUploadError).message).toBe('photo exceeds the media ceiling');
	});

	it('degrades non-API failures to the picker’s long-standing copy', async () => {
		const err = await uploadPhoto(fakeFile(10), {
			captureExif: async () => null,
			addPhoto: async () => {
				throw new Error('network down');
			}
		}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(PhotoUploadError);
		expect((err as PhotoUploadError).message).toBe('failed');
		expect((err as PhotoUploadError & { cause?: unknown }).cause).toBeInstanceOf(Error);
	});

	it('a throwing EXIF seam fails the file, never a silent skip', async () => {
		const addPhoto = vi.fn();
		const err = await uploadPhoto(fakeFile(10), {
			captureExif: async () => {
				throw new Error('corrupt tail');
			},
			addPhoto
		}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(PhotoUploadError);
		expect((err as PhotoUploadError).message).toBe('failed');
		expect(addPhoto).not.toHaveBeenCalled();
	});
});

describe('uploadPhoto — phase reporting (the picker’s queue states)', () => {
	it('reports preparing → uploading around the two steps', async () => {
		const phases: string[] = [];
		const onPhase = (phase: string) => phases.push(phase);
		await uploadPhoto(fakeFile(10), {
			onPhase,
			captureExif: async () => EXIF,
			addPhoto: async () => PHOTO
		});
		expect(phases).toEqual(['preparing', 'uploading']);
	});

	it('never reports a phase for a file the size gate already rejected', async () => {
		const onPhase = vi.fn();
		await uploadPhoto(fakeFile(MAX_UPLOAD_BYTES + 1), { onPhase }).catch(() => {});
		expect(onPhase).not.toHaveBeenCalled();
	});
});

describe('isImageFile', () => {
	it('accepts the two formats lumen decodes and refuses the rest', () => {
		expect(isImageFile({ type: 'image/png' })).toBe(true);
		expect(isImageFile({ type: 'image/jpeg' })).toBe(true);
		// lumen 415s WebP/AVIF/SVG — never queue a doomed upload
		expect(isImageFile({ type: 'image/svg+xml' })).toBe(false);
		expect(isImageFile({ type: 'image/webp' })).toBe(false);
		expect(isImageFile({ type: 'text/plain' })).toBe(false);
		expect(isImageFile({ type: '' })).toBe(false);
	});

	it('falls back to the extension when the MIME is empty or generic', () => {
		expect(isImageFile({ type: '', name: 'earendil.JPG' })).toBe(true);
		expect(isImageFile({ type: 'application/octet-stream', name: 'scan.png' })).toBe(true);
		expect(isImageFile({ type: '', name: 'notes.webp' })).toBe(false);
	});
});
