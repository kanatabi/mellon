// The status badge (DESIGN-PORTAL §6.3): one label, one dot, semantic tones
// from shipped tokens. It is a label, never a control, and carries no literal
// colour values.
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import StatusBadge from './status-badge.svelte';

const CASES = [
	{ tone: 'published', dot: 'bg-diff-add', quiet: false },
	{ tone: 'positive', dot: 'bg-diff-add', quiet: false },
	{ tone: 'draft', dot: 'bg-accent-amber', quiet: false },
	{ tone: 'attention', dot: 'bg-accent-amber', quiet: false },
	{ tone: 'unpublished', dot: 'bg-muted-foreground/50', quiet: true },
	{ tone: 'neutral', dot: 'bg-muted-foreground/50', quiet: true }
] as const;

describe('the status badge', () => {
	it('renders the label as text and marks the tone for styling hooks', () => {
		const { container } = render(StatusBadge, {
			props: { label: 'Published', tone: 'published' }
		});
		const badge = container.querySelector('[data-slot="status-badge"]');
		expect(badge, 'the badge').toBeTruthy();
		expect(badge!.getAttribute('data-tone')).toBe('published');
		expect(badge!.textContent?.trim()).toBe('Published');
	});

	it('maps every tone to its shipped token and quiet label', () => {
		for (const { tone, dot, quiet } of CASES) {
			const { container } = render(StatusBadge, { props: { label: tone, tone } });
			const badge = container.querySelector('[data-slot="status-badge"]')!;
			const dotEl = badge.querySelector('span');
			expect(dotEl, tone + ' dot').toBeTruthy();
			expect(dotEl!.className, tone + ' dot').toContain(dot);
			expect(dotEl!.getAttribute('aria-hidden'), tone + ' dot is decorative').toBe('true');
			expect(badge.className).toContain(quiet ? 'text-muted-foreground' : 'text-foreground');
			expect(badge.className).toContain('bg-muted');
			expect(badge.className).toContain('rounded-sm');
		}
	});

	it('is a label, not an interactive control, and contains no literal hex', () => {
		const { container, queryByRole } = render(StatusBadge, {
			props: { label: 'Draft', tone: 'draft' }
		});
		expect(queryByRole('button')).toBeNull();
		expect(container.innerHTML).not.toContain('#');
	});
});
