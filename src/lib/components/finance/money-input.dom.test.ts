import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import MoneyInput from './MoneyInput.svelte';

describe('the money text input', () => {
	it('formats on blur and only commits a changed value', async () => {
		const commit = vi.fn();
		render(MoneyInput, { props: { value: 10_000, ariaLabel: 'Amount', onCommit: commit } });
		await tick();
		const input = screen.getByLabelText('Amount') as HTMLInputElement;
		expect(input.value).toBe('10.000');

		await fireEvent.focus(input);
		expect(input.value).toBe('10000');
		await fireEvent.change(input);
		await tick();
		expect(input.value).toBe('10.000');
		expect(commit).not.toHaveBeenCalled();

		await fireEvent.focus(input);
		await fireEvent.change(input);
		expect(input.value).toBe('10.000');
		expect(commit).not.toHaveBeenCalled();
		await fireEvent.input(input, { target: { value: '15000' } });
		await fireEvent.change(input);
		await tick();
		expect(input.value).toBe('15.000');
		expect(commit).toHaveBeenCalledWith(15_000);
	});

	it('reverts on Escape without committing', async () => {
		const commit = vi.fn();
		render(MoneyInput, { props: { value: 10_000, ariaLabel: 'Amount', onCommit: commit } });
		await tick();
		const input = screen.getByLabelText('Amount') as HTMLInputElement;
		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: '25000' } });
		await fireEvent.keyDown(input, { key: 'Escape' });
		await fireEvent.change(input);
		await tick();
		expect(input.value).toBe('10.000');
		expect(commit).not.toHaveBeenCalled();
	});

	it('keeps null distinct from zero in nullable mode', async () => {
		const commit = vi.fn();
		render(MoneyInput, {
			props: { value: null, nullable: true, ariaLabel: 'Target', onCommit: commit }
		});
		await tick();
		const input = screen.getByLabelText('Target') as HTMLInputElement;
		expect(input.value).toBe('');
		await fireEvent.focus(input);
		await fireEvent.change(input);
		expect(commit).not.toHaveBeenCalled();

		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: '5000' } });
		await fireEvent.change(input);
		expect(commit).toHaveBeenLastCalledWith(5_000);

		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: '' } });
		await fireEvent.change(input);
		expect(commit).toHaveBeenLastCalledWith(null);

		await fireEvent.focus(input);
		await fireEvent.input(input, { target: { value: '0' } });
		await fireEvent.change(input);
		expect(commit).toHaveBeenLastCalledWith(0);
	});
});
