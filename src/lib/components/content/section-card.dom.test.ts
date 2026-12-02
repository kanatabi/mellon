// The section card shell (DESIGN-PORTAL §6.4): card surfaces, the optional
// title/description header, the action slot and the children body.
import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import SectionCard from './section-card.svelte';

const actions = createRawSnippet(() => ({
	render: () => '<button type="button">Open scope catalog</button>'
}));

const children = createRawSnippet(() => ({
	render: () => '<p>Body copy</p>'
}));

describe('the section card', () => {
	it('wears the flat card shell: 8px radius, hairline border, card surface', () => {
		const { container } = render(SectionCard, { props: { children } });
		const card = container.querySelector('[data-slot="section-card"]');
		expect(card, 'the card').toBeTruthy();
		for (const cls of ['rounded-lg', 'border', 'border-border', 'bg-card']) {
			expect(card!.className, 'card lacks ' + cls).toContain(cls);
		}
		expect(card!.className).not.toContain('shadow');
	});

	it('renders the title, description, actions and children', () => {
		const { getByRole, getByText } = render(SectionCard, {
			props: {
				title: 'Access',
				description: 'Scopes are checked on every request.',
				actions,
				children
			}
		});
		expect(getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Access');
		expect(getByText('Scopes are checked on every request.')).toBeTruthy();
		expect(getByRole('button', { name: 'Open scope catalog' })).toBeTruthy();
		expect(getByText('Body copy')).toBeTruthy();
	});

	it('labels a titled section for assistive tech', () => {
		const { container, getByRole } = render(SectionCard, {
			props: { title: 'Session', children }
		});
		const card = container.querySelector('[data-slot="section-card"]')!;
		const heading = getByRole('heading', { level: 2 });
		expect(heading.id).toBeTruthy();
		expect(card.getAttribute('aria-labelledby')).toBe(heading.id);
	});

	it('an untitled shell keeps the padded body and no header', () => {
		const { container } = render(SectionCard, { props: { children } });
		const card = container.querySelector('[data-slot="section-card"]')!;
		expect(card.querySelector('header')).toBeNull();
		const body = card.querySelector('div');
		expect(body?.className).toContain('p-4');
	});
});
