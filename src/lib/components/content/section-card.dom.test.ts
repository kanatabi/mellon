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
	it('wears the house card shell: 8px radius, hairline border, card surface', () => {
		const { container } = render(SectionCard, { props: { children } });
		const card = container.querySelector('[data-slot="section-card"]');
		expect(card, 'the card').toBeTruthy();
		expect(card!.className).toContain('rounded-lg');
		expect(card!.className).toContain('border-border');
		expect(card!.className).toContain('bg-card');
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

	it('an untitled shell renders no header and still renders its children', () => {
		const { container, getByText } = render(SectionCard, { props: { children } });
		const card = container.querySelector('[data-slot="section-card"]')!;
		expect(card.querySelector('header')).toBeNull();
		expect(getByText('Body copy')).toBeTruthy();
	});
});
