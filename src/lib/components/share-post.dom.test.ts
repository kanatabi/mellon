// The share state, mounted: the copy-link row (display stripped, clipboard
// fed the FULL URL, the button's own label as feedback), the five real
// web-share targets, and the native-share door that only exists when the
// browser actually has one — with the Instagram note, which only makes
// sense beside it.
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fixture from './share-post-fixture.svelte';

const URL = 'https://gofar.id/posts/on-keeping-a-private-ledger';

function share(id: string) {
	const el = document.querySelector(`[data-share="${id}"]`);
	expect(el).toBeTruthy();
	return within(el as HTMLElement);
}

const writeText = vi.fn();

beforeEach(() => {
	writeText.mockReset();
	Object.defineProperty(navigator, 'clipboard', {
		value: { writeText },
		configurable: true
	});
});

afterEach(() => {
	Reflect.deleteProperty(navigator, 'clipboard');
	Reflect.deleteProperty(navigator, 'share');
});

describe('SharePostCard — the copy-link row', () => {
	it('shows the URL scheme-stripped and copies the FULL URL', async () => {
		writeText.mockResolvedValue(undefined);
		render(Fixture);
		const card = share('bare');
		expect(card.getByText('gofar.id/posts/on-keeping-a-private-ledger')).toBeTruthy();
		expect(card.queryByText(URL)).toBeNull(); // display only — the scheme stays out of sight
		await fireEvent.click(card.getByRole('button', { name: 'Copy' }));
		expect(writeText).toHaveBeenCalledWith(URL);
		await vi.waitFor(() => expect(card.getByRole('button', { name: 'Copied' })).toBeTruthy());
	});

	it('a blocked clipboard answers with the state that happened, not silence', async () => {
		writeText.mockRejectedValue(new Error('denied'));
		render(Fixture);
		const card = share('bare');
		await fireEvent.click(card.getByRole('button', { name: 'Copy' }));
		await vi.waitFor(() => expect(card.getByRole('button', { name: 'Blocked' })).toBeTruthy());
	});
});

describe('SharePostCard — the targets are real doors', () => {
	it('the five web-share endpoints, each carrying the encoded URL', () => {
		render(Fixture);
		const card = share('bare');
		const enc = encodeURIComponent(URL);
		expect(card.getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href')).toBe(
			`https://wa.me/?text=${enc}`
		);
		expect(card.getByRole('link', { name: 'Share on Telegram' }).getAttribute('href')).toBe(
			`https://t.me/share/url?url=${enc}`
		);
		expect(card.getByRole('link', { name: 'Share on X' }).getAttribute('href')).toBe(
			`https://twitter.com/intent/tweet?url=${enc}`
		);
		expect(card.getByRole('link', { name: 'Share on Facebook' }).getAttribute('href')).toBe(
			`https://www.facebook.com/sharer/sharer.php?u=${enc}`
		);
		expect(card.getByRole('link', { name: 'Share on LinkedIn' }).getAttribute('href')).toBe(
			`https://www.linkedin.com/sharing/share-offsite/?url=${enc}`
		);
		// every target opens its own tab, never this one
		for (const a of card.getAllByRole('link')) {
			expect(a.getAttribute('target')).toBe('_blank');
			expect(a.getAttribute('rel')).toBe('noopener noreferrer');
		}
	});

	it('no navigator.share: the native row and the Instagram note stay unrendered', () => {
		render(Fixture);
		const card = share('bare');
		expect(card.queryByRole('button', { name: /Native share/ })).toBeNull();
		expect(card.queryByText(/Instagram has no web share URL/)).toBeNull();
	});

	it('navigator.share present: the native door appears and hands it the post', async () => {
		const shareSpy = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'share', { value: shareSpy, configurable: true });
		render(Fixture);
		const card = share('bare');
		const native = card.getByRole('button', { name: 'Native share…' });
		expect(card.getByText(/Instagram has no web share URL/)).toBeTruthy();
		await fireEvent.click(native);
		expect(shareSpy).toHaveBeenCalledWith({ title: 'On keeping a private ledger', url: URL });
	});
});

describe('SharePostCard — the close door', () => {
	it('renders only when the shell hands it a close callback, and fires it', async () => {
		render(Fixture);
		expect(share('bare').queryByRole('button', { name: 'Close share' })).toBeNull();
		const closable = share('closable');
		const counter = () => document.querySelector('[data-closes]') as HTMLElement;
		const before = Number(counter().textContent);
		await fireEvent.click(closable.getByRole('button', { name: 'Close share' }));
		expect(Number(counter().textContent)).toBe(before + 1);
	});
});
