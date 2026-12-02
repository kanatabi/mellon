// The link sheet — the compose link door (DESIGN-PORTAL §5.4): Link text
// prefilled with the editor's selection, URL required, `[text](url)` out —
// and the sheet rides ABOVE the OS keyboard (the visualViewport inset),
// never behind it and never drawing one of its own.
import { render, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LinkSheet from './LinkSheet.svelte';

afterEach(() => {
	delete (window as { visualViewport?: unknown }).visualViewport;
	delete (window as { innerHeight?: unknown }).innerHeight;
});

function stubKeyboard(innerHeight: number, height: number) {
	const listeners = { resize: new Set<() => void>(), scroll: new Set<() => void>() };
	Object.defineProperty(window, 'visualViewport', {
		value: {
			height,
			offsetTop: 0,
			addEventListener: (t: 'resize' | 'scroll', cb: () => void) => void listeners[t].add(cb),
			removeEventListener: (t: 'resize' | 'scroll', cb: () => void) => void listeners[t].delete(cb)
		},
		configurable: true
	});
	Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
	return { fire: (t: 'resize' | 'scroll') => void listeners[t].forEach((cb) => cb()) };
}

async function openSheet() {
	const oninsert = vi.fn();
	const results = render(LinkSheet, {
		props: { open: true, prefill: 'bold text', oninsert }
	});
	await tick();
	await tick();
	return { ...results, oninsert };
}

describe('the link sheet', () => {
	it('seeds Link text from the selection and requires a URL before Insert', async () => {
		const { getByRole, getByLabelText } = await openSheet();
		expect((getByLabelText('Link text') as HTMLInputElement).value).toBe('bold text');
		const insert = getByRole('button', { name: 'Insert' }) as HTMLButtonElement;
		expect(insert.disabled).toBe(true);
	});

	it('answers with [text](url) and closes — Enter in the URL field is the same door', async () => {
		const { getByLabelText, queryByRole, oninsert } = await openSheet();
		const url = getByLabelText('URL') as HTMLInputElement;
		url.value = 'https://gofar.id';
		url.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();
		url.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
		);
		await tick();
		await tick();
		expect(oninsert).toHaveBeenCalledWith('bold text', 'https://gofar.id');
		// closed: gone from the tree, or already data-state=closed on its
		// way out (bits-ui unmounts behind the out-animation)
		await waitFor(() => {
			const el = queryByRole('dialog');
			expect(el === null || el.getAttribute('data-state') === 'closed').toBe(true);
		});
	});

	it('Insert answers through the button too, with trimmed inputs', async () => {
		const { getByLabelText, getByRole, oninsert } = await openSheet();
		const url = getByLabelText('URL') as HTMLInputElement;
		url.value = '  https://gofar.id  ';
		url.dispatchEvent(new Event('input', { bubbles: true }));
		const text = getByLabelText('Link text') as HTMLInputElement;
		text.value = 'the docs';
		text.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();
		getByRole('button', { name: 'Insert' }).click();
		await tick();
		expect(oninsert).toHaveBeenCalledWith('the docs', 'https://gofar.id');
	});

	it('rides above the OS keyboard — lifted by the covered height, capped to what is left', async () => {
		const { fire } = stubKeyboard(800, 500);
		const { getByRole, getByLabelText } = await openSheet();
		const content = getByRole('dialog');
		// the user taps the URL field — that focus is what opens the OS
		// keyboard; the resize that follows is the browser's own signal
		(getByLabelText('URL') as HTMLInputElement).focus();
		fire('resize');
		await tick(); // the lift rides the flush after the state write
		expect(content.style.bottom).toBe('300px');
		expect(content.style.maxHeight).toBe('calc(100vh - 300px)');

		// keyboard dismissed: the sheet settles back to the layout bottom
		Object.defineProperty(window.visualViewport!, 'height', { value: 800, configurable: true });
		fire('resize');
		await tick();
		expect(content.style.bottom).toBe('');
	});

	it('stays at the layout bottom without a keyboard to dodge', async () => {
		const { getByRole } = await openSheet();
		const content = getByRole('dialog');
		expect(content.style.bottom).toBe('');
	});
});
