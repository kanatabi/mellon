import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Fixture from './data-table-fixture.svelte';

describe('the generic grouped data table', () => {
	it('renders one table with group headers and sorted rows', () => {
		const { container } = render(Fixture);
		expect(container.querySelectorAll('table')).toHaveLength(1);
		expect(screen.getByText('Team A')).toBeTruthy();
		expect(screen.getByText('Team B')).toBeTruthy();
		const names = [...container.querySelectorAll('tbody tr')]
			.map((row) => row.textContent ?? '')
			.filter((text) => /Alpha|Beta|Gamma/.test(text));
		expect(names[0]).toContain('Beta');
	});

	it('spans the group header across data and action columns', () => {
		const { container } = render(Fixture);
		const firstGroupCell = container.querySelector('tbody tr td');
		expect(firstGroupCell?.getAttribute('colspan')).toBe('3');
		expect(screen.getByRole('button', { name: 'Edit Alpha' })).toBeTruthy();
	});

	it('collapses a group without unmounting the table', async () => {
		render(Fixture);
		const toggle = screen.getAllByRole('button', { name: /Team A/ })[0];
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(screen.queryByText('Alpha')).toBeNull();
		expect(screen.getByText('Gamma')).toBeTruthy();
	});

	it('flips the sort direction from the header', async () => {
		const { container } = render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
		const names = [...container.querySelectorAll('tbody tr')]
			.map((row) => row.textContent ?? '')
			.filter((text) => /Alpha|Beta|Gamma/.test(text));
		expect(names[0]).toContain('Alpha');
	});
});
