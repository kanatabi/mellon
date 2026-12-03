// keyboard-inset — the OS keyboard rider (compose round, §5.4): the app
// never draws a keyboard; it only measures how much the OS's covers the
// layout viewport, and only while a text surface holds focus.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyboardInsetPx, keyboardPadPx, trackKeyboardInset } from './keyboard-inset.ts';

function stubViewport(innerHeight: number, height: number, offsetTop = 0) {
	const listeners = { resize: new Set<() => void>(), scroll: new Set<() => void>() };
	const vv = {
		height,
		offsetTop,
		addEventListener: (t: 'resize' | 'scroll', cb: () => void) => void listeners[t].add(cb),
		removeEventListener: (t: 'resize' | 'scroll', cb: () => void) => void listeners[t].delete(cb)
	};
	Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
	Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
	return {
		fire: (t: 'resize' | 'scroll') => void listeners[t].forEach((cb) => cb()),
		vv
	};
}

afterEach(() => {
	// happy-dom owns these; hand its originals back after each stub
	delete (window as { visualViewport?: unknown }).visualViewport;
	delete (window as { innerHeight?: unknown }).innerHeight;
});

describe('keyboardInsetPx — the covered gap', () => {
	it('is the layout bottom minus the visual bottom', () => {
		expect(keyboardInsetPx(800, { height: 500, offsetTop: 0 })).toBe(300);
		expect(keyboardInsetPx(800, { height: 500, offsetTop: 40 })).toBe(260);
	});
	it('never goes negative — desktop and full-height viewports read zero', () => {
		expect(keyboardInsetPx(800, { height: 800, offsetTop: 0 })).toBe(0);
		expect(keyboardInsetPx(800, { height: 900, offsetTop: 0 })).toBe(0);
	});
});

describe('keyboardPadPx — the anchored overlap (flush band)', () => {
	it('subtracts the shell offset: a column 36px above the layout bottom pads 264 for a 300px keyboard', () => {
		// 800 layout, 300 keyboard (visible bottom 500), column bottom 764
		expect(keyboardPadPx(764, { height: 500, offsetTop: 0 })).toBe(264);
		// the band's bottom lands exactly on the keyboard's top edge
		expect(764 - keyboardPadPx(764, { height: 500, offsetTop: 0 })).toBe(500);
	});
	it('reads zero when the column already sits above the keys, never negative', () => {
		expect(keyboardPadPx(500, { height: 500, offsetTop: 0 })).toBe(0);
		expect(keyboardPadPx(400, { height: 500, offsetTop: 0 })).toBe(0);
		expect(keyboardPadPx(764, { height: 800, offsetTop: 0 })).toBe(0);
	});
	it('respects the visual offset (URL bar scrolled): 40px of offset removes 40px of pad', () => {
		expect(keyboardPadPx(764, { height: 500, offsetTop: 40 })).toBe(224);
	});
});

describe('trackKeyboardInset — the rider', () => {
	it('reports zero immediately when there is no visualViewport, and unsubscribes cleanly', () => {
		const onInset = vi.fn();
		const stop = trackKeyboardInset(onInset);
		expect(onInset).toHaveBeenCalledWith(0);
		expect(() => stop()).not.toThrow();
	});

	it('counts the keyboard only while a text surface holds focus', async () => {
		const { fire } = stubViewport(800, 500);
		const input = document.createElement('input');
		document.body.append(input);
		input.focus(); // the sheet's URL field posture

		const seen: number[] = [];
		const stop = trackKeyboardInset((px) => seen.push(px));
		expect(seen.at(-1)).toBe(300);

		// a body blur (dismiss) reads as no keyboard — even though the
		// visual viewport is still shrunk
		input.blur();
		fire('resize');
		expect(seen.at(-1)).toBe(0);

		input.focus();
		fire('resize');
		expect(seen.at(-1)).toBe(300);
		stop();
	});

	it('ignores sub-threshold coverage (URL-bar jitter, pinch zoom)', async () => {
		const { fire, vv } = stubViewport(800, 790);
		const input = document.createElement('input');
		document.body.append(input);
		input.focus();
		const seen: number[] = [];
		const stop = trackKeyboardInset((px) => seen.push(px));
		expect(seen.at(-1)).toBe(0); // 10px of coverage is not a keyboard
		vv.height = 500;
		fire('resize');
		expect(seen.at(-1)).toBe(300);
		stop();
	});

	it('with an anchor, reports the column overlap (flush band), not the raw coverage', async () => {
		const { fire, vv } = stubViewport(800, 500);
		const input = document.createElement('input');
		document.body.append(input);
		input.focus();
		const bottom = 764; // the compose column, 36px above the layout bottom
		const seen: number[] = [];
		const stop = trackKeyboardInset(
			(px) => seen.push(px),
			() => bottom
		);
		expect(seen.at(-1)).toBe(264); // 300px keyboard − 36px shell offset

		// no column measured yet ⇒ the old viewport-relative number
		const stop2 = trackKeyboardInset(
			(px) => seen.push(px),
			() => null
		);
		expect(seen.at(-1)).toBe(300);
		stop2();

		// keyboard gone ⇒ zero regardless of the anchor
		vv.height = 800;
		fire('resize');
		expect(seen.at(-1)).toBe(0);
		stop();
	});
});
