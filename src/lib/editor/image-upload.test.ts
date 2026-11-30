import { describe, expect, it, vi } from 'vitest';
import { EditorState, type Transaction } from '@codemirror/state';
import type { AdminPhoto } from '../api/types.ts';
import {
	createImageUploadExtension,
	currentPendingImage,
	escapeAltText,
	forgetPlaceholderTransaction,
	handleImageDrop,
	handleImagePaste,
	imageFilesFrom,
	insertPlaceholderTransaction,
	markdownImage,
	nextPlaceholderId,
	pendingImages,
	placeholderText,
	removePlaceholderTransaction,
	replacePlaceholderTransaction,
	runImageUploads,
	type DataTransferItemLike,
	type ImageUploadOptions
} from './image-upload.ts';

function fakeFile(name = 'dawn.png', type = 'image/png', size = 2048): File {
	return { name, type, size } as File;
}

function photoFor(name: string, src: string): AdminPhoto {
	return {
		id: src,
		src,
		alt: name,
		width: 1600,
		height: 1200,
		exif: null,
		gallery: false,
		collection: null,
		createdAt: '2026-11-30T00:00:00.000Z'
	};
}

function stateAt(doc = '', pos = doc.length): EditorState {
	return EditorState.create({ doc, selection: { anchor: pos }, extensions: [pendingImages] });
}

/** The two methods the runner uses — a real EditorView satisfies it. */
function fakeView(initial: EditorState, coords: number | null = null) {
	let state = initial;
	return {
		get state() {
			return state;
		},
		dispatch(tr: Transaction) {
			state = tr.state;
		},
		posAtCoords: () => coords
	};
}

function item(file: File | null, type = 'image/png', kind = 'file'): DataTransferItemLike {
	return { kind, type, getAsFile: () => file };
}

describe('placeholder vocabulary', () => {
	it('is unique per call and readable in source', () => {
		const a = nextPlaceholderId();
		const b = nextPlaceholderId();
		expect(a).not.toBe(b);
		const text = placeholderText('dawn.png', a);
		expect(text).toBe(`<!-- ${a}: uploading dawn.png -->`);
	});

	it('defuses comment terminators and folds newlines', () => {
		const text = placeholderText('evil-->--name.png\nsecond', 'mellon-upload-x');
		expect(text).not.toContain('-->--');
		expect(text.endsWith(' -->')).toBe(true);
		expect(text).not.toContain('\n');
	});

	it('escapes alt text and wraps difficult destinations', () => {
		expect(escapeAltText('a[b]\\c')).toBe('a\\[b\\]\\\\c');
		expect(escapeAltText('two\nlines')).toBe('two lines');
		expect(markdownImage('a[b]', '/api/media/x')).toBe('![a\\[b\\]](/api/media/x)');
		expect(markdownImage('shot', '/media/my shot.png')).toBe('![shot](</media/my shot.png>)');
		expect(markdownImage('shot', '/media/a(b).png')).toBe('![shot](</media/a(b).png>)');
	});
});

describe('placeholder bookmarks (StateField)', () => {
	it('inserts one unique placeholder per file at the cursor', () => {
		const { tr, entries } = insertPlaceholderTransaction(
			stateAt('abcdef', 2),
			[fakeFile('a.png'), fakeFile('b.png')],
			2,
			2,
			(() => {
				let n = 0;
				return () => `fixed-${++n}`;
			})()
		);
		const next = tr.state;
		expect(next.doc.toString()).toBe(
			`ab${placeholderText('a.png', 'fixed-1')}\n${placeholderText('b.png', 'fixed-2')}cdef`
		);
		expect(next.field(pendingImages)).toHaveLength(2);
		expect(next.selection.main.head).toBe(
			2 +
				placeholderText('a.png', 'fixed-1').length +
				1 +
				placeholderText('b.png', 'fixed-2').length
		);
		for (const entry of entries) {
			expect(next.doc.sliceString(entry.from, entry.to)).toBe(entry.text);
		}
	});

	it('maps ranges through edits ABOVE the placeholder (no text search)', () => {
		const { tr, entries } = insertPlaceholderTransaction(
			stateAt('tail', 0),
			[fakeFile()],
			0,
			0,
			() => 'fixed'
		);
		const inserted = tr.state;
		const shifted = inserted.update({ changes: { from: 0, insert: 'HEAD\n' } }).state;
		const entry = shifted.field(pendingImages)[0];
		expect(entry.from).toBe(entries[0].from + 'HEAD\n'.length);
		expect(shifted.doc.sliceString(entry.from, entry.to)).toBe(entries[0].text);
		const replaced = replacePlaceholderTransaction(shifted, 'fixed', '![dawn](/m/1)');
		expect(replaced).not.toBeNull();
		expect(replaced!.state.doc.toString()).toBe('HEAD\n![dawn](/m/1)tail');
	});

	it('drops the bookmark when the author deletes the placeholder', () => {
		const { tr, entries } = insertPlaceholderTransaction(
			stateAt(''),
			[fakeFile()],
			0,
			0,
			() => 'fixed'
		);
		const inserted = tr.state;
		const gone = inserted.update({
			changes: { from: entries[0].from, to: entries[0].to, insert: '' }
		}).state;
		expect(gone.field(pendingImages)).toHaveLength(0);
		expect(replacePlaceholderTransaction(gone, 'fixed', '![x](/m)')).toBeNull();
	});

	it('refuses to replace a placeholder the author rewrote in place', () => {
		const { tr, entries } = insertPlaceholderTransaction(
			stateAt(''),
			[fakeFile()],
			0,
			0,
			() => 'fixed'
		);
		const inserted = tr.state;
		const edited = inserted.update({
			changes: { from: entries[0].from + 6, insert: 'X' }
		}).state;
		expect(edited.field(pendingImages)).toHaveLength(1);
		expect(replacePlaceholderTransaction(edited, 'fixed', '![x](/m)')).toBeNull();
		expect(edited.doc.toString()).toBe('<!-- fXixed: uploading dawn.png -->');
	});

	it('remove erases an intact placeholder; forget only retires the bookmark', () => {
		const { tr, entries } = insertPlaceholderTransaction(
			stateAt('a', 0),
			[fakeFile()],
			0,
			0,
			() => 'fixed'
		);
		const insertion = tr.state;
		const removal = removePlaceholderTransaction(insertion, 'fixed');
		expect(removal!.state.doc.toString()).toBe('a');
		expect(removal!.state.field(pendingImages)).toHaveLength(0);
		const forgotten = forgetPlaceholderTransaction(insertion, 'fixed').state;
		expect(forgotten.doc.toString()).toBe(insertion.doc.toString());
		expect(forgotten.field(pendingImages)).toHaveLength(0);
		expect(entries[0].file.name).toBe('dawn.png');
	});
});

describe('imageFilesFrom', () => {
	it('takes image items and ignores text items', () => {
		const file = fakeFile();
		const files = imageFilesFrom({
			items: [item(null, 'text/plain', 'string'), item(file), item(fakeFile('x.gif', 'image/gif'))],
			files: null
		});
		expect(files.map((f) => f.name)).toEqual(['dawn.png', 'x.gif']);
	});

	it('falls back to files when the item list is empty', () => {
		const files = imageFilesFrom({
			items: [],
			files: [fakeFile('a.png'), { name: 'notes.txt', type: 'text/plain', size: 1 } as File]
		});
		expect(files.map((f) => f.name)).toEqual(['a.png']);
	});

	it('answers [] for null payloads and text-only clipboards', () => {
		expect(imageFilesFrom(null)).toEqual([]);
		expect(imageFilesFrom({ items: [item(null, 'text/plain', 'string')], files: null })).toEqual(
			[]
		);
	});
});

describe('paste handler', () => {
	it('leaves text pastes to CodeMirror (no preventDefault)', () => {
		const view = fakeView(stateAt('hello', 5));
		const preventDefault = vi.fn();
		const handled = handleImagePaste(
			view,
			{
				clipboardData: { items: [item(null, 'text/plain', 'string')], files: null },
				preventDefault
			},
			{ upload: async () => photoFor('x', '/m/x') }
		);
		expect(handled).toBe(false);
		expect(preventDefault).not.toHaveBeenCalled();
		expect(view.state.doc.toString()).toBe('hello');
	});

	it('takes image pastes: preventDefault, placeholder at the selection, upload started', () => {
		const view = fakeView(stateAt('abcdef', 0));
		const preventDefault = vi.fn();
		const upload = vi.fn(async () => photoFor('pasted', '/m/pasted'));
		const options: ImageUploadOptions = { upload, nextId: () => 'fixed' };
		const handled = handleImagePaste(
			view,
			{ clipboardData: { items: [item(fakeFile('pasted.png'))], files: null }, preventDefault },
			options
		);
		expect(handled).toBe(true);
		expect(preventDefault).toHaveBeenCalledTimes(1);
		expect(view.state.doc.toString()).toBe(`${placeholderText('pasted.png', 'fixed')}abcdef`);
		expect(view.state.field(pendingImages)).toHaveLength(1);
		expect(upload).toHaveBeenCalledTimes(1);
	});

	it('replaces a selection like a native paste', () => {
		const view = fakeView(stateAt('abcdef', 1));
		view.dispatch(view.state.update({ selection: { anchor: 1, head: 4 } }));
		handleImagePaste(
			view,
			{ clipboardData: { items: [item(fakeFile())], files: null }, preventDefault: () => {} },
			{ upload: async () => photoFor('dawn', '/m/1'), nextId: () => 'fixed' }
		);
		expect(view.state.doc.toString()).toBe(`a${placeholderText('dawn.png', 'fixed')}ef`);
	});
});

describe('drop handler', () => {
	it('anchors at the pointer and ignores non-image drags', () => {
		const view = fakeView(stateAt('abcdef', 0), 3);
		const preventDefault = vi.fn();
		const upload = vi.fn(async () => photoFor('dropped', '/m/dropped'));
		const handled = handleImageDrop(
			view,
			{
				dataTransfer: { items: [item(fakeFile('dropped.png'))], files: null },
				clientX: 10,
				clientY: 20,
				preventDefault
			},
			{ upload, nextId: () => 'fixed' }
		);
		expect(handled).toBe(true);
		expect(preventDefault).toHaveBeenCalledTimes(1);
		expect(view.state.doc.toString()).toBe(`abc${placeholderText('dropped.png', 'fixed')}def`);

		const untouched = fakeView(stateAt('abc', 0));
		const noImage = handleImageDrop(
			untouched,
			{
				dataTransfer: { items: [item(null, 'text/plain', 'string')], files: null },
				clientX: 0,
				clientY: 0,
				preventDefault
			},
			{ upload }
		);
		expect(noImage).toBe(false);
		expect(untouched.state.doc.toString()).toBe('abc');
	});

	it('falls back to the cursor when the pointer has no document position', () => {
		const view = fakeView(stateAt('abc', 2));
		handleImageDrop(
			view,
			{
				dataTransfer: { items: [item(fakeFile())], files: null },
				clientX: 0,
				clientY: 0,
				preventDefault: () => {}
			},
			{ upload: async () => photoFor('dawn', '/m/1'), nextId: () => 'fixed' }
		);
		expect(view.state.doc.toString()).toBe(`ab${placeholderText('dawn.png', 'fixed')}c`);
	});
});

describe('runImageUploads', () => {
	function insert(files: File[], id: () => string) {
		return insertPlaceholderTransaction(stateAt(''), files, 0, 0, id);
	}

	it('uploads sequentially and swaps every placeholder for its markdown', async () => {
		const view = fakeView(stateAt(''));
		const order: string[] = [];
		let n = 0;
		const { tr, entries } = insert([fakeFile('a.png'), fakeFile('b.png')], () => `id-${++n}`);
		view.dispatch(tr);
		await runImageUploads(view, entries, {
			upload: async (file) => {
				order.push(file.name);
				return photoFor(file.name.replace('.png', ' alt'), `/m/${file.name}`);
			}
		});
		expect(order).toEqual(['a.png', 'b.png']);
		expect(view.state.doc.toString()).toBe('![a alt](/m/a.png)\n![b alt](/m/b.png)');
		expect(view.state.field(pendingImages)).toHaveLength(0);
	});

	it('a failed upload erases its marker and reports the reason', async () => {
		const view = fakeView(stateAt('keep', 0));
		const onNotice = vi.fn();
		const { tr, entries } = insertPlaceholderTransaction(
			view.state,
			[fakeFile('bad.png')],
			0,
			0,
			() => 'fixed'
		);
		view.dispatch(tr);
		await runImageUploads(view, entries, {
			upload: async () => {
				throw new Error('relay refused');
			},
			onNotice
		});
		expect(view.state.doc.toString()).toBe('keep');
		expect(view.state.field(pendingImages)).toHaveLength(0);
		expect(onNotice).toHaveBeenCalledWith({
			kind: 'danger',
			message: "Couldn't upload bad.png: relay refused"
		});
	});

	it('a placeholder deleted mid-upload finishes the upload without reinserting', async () => {
		const view = fakeView(stateAt(''));
		const onNotice = vi.fn();
		const { tr, entries } = insert([fakeFile('dawn.png')], () => 'fixed');
		const entry = entries[0];
		view.dispatch(tr);
		await runImageUploads(view, entries, {
			upload: async () => {
				// the author deletes the marker while the bytes fly
				view.dispatch(
					view.state.update({ changes: { from: entry.from, to: entry.to, insert: '' } })
				);
				return photoFor('dawn', '/m/dawn');
			},
			onNotice
		});
		expect(view.state.doc.toString()).toBe('');
		expect(view.state.field(pendingImages)).toHaveLength(0);
		expect(onNotice).toHaveBeenCalledWith({
			kind: 'warn',
			message: 'dawn uploaded — the placeholder was removed'
		});
		expect(currentPendingImage(view.state, 'fixed')).toBeUndefined();
	});
});

describe('createImageUploadExtension', () => {
	it('composes the bookmark field with the paste/drop handlers', () => {
		const extension = createImageUploadExtension({ upload: async () => photoFor('x', '/m/x') });
		expect(Array.isArray(extension)).toBe(true);
		expect(extension).toHaveLength(2);
	});
});
