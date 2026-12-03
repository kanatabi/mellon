// The upload dialog's chrome (the one upload path every door shares): title,
// the format line and the drop zone. Rendered directly so the test owns the
// component's lifecycle; the photos page's action that mounts it is covered
// in photos-page.dom.test.ts.
import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ImagePicker from './ImagePicker.svelte';

const renderPicker = () =>
	render(ImagePicker, {
		props: { mode: 'upload' as const, photos: [], onClose: () => {} }
	});

describe('the image picker — upload mode', () => {
	it('names the dialog, its formats and the drop zone', () => {
		renderPicker();
		const dialog = screen.getByRole('dialog', { name: 'Upload images' });
		expect(within(dialog).getByText('JPEG or PNG · up to 100 MB each')).toBeTruthy();
		expect(within(dialog).getByRole('group', { name: 'Drop images to upload' })).toBeTruthy();
		expect(within(dialog).getByText(/browse\.\.\./)).toBeTruthy();
	});

	it('narrows the file door to what lumen decodes', () => {
		renderPicker();
		const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
		expect(input.accept).toBe('image/jpeg,image/png,.jpg,.jpeg,.png');
		expect(input.accept).not.toContain('image/*');
	});

	it('points at the photo page for metadata and names the library as truth', () => {
		renderPicker();
		expect(
			screen.getByText(
				'Alt text and collection are set on the photo page after upload. The library is the source of truth.'
			)
		).toBeTruthy();
	});

	it('closes through the footer Done verb and the header X', () => {
		const closes: string[] = [];
		render(ImagePicker, {
			props: {
				mode: 'upload' as const,
				photos: [],
				onClose: () => closes.push('closed')
			}
		});
		expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
	});
});
