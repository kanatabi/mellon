import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './list-states-fixture.svelte';

const states = () => document.body.querySelectorAll('[data-slot]');

describe('the list states', () => {
	it('renders a minimal empty state: title only', () => {
		render(Fixture);
		const [minimal] = states();
		expect(minimal.getAttribute('data-slot')).toBe('empty-state');
		expect(minimal.textContent).toContain('Nothing here yet');
		expect(minimal.querySelector('svg')).toBeNull();
	});

	it('renders the full empty state: icon, title, description, action', async () => {
		render(Fixture);
		const action = screen.getByRole('button', { name: 'Clear filters' });
		const full = action.closest('[data-slot="empty-state"]')!;
		expect(full.querySelector('svg')).toBeTruthy();
		expect(full.textContent).toContain('No posts match these filters');
		expect(full.textContent).toContain('Three filters are active.');
		await fireEvent.click(action);
		expect(screen.getByText('1')).toBeTruthy();
	});

	it('holds the loading height with the requested number of skeleton rows', () => {
		render(Fixture);
		const loading = [...states()].find((node) =>
			node.textContent?.includes('Reading the corpus…')
		)!;
		expect(loading.getAttribute('role')).toBe('status');
		const bars = loading.querySelector('[aria-hidden="true"]')!;
		expect(bars.children).toHaveLength(2);
		for (const row of [...bars.children]) {
			expect(row.children[0]!.children).toHaveLength(2);
			expect(row.children[1]).toBeTruthy();
		}
		expect(loading.textContent).toContain('Reading the corpus…');
		expect(loading.textContent).not.toContain('Rows hold the real height');
	});

	it('renders the loading hint when given', () => {
		render(Fixture);
		const hinted = [...states()].find((node) => node.textContent?.includes('lumen is answering'))!;
		expect(hinted.textContent).toContain('Reading the corpus…');
	});

	it('renders the error state with a custom retry label and no invented detail', async () => {
		render(Fixture);
		const reload = screen.getByRole('button', { name: 'Reload' });
		const error = reload.closest('[data-slot="error-state"]')!;
		expect(error.getAttribute('role')).toBe('alert');
		expect(error.textContent).toContain("Couldn't reach lumen");
		expect(error.textContent).toContain('The relay returned 503.');
		expect(error.textContent).not.toContain('x-request-id');
		await fireEvent.click(reload);
		expect(screen.getByText('1')).toBeTruthy();
	});

	it('renders a given detail line verbatim and no retry button without a handler', () => {
		render(Fixture);
		const withDetail = [...document.body.querySelectorAll('[data-slot="error-state"]')].find(
			(node) => node.textContent?.includes('x-request-id')
		)!;
		expect(withDetail.textContent).toContain('503 · x-request-id 9f3c21 · retried 2× · 14:02:11');
		expect(withDetail.querySelector('button')).toBeNull();
	});
});
