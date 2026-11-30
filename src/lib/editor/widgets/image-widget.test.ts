import { describe, expect, it } from 'vitest';
import { parseImageAt, parseInlineImages } from './image-widget.ts';

describe('parseImageAt — inline image syntax', () => {
	it('parses alt, source and range', () => {
		const image = parseImageAt('![alt](img.png)', 0);
		expect(image).toEqual({
			from: 0,
			to: 15,
			alt: 'alt',
			src: 'img.png',
			title: null
		});
	});

	it('preserves a double-quoted title', () => {
		expect(parseImageAt('![alt](img.png "A title")', 0)?.title).toBe('A title');
	});

	it('preserves single-quoted and parenthesised titles', () => {
		expect(parseImageAt("![alt](img.png 'A title')", 0)?.title).toBe('A title');
		expect(parseImageAt('![alt](img.png (A title))', 0)?.title).toBe('A title');
	});

	it('supports angle-bracket destinations and balanced parentheses', () => {
		expect(parseImageAt('![a](<my image.png>)', 0)?.src).toBe('my image.png');
		expect(parseImageAt('![a](foo(bar).png)', 0)?.src).toBe('foo(bar).png');
	});

	it('handles escaped brackets and nested brackets in alt text', () => {
		expect(parseImageAt('![a \\] b](x)', 0)?.alt).toBe('a ] b');
		expect(parseImageAt('![a [b] c](x)', 0)?.alt).toBe('a [b] c');
	});

	it('rejects malformed images', () => {
		expect(parseImageAt('![alt](src', 0)).toBeNull();
		expect(parseImageAt('![alt]', 0)).toBeNull();
		expect(parseImageAt('![alt]()', 0)).toBeNull();
		expect(parseImageAt('[alt](src)', 0)).toBeNull();
	});
});

describe('parseInlineImages — line scan', () => {
	it('finds every image with absolute offsets into the line', () => {
		const text = 'x ![a](1.png) y ![b](2.png "T")';
		const images = parseInlineImages(text);
		expect(images).toHaveLength(2);
		expect(images[0]).toMatchObject({ from: 2, alt: 'a', src: '1.png', title: null });
		expect(images[0].to).toBe(text.indexOf(')') + 1);
		expect(images[1]).toMatchObject({ alt: 'b', src: '2.png', title: 'T' });
		expect(text.slice(images[1].from, images[1].to)).toBe('![b](2.png "T")');
	});

	it('ignores escaped image markers', () => {
		expect(parseInlineImages('\\![a](b)')).toEqual([]);
	});

	it('does not stop a later image after malformed syntax', () => {
		const images = parseInlineImages('![broken] ![good](x.png)');
		expect(images.map((image) => image.src)).toEqual(['x.png']);
	});
});
