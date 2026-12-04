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

/**
 * The platform contract (DESIGN-PORTAL §5.5/§6.1): visible box stays the
 * designed size, the 44px hit frame (48dp on coarse pointers) is the
 * `max-lg:touch-target` overlay from layout.css. The overlay must ride the
 * mobile size only — a desktop button keeps the desktop target — and it must
 * never be expressed by growing the visible height or padding.
 */
describe('the mobile hit frame', () => {
	const MOBILE = [
		{ size: 'mobile' as const, visible: 'max-lg:h-10' },
		{ size: 'mobile-chip' as const, visible: 'max-lg:h-9' },
		{ size: 'mobile-icon' as const, visible: 'max-lg:size-11' }
	];

	it.each(MOBILE)('$size carries the 44px overlay beside its visible box', ({ size, visible }) => {
		const { getByRole } = render(Button, {
			props: { variant: 'ghost', size, children: undefined as never }
		});
		const c = classes(getByRole('button'));
		expect(c).toContain('max-lg:touch-target');
		// the visible half is untouched by the overlay
		expect(c).toContain(visible);
		// and the frame is not faked by growing the control's own padding
		// (the icon size's `max-lg:p-0` is its designed icon reset, not slop)
		if (size !== 'mobile-icon') {
			expect([...c].some((token) => token.startsWith('max-lg:p-'))).toBe(false);
		}
	});

	it('never puts the overlay on the desktop sizes', () => {
		for (const size of ['default', 'lg', 'icon', 'icon-sm'] as const) {
			const { getByRole, unmount } = render(Button, {
				props: { size, children: undefined as never }
			});
			const c = classes(getByRole('button'));
			expect([...c].some((token) => token.includes('touch-target'))).toBe(false);
			unmount();
		}
	});
});
