// The mode switch (DESIGN-PORTAL §5.3): the desktop icon form and the phone
// pill both announce the mode they switch TO, so the visible label and the
// accessible name agree.
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ThemeToggle from './ThemeToggle.svelte';

describe('the theme toggle', () => {
	it('icons the current mode and names the target mode', () => {
		const { getByRole } = render(ThemeToggle, { props: { mode: 'light', onToggle: () => {} } });
		expect(getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy();
	});

	it('the pill labels the target mode it switches to', () => {
		const { getByText } = render(ThemeToggle, {
			props: { mode: 'light', variant: 'pill', onToggle: () => {} }
		});
		expect(getByText('dark')).toBeTruthy();
	});

	it('fires the one toggle callback', async () => {
		let flipped = 0;
		const { getByRole } = render(ThemeToggle, {
			props: { mode: 'dark', onToggle: () => flipped++ }
		});
		await fireEvent.click(getByRole('button', { name: 'Switch to light mode' }));
		expect(flipped).toBe(1);
	});
});
