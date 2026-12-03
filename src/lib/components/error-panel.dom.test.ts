// The shared error boundary's copy and actions (DESIGN-PORTAL §6.4 state
// grammar): 404 is the designed frame; the palette door is only offered by
// the in-shell boundary that actually has a palette behind it.
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ErrorPanel from './ErrorPanel.svelte';

describe('the error panel', () => {
	it('renders the designed 404 copy', () => {
		const { getByText, getByRole } = render(ErrorPanel, { props: { status: 404 } });
		expect(getByText('This path is not in the estate.')).toBeTruthy();
		expect(getByText('The route may have moved, or your scopes may not grant it.')).toBeTruthy();
		expect(getByRole('button', { name: 'Back to Home' })).toBeTruthy();
	});

	it('offers the palette door when a palette exists', async () => {
		let searched = 0;
		const { getByRole } = render(ErrorPanel, {
			props: { status: 404, onSearch: () => searched++ }
		});
		await fireEvent.click(getByRole('button', { name: 'Open search' }));
		expect(searched).toBe(1);
	});

	it('omits the palette door when no palette exists', () => {
		const { queryByRole } = render(ErrorPanel, { props: { status: 404 } });
		expect(queryByRole('button', { name: 'Open search' })).toBeNull();
	});

	it('names the expired session and its way back', () => {
		const { getByText, getByRole } = render(ErrorPanel, { props: { status: 401 } });
		expect(getByText('Session ended')).toBeTruthy();
		expect(getByRole('button', { name: 'Sign in again' })).toBeTruthy();
	});
});
