// The status badge (DESIGN-PORTAL §6.3): one label, one dot, semantic tones
// from shipped tokens. It is a label, never a control, and carries no literal
// colour values. Below lg the pill tints its surface by tone; desktop keeps
// the neutral surface. `plain` is the users-table dot+label read.
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import StatusBadge from './status-badge.svelte';

const CASES = [
	{ tone: 'published', dot: 'bg-diff-add', tint: 'max-lg:bg-diff-add/10', quiet: false },
	{ tone: 'positive', dot: 'bg-diff-add', tint: 'max-lg:bg-diff-add/10', quiet: false },
	{ tone: 'draft', dot: 'bg-accent-amber', tint: 'max-lg:bg-accent-amber/10', quiet: false },
	{ tone: 'attention', dot: 'bg-accent-amber', tint: 'max-lg:bg-accent-amber/10', quiet: false },
	{ tone: 'unpublished', dot: 'bg-muted-foreground/50', tint: '', quiet: true },
	{ tone: 'neutral', dot: 'bg-muted-foreground/50', tint: '', quiet: true }
] as const;

describe('the status badge', () => {
	it('renders the label as text and marks the tone for styling hooks', () => {
		const { container } = render(StatusBadge, {
			props: { label: 'Published', tone: 'published' }
		});
		const badge = container.querySelector('[data-slot="status-badge"]');
		expect(badge, 'the badge').toBeTruthy();
		expect(badge!.getAttribute('data-tone')).toBe('published');
		expect(badge!.getAttribute('data-variant')).toBe('pill');
		expect(badge!.textContent?.trim()).toBe('Published');
	});

	it('maps every tone to its shipped dot token and phone tint', () => {
		for (const { tone, dot, tint, quiet } of CASES) {
			const { container } = render(StatusBadge, { props: { label: tone, tone } });
			const badge = container.querySelector('[data-slot="status-badge"]')!;
			const dotEl = badge.querySelector('span')!;
			expect(dotEl.className, tone + ' dot').toContain(dot);
			expect(dotEl.getAttribute('aria-hidden'), tone + ' dot is decorative').toBe('true');
			expect(badge.className, tone + ' desktop surface').toContain('bg-muted');
			if (tint) expect(badge.className, tone + ' phone tint').toContain(tint);
			expect(badge.className).toContain(quiet ? 'text-muted-foreground' : 'text-foreground');
		}
	});

	it('the plain variant drops the pill surface and keeps the dot+label', () => {
		const { container } = render(StatusBadge, {
			props: { label: 'Active', tone: 'positive', variant: 'plain' }
		});
		const badge = container.querySelector('[data-slot="status-badge"]')!;
		expect(badge.getAttribute('data-variant')).toBe('plain');
		expect(badge.className).not.toContain('bg-muted');
		expect(badge.className).not.toContain('px-2');
		expect(badge.textContent?.trim()).toBe('Active');
		expect(badge.querySelector('span')!.className).toContain('bg-diff-add');
	});

	it('is a label, not an interactive control, and contains no literal hex', () => {
		const { container, queryByRole } = render(StatusBadge, {
			props: { label: 'Draft', tone: 'draft' }
		});
		expect(queryByRole('button')).toBeNull();
		expect(container.innerHTML).not.toContain('#');
	});
});
