/**
 * image-upload.ts — the editor's paste/drop image door (owner round
 * 2026-11-30). The markdown source stays canonical: dropping or pasting a
 * picture inserts a PLACEHOLDER range, runs the shared upload pipeline
 * (#lib/photo-upload.ts), and swaps that range for `![alt](src)` when the
 * bytes land. The extension never renders images itself and never rewrites
 * the document into a WYSIWYG shape.
 *
 * RANGE TRACKING, not text search: an inserted placeholder is registered in
 * a StateField whose positions map through every transaction (CodeMirror's
 * bookmark discipline). Whatever the author types above it, below it, or
 * around it, the replacement lands on the ORIGINAL range; delete the
 * placeholder and the entry collapses with it, so the late upload finishes
 * without reinserting anything (the notice callback says so).
 *
 * Text pastes are untouched: when the clipboard (or drag payload) carries no
 * image file, the handler returns false and CodeMirror's own paste runs.
 */
import {
	EditorState,
	StateEffect,
	StateField,
	type Extension,
	type Transaction
} from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { AdminPhoto } from '#lib/api/types.ts';
import { isImageFile } from '#lib/photo-upload.ts';

/** A placeholder's live bookmark plus the File it stands for. */
export interface PendingImage {
	id: string;
	/** The placeholder's exact markdown text, as inserted. */
	text: string;
	/** The range in the CURRENT document (mapped by every transaction). */
	from: number;
	to: number;
	file: File;
}

/** The feedback the host maps onto its own surface (mellon: `flash`). */
export interface ImageUploadNotice {
	kind: 'ok' | 'warn' | 'danger';
	message: string;
}

export interface ImageUploadOptions {
	/** The shared pipeline — `uploadPhoto` from #lib/photo-upload.ts in the app. */
	upload: (file: File) => Promise<AdminPhoto>;
	onNotice?: (notice: ImageUploadNotice) => void;
	/** Test seam: placeholder ids (default: a module counter). */
	nextId?: () => string;
}

// ── placeholders ────────────────────────────────────────────────────────────

let placeholderSeq = 0;

/** Unique within the session — a fresh id per placeholder, never reused. */
export function nextPlaceholderId(): string {
	placeholderSeq += 1;
	return `mellon-upload-${placeholderSeq}`;
}

/**
 * The placeholder is an HTML comment: invisible in the rendered preview (no
 * broken-image flash while the bytes fly), obvious in the source pane, and
 * unambiguous to replace. `--` is defused so a hostile filename cannot close
 * the comment early.
 */
export function placeholderText(name: string, id: string): string {
	const safe = (name || 'image')
		.replace(/[\r\n]+/g, ' ')
		.replace(/--/g, '- -')
		.trim();
	return `<!-- ${id}: uploading ${safe} -->`;
}

/** Alt text escapes: the three markdown-significant glyphs, newlines folded. */
export function escapeAltText(alt: string): string {
	return alt
		.replace(/\\/g, '\\\\')
		.replace(/\[/g, '\\[')
		.replace(/\]/g, '\\]')
		.replace(/[\r\n]+/g, ' ');
}

/** `![alt](src)`, with the destination angle-wrapped when it needs it. */
export function markdownImage(alt: string, src: string): string {
	const dest = /[\s()]/.test(src) ? `<${src.replace(/[<>\r\n]/g, encodeURIComponent)}>` : src;
	return `![${escapeAltText(alt)}](${dest})`;
}

// ── the bookmark field ──────────────────────────────────────────────────────

/** Add entries whose positions are already in the POST-transaction document. */
export const addPendingImages = StateEffect.define<PendingImage[]>();
/** Retire an entry (replaced, removed, or taken over by the author). */
export const removePendingImage = StateEffect.define<string>();

export const pendingImages = StateField.define<PendingImage[]>({
	create: () => [],
	update(entries, tr) {
		let next = entries;
		if (tr.docChanged) {
			next = next
				.map((entry) => {
					const from = tr.changes.mapPos(entry.from, 1);
					const to = tr.changes.mapPos(entry.to, -1);
					return from === entry.from && to === entry.to ? entry : { ...entry, from, to };
				})
				// a deleted marker collapses to a point — the bookmark dies with it
				.filter((entry) => entry.to > entry.from);
		}
		for (const effect of tr.effects) {
			if (effect.is(addPendingImages)) next = [...next, ...effect.value];
			else if (effect.is(removePendingImage)) next = next.filter((e) => e.id !== effect.value);
		}
		return next;
	}
});

export function currentPendingImage(state: EditorState, id: string): PendingImage | undefined {
	return state.field(pendingImages, false)?.find((e) => e.id === id);
}

/** The range still spells OUR placeholder — the author has not edited it. */
function placeholderIntact(state: EditorState, entry: PendingImage): boolean {
	const cur = currentPendingImage(state, entry.id);
	return !!cur && state.doc.sliceString(cur.from, cur.to) === entry.text;
}

// ── insertion / replacement transactions (pure; the tests drive these) ──────

export interface InsertedPlaceholders {
	tr: Transaction;
	entries: PendingImage[];
}

/**
 * Insert one placeholder per file at `from` (replacing `to`, like a paste
 * over a selection). Every file gets its own unique id and its own line.
 */
export function insertPlaceholderTransaction(
	state: EditorState,
	files: File[],
	from: number,
	to: number = from,
	nextId: () => string = nextPlaceholderId
): InsertedPlaceholders {
	const ids = files.map(() => nextId());
	const pieces = files.map((file, i) => placeholderText(file.name, ids[i]));
	const text = pieces.join('\n');
	let offset = 0;
	const entries: PendingImage[] = files.map((file, i) => {
		const piece = pieces[i];
		const entry: PendingImage = {
			id: ids[i],
			text: piece,
			from: from + offset,
			to: from + offset + piece.length,
			file
		};
		offset += piece.length + 1; // the joining '\n'
		return entry;
	});
	return {
		tr: state.update({
			changes: { from, to, insert: text },
			selection: { anchor: from + text.length },
			effects: addPendingImages.of(entries)
		}),
		entries
	};
}

/**
 * Swap the placeholder for its markdown image. null when the range no longer
 * spells the placeholder (deleted, or edited by the author) — the caller
 * then never reinserts.
 */
export function replacePlaceholderTransaction(
	state: EditorState,
	id: string,
	replacement: string
): Transaction | null {
	const entry = currentPendingImage(state, id);
	if (!entry || state.doc.sliceString(entry.from, entry.to) !== entry.text) return null;
	return state.update({
		changes: { from: entry.from, to: entry.to, insert: replacement },
		effects: removePendingImage.of(id)
	});
}

/** Erase an intact placeholder (a failed upload must not leave a dead marker). */
export function removePlaceholderTransaction(state: EditorState, id: string): Transaction | null {
	const entry = currentPendingImage(state, id);
	if (!entry || state.doc.sliceString(entry.from, entry.to) !== entry.text) return null;
	return state.update({
		changes: { from: entry.from, to: entry.to },
		effects: removePendingImage.of(id)
	});
}

/** Retire a bookmark whose text the author has taken over (no doc change). */
export function forgetPlaceholderTransaction(state: EditorState, id: string): Transaction {
	return state.update({ effects: removePendingImage.of(id) });
}

// ── the upload runner ───────────────────────────────────────────────────────

/** The slice of EditorView the runner needs — EditorView itself satisfies it. */
export interface UploadTarget {
	readonly state: EditorState;
	dispatch(tr: Transaction): void;
}

/**
 * Upload each file SEQUENTIALLY (the picker's contract: per-file state and
 * no two 100 MB bodies racing the same relay), replacing each placeholder as
 * its own upload lands. A failure erases only its own marker.
 */
export async function runImageUploads(
	view: UploadTarget,
	entries: PendingImage[],
	options: Pick<ImageUploadOptions, 'upload' | 'onNotice'>
): Promise<void> {
	for (const entry of entries) {
		let photo: AdminPhoto;
		try {
			photo = await options.upload(entry.file);
		} catch (e) {
			const reason = e instanceof Error ? e.message : 'upload failed';
			const removal = removePlaceholderTransaction(view.state, entry.id);
			view.dispatch(removal ?? forgetPlaceholderTransaction(view.state, entry.id));
			options.onNotice?.({
				kind: 'danger',
				message: `Couldn't upload ${entry.file.name}: ${reason}`
			});
			continue;
		}
		if (!placeholderIntact(view.state, entry)) {
			// the author deleted (or rewrote) the marker while the bytes flew:
			// finish the upload, never reinsert — say where the photo went
			if (currentPendingImage(view.state, entry.id)) {
				view.dispatch(forgetPlaceholderTransaction(view.state, entry.id));
			}
			options.onNotice?.({
				kind: 'warn',
				message: `${photo.alt || entry.file.name} uploaded — the placeholder was removed`
			});
			continue;
		}
		const tr = replacePlaceholderTransaction(
			view.state,
			entry.id,
			markdownImage(photo.alt || entry.file.name, photo.src)
		);
		if (tr) view.dispatch(tr);
	}
}

// ── clipboard / drag payloads ───────────────────────────────────────────────

export interface DataTransferItemLike {
	readonly kind: string;
	readonly type: string;
	getAsFile(): File | null;
}

export interface DataTransferLike {
	readonly items?: ArrayLike<DataTransferItemLike> | null;
	readonly files?: ArrayLike<File> | null;
}

/**
 * The image Files in a clipboard/drop payload. `items` is the clipboard's
 * honest door; `files` is the drop/OS fallback. Non-image items (text/plain,
 * text/html) are ignored — a text paste must never become an upload.
 */
export function imageFilesFrom(data: DataTransferLike | null | undefined): File[] {
	if (!data) return [];
	const fromItems: File[] = [];
	if (data.items) {
		for (let i = 0; i < data.items.length; i++) {
			const item = data.items[i];
			if (item?.kind === 'file' && isImageFile(item)) {
				const file = item.getAsFile();
				if (file) fromItems.push(file);
			}
		}
	}
	if (fromItems.length) return fromItems;
	const out: File[] = [];
	if (data.files) {
		for (let i = 0; i < data.files.length; i++) {
			const file = data.files[i];
			if (file && isImageFile(file)) out.push(file);
		}
	}
	return out;
}

export interface PasteEventLike {
	readonly clipboardData: DataTransferLike | null;
	preventDefault(): void;
}

export interface DropEventLike {
	readonly dataTransfer: DataTransferLike | null;
	readonly clientX: number;
	readonly clientY: number;
	preventDefault(): void;
}

export interface PasteTarget extends UploadTarget {
	readonly state: EditorState;
}

export interface DropTarget extends UploadTarget {
	posAtCoords(pos: { x: number; y: number }): number | null;
}

/**
 * Paste: images → placeholders + uploads, text → untouched (false, the
 * browser's own paste proceeds). Returns CodeMirror's "handled" boolean.
 */
export function handleImagePaste(
	view: PasteTarget,
	event: PasteEventLike,
	options: ImageUploadOptions
): boolean {
	const files = imageFilesFrom(event.clipboardData);
	if (!files.length) return false;
	event.preventDefault();
	const selection = view.state.selection.main;
	const { tr, entries } = insertPlaceholderTransaction(
		view.state,
		files,
		selection.from,
		selection.to,
		options.nextId
	);
	view.dispatch(tr);
	void runImageUploads(view, entries, options);
	return true;
}

/** Drop: the same door, anchored at the pointer (cursor as fallback). */
export function handleImageDrop(
	view: DropTarget,
	event: DropEventLike,
	options: ImageUploadOptions
): boolean {
	const files = imageFilesFrom(event.dataTransfer);
	if (!files.length) return false;
	event.preventDefault();
	const pos =
		view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
	const { tr, entries } = insertPlaceholderTransaction(view.state, files, pos, pos, options.nextId);
	view.dispatch(tr);
	void runImageUploads(view, entries, options);
	return true;
}

// ── the extension ───────────────────────────────────────────────────────────

/**
 * The host composes this through CodeMirrorEditor's `extraExtensions` seam.
 * The field must ship with the handlers — the handlers write bookmarks into
 * it, and a state rebuilt without the field would lose every live range.
 */
export function createImageUploadExtension(options: ImageUploadOptions): Extension {
	return [
		pendingImages,
		EditorView.domEventHandlers({
			paste: (event, view) => handleImagePaste(view, event, options),
			drop: (event, view) => handleImageDrop(view, event, options)
		})
	];
}
