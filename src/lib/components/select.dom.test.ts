// A long project name (e.g. "Testing Project · completed") is a single-line
// ellipsized label, so the trigger keeps a one-line value. The 2026-12-03 QA
// round compacted the shared trigger: `leading-tight` (never `leading-none` —
// the value is truncated, and a tight line box cut descenders), ~36px default,
// 29px `sm`, and the 44px hit as an invisible overlay. Rows that must line up
// with neighbours pin an explicit height at the call site (h-9 drawer grid,
// h-8 composer row).
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './select-fixture.svelte';

describe('the select trigger label', () => {
	it('pins the value as a truncating, shrinkable span', () => {
		const { container } = render(Fixture);
		const trigger = container.querySelector('[data-slot="select-trigger"]');
		expect(trigger).toBeTruthy();
		expect(trigger?.className).toContain('min-w-0');
		// the arbitrary variant that targets bits-ui's value span
		expect(trigger?.className).toContain('[&>[data-slot=select-value]]:truncate');

		const value = trigger?.querySelector('[data-slot="select-value"]');
		expect(value?.textContent).toContain('Testing Project · completed');
	});

	it('keeps label and value on one line with a descender-safe line box', () => {
		const { container } = render(Fixture);
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		expect(trigger.className).toContain('inline-flex');
		expect(trigger.className).toContain('items-center');
		// the truncated value must not clip j/p/y/g
		expect(trigger.className).toContain('leading-tight');
		expect(trigger.className).not.toContain('leading-none');
	});

	it('is the compact default inside a 44px hit frame', () => {
		const { container } = render(Fixture);
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		// py-2 (16px) + 17.5px leading-tight text + 2px border ≈ 36px
		expect(trigger.className).toContain('py-2');
		expect(trigger.className).toContain('text-sm');
		expect(trigger.className).toContain('touch-target');
		expect(trigger.getAttribute('data-size')).toBe('default');
	});

	it('shrinks the sm variant without losing the hit frame', () => {
		const { container } = render(Fixture, { props: { size: 'sm' } });
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		expect(trigger.getAttribute('data-size')).toBe('sm');
		// py-1.5 (12px) + 15px leading-tight text + 2px border = 29px
		expect(trigger.className).toContain('py-1.5');
		expect(trigger.className).toContain('text-xs');
		expect(trigger.className).toContain('leading-tight');
		expect(trigger.className).not.toContain('leading-none');
		expect(trigger.className).toContain('touch-target');
	});
});
