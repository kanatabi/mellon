// keyboard-inset — the OS keyboard rider (compose round, §5.4): the app
// never draws a keyboard; it only measures how much the OS's covers the
// layout viewport, and only while a text surface holds focus.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyboardInsetPx, trackKeyboardInset } from './keyboard-inset.ts';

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
});
