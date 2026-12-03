/**
 * photo-upload.ts — the ONE browser upload pipeline (owner round 2026-11-30).
 *
 * Extracted from ImagePicker.svelte so every door to `addPhoto` (the picker
 * dialog, the editor's paste/drop extension) runs the SAME steps in the same
 * order: size pre-check → EXIF capture → multipart addPhoto. NO FileReader,
 * NO dataUrl, NO dimension probe — lumen decodes the bytes and its response
 * carries truth; the browser ships the Blob untouched (the base64 detour is
 * what capped uploads at ~a third of the wire).
 *
 * Errors are a small, stable vocabulary so call surfaces can render the SAME
 * copy they always did: `too-large` = the 100 MB courtesy check (lumen would
 * 413 the same cap), `failed` = lumen's verbatim message when it answered,
 * the generic 'failed' otherwise.
 */
import { ApiError, client } from '#lib/api/client.ts';
import type { AdminPhoto } from '#lib/api/types.ts';
import { captureExif, type PhotoExif } from '#lib/exif.ts';
import { MAX_UPLOAD_BYTES } from '#lib/upload.ts';

export type PhotoUploadErrorCode = 'too-large' | 'failed';

/** The upload pipeline's failure — `message` is ALREADY user-facing copy. */
export class PhotoUploadError extends Error {
	constructor(
		readonly code: PhotoUploadErrorCode,
		message: string,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'PhotoUploadError';
	}
}

/**
 * The pipeline's two seams, injectable for tests (and only for tests — the
 * app calls `uploadPhoto(file)` and takes the defaults). Both default to the
 * real implementations, so production has one code path.
 */
export interface PhotoUploadDeps {
	captureExif?: (file: File) => Promise<PhotoExif | null>;
	addPhoto?: (p: { file: Blob; name: string; exif?: PhotoExif | null }) => Promise<AdminPhoto>;
	/** Per-file phase reports, so a queue can show preparing → uploading. */
	onPhase?: (phase: 'preparing' | 'uploading') => void;
}

/** The picker's file filter — the extension's clipboard filter (one judgement).
 *  Lumen decodes JPEG and PNG only (415 elsewhere — `media.go`), so the doors
 *  refuse other image subtypes (WebP/AVIF/SVG) BEFORE a doomed upload. An
 *  empty/octet MIME falls back to the extension a File always carries. */
const PHOTO_MIME = new Set(['image/jpeg', 'image/png']);
const PHOTO_EXT = /\.(jpe?g|png)$/i;

export function isImageFile(file: { type: string; name?: string }): boolean {
	const type = file.type.toLowerCase();
	if (PHOTO_MIME.has(type)) return true;
	if (type && type !== 'application/octet-stream') return false;
	return !!file.name && PHOTO_EXT.test(file.name);
}

/**
 * File → EXIF → upload → the stored photo. Throws PhotoUploadError; a failed
 * EXIF read is NOT a failure here (captureExif answers null — advice, never a
 * gate), matching the picker's long-standing semantics.
 */
export async function uploadPhoto(file: File, deps: PhotoUploadDeps = {}): Promise<AdminPhoto> {
	if (file.size > MAX_UPLOAD_BYTES) {
		throw new PhotoUploadError('too-large', 'over the 100 MB limit');
	}
	try {
		deps.onPhase?.('preparing');
		// the capture reads the bytes BEFORE upload: curated fields only, GPS
		// never requested — lumen allowlists what it stores
		const exif = await (deps.captureExif ?? captureExif)(file);
		const addPhoto =
			deps.addPhoto ?? ((p: Parameters<typeof client.addPhoto>[0]) => client.addPhoto(p));
		deps.onPhase?.('uploading');
		return await addPhoto({ file, name: file.name, exif });
	} catch (e) {
		if (e instanceof PhotoUploadError) throw e;
		throw new PhotoUploadError('failed', e instanceof ApiError ? e.message : 'failed', {
			cause: e
		});
	}
}
