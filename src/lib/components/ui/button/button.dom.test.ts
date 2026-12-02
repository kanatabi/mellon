// The portal's mobile size family (spec §5.5/§6.1). These are opt-in
// `max-lg` boxes: the desktop box must survive untouched, so each test pins
// both sides — the visible mobile height/radius and the absence of a plain
// override that would rewrite 1024+.
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Button from './button.svelte';

function classes(el: Element) {
	return new Set(el.className.split(/\s+/));
}

function hasMaxLgClass(tokenSet: Set<string>, prefix: string) {
	return [...tokenSet].some((token) => token.startsWith(prefix));
}

describe('the mobile button sizes', () => {
	it('keeps the desktop primary box on the 1024 shell', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'primary', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('h-auto');
		expect(c).toContain('px-4');
		expect(c).toContain('py-2');
		expect(c).toContain('rounded-lg');
		expect(c).not.toContain('rounded-md');
		expect(hasMaxLgClass(c, 'max-lg:h-')).toBe(false);
	});

	it('primary action is 40 visible / 6 radius below 1024 only', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'primary', size: 'mobile', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:h-10');
		expect(c).toContain('max-lg:rounded-md');
		// exactly one radius per breakpoint: the mobile 6px never competes
		// with another `max-lg` radius on the same element
		expect(c).not.toContain('max-lg:rounded-lg');
		// the desktop half stays the registry primary: 8px, never 6px
		expect(c).toContain('rounded-lg');
		expect(c).not.toContain('rounded-md');
		expect(c).not.toContain('h-10');
	});

	it('secondary action is 40 visible / 8 radius below 1024 only', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'secondary', size: 'mobile', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:h-10');
		// the 8px house radius is unscoped and holds on both sides
		expect(c).toContain('rounded-lg');
		expect(c).not.toContain('h-10');
	});

	it('quiet action is 40 visible / 8 radius below 1024 only', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'quiet', size: 'mobile', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:h-10');
		expect(c).toContain('rounded-lg');
		// the cast's padding-sized quiet chip keeps its desktop h-auto
		expect(c).toContain('h-auto');
		expect(c).not.toContain('rounded-md');
	});

	it('soft keeps the house 8px below 1024 without touching its desktop 6px', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'soft', size: 'mobile', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:h-10');
		expect(c).toContain('max-lg:rounded-lg');
		expect(c).toContain('rounded-md');
	});

	it('filter chip is 36 visible / 8 radius below 1024 only', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'quiet', size: 'mobile-chip', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:h-9');
		expect(c).toContain('rounded-lg');
		expect(c).not.toContain('h-9');
	});

	it('icon target is a 44 square / 8 radius below 1024 only', () => {
		const { getByRole } = render(Button, {
			props: { variant: 'ghost', size: 'mobile-icon', children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:size-11');
		expect(c).toContain('max-lg:rounded-lg');
		expect(c).toContain('max-lg:p-0');
		// the desktop icon stays the registry circle
		expect(c).toContain('size-8');
		expect(c).toContain('rounded-full');
		expect(c).not.toContain('max-lg:rounded-full');
	});
});
