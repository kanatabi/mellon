// The closed select value must not wrap: a long project name (e.g.
// "Testing Project · completed") is a single-line ellipsized label, so the
// trigger keeps the same height as the field beside it (2026-11-27). The
// 2026-12-03 QA round then compacted the shared trigger: one line, house
// 32px default (26px `sm`), and the 44px hit as an invisible overlay.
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

	it('keeps label and value on one leading-none line', () => {
		const { container } = render(Fixture);
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		expect(trigger.className).toContain('inline-flex');
		expect(trigger.className).toContain('items-center');
		expect(trigger.className).toContain('leading-none');
	});

	it('is the compact 32px default inside a 44px hit frame', () => {
		const { container } = render(Fixture);
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		// py-2 (16px) + 14px leading-none text + 2px border = 32px
		expect(trigger.className).toContain('py-2');
		expect(trigger.className).toContain('text-sm');
		expect(trigger.className).toContain('touch-target');
		expect(trigger.getAttribute('data-size')).toBe('default');
	});

	it('shrinks the sm variant without losing the hit frame', () => {
		const { container } = render(Fixture, { props: { size: 'sm' } });
		const trigger = container.querySelector('[data-slot="select-trigger"]')!;
		expect(trigger.getAttribute('data-size')).toBe('sm');
		expect(trigger.className).toContain('py-1.5');
		expect(trigger.className).toContain('text-xs');
		expect(trigger.className).toContain('touch-target');
	});
});
