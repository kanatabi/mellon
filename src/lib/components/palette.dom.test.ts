// The command palette's four designed states (DESIGN §14.2 "10 Command
// palette": commands, content, pages, all) plus the behavior that keeps them
// honest: one registry, keyboard navigation, scope gating and the empty
// states. The frames are the source of truth for the shell anatomy; these
// assertions pin the state grammar, not pixel values.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { Command } from '#lib/commands.ts';
import Palette from './Palette.svelte';

const { search } = vi.hoisted(() => ({ search: vi.fn() }));

vi.mock('#lib/api/client.ts', () => ({ client: { search } }));

beforeAll(() => {
	// happy-dom's Animation.cancel() rejects its own finished promise; Svelte
	// transitions cancel on unmount, so every palette left an unhandled
	// rejection after the test passed (same shim as layout-nav.dom.test).
	Element.prototype.animate = () =>
		({
			cancel() {},
			onfinish: null,
			playState: 'finished',
			currentTime: 0,
			effect: null
		}) as unknown as Animation;
});

afterEach(() => {
	vi.useRealTimers();
	search.mockReset();
});

interface Harness {
	commands: Command[];
	onClose: Mock;
	importImage: Mock;
	newPost: Mock;
	dashboard: Mock;
	recent: Mock;
}

function harness(): Harness {
	const importImage = vi.fn();
	const newPost = vi.fn();
	const dashboard = vi.fn();
	const recent = vi.fn();
	return {
		importImage,
		newPost,
		dashboard,
		recent,
		onClose: vi.fn(),
		commands: [
			{ id: 'action.import-image', title: 'Import image', group: 'actions', run: importImage },
			{
				id: 'action.new-post',
				title: 'New post',
				group: 'actions',
				shortcut: 'n',
				run: newPost
			},
			{
				id: 'toggle.mode',
				title: 'Toggle mode',
				group: 'actions',
				shortcut: 'light',
				run: vi.fn()
			},
			{
				id: 'go.dashboard',
				title: 'Dashboard',
				group: 'go to',
				shortcut: 'g d',
				run: dashboard
			},
			{ id: 'go.posts', title: 'Posts', group: 'go to', shortcut: 'g p', run: vi.fn() },
			{ id: 'go.settings', title: 'Settings', group: 'go to', run: vi.fn() },
			{
				id: 'recent.ledger',
				title: 'On keeping a private ledger',
				group: 'open recent',
				run: recent
			}
		]
	};
}

function mount() {
	const h = harness();
	render(Palette, { commands: h.commands, onClose: h.onClose });
	return h;
}

const dialog = () => screen.getByRole('dialog', { name: 'Command palette' });
const input = () => within(dialog()).getByRole('textbox');
const rows = () => within(dialog()).getAllByRole('option');
const rowText = () => rows().map((row) => row.textContent?.replace(/\s+/g, ' ').trim() ?? '');

/** Type character by character: the sigil grammar arms on the SPACE
 *  keystroke, exactly as a human enters it. */
async function type(value: string) {
	for (const ch of value) {
		const el = input() as HTMLInputElement;
		await fireEvent.input(el, { target: { value: el.value + ch } });
		await tick();
	}
}

/** An input that arms a mode the way the grammar does (`> `, `/ `, `# `). */
async function arm(sigil: string, value = '') {
	await type(`${sigil} `);
	await type(value);
}

describe('the palette anatomy (all state)', () => {
	it('draws the 50px shell with the Esc key and no mode chip', () => {
		mount();

		expect(dialog().getAttribute('data-palette-mode')).toBe('all');
		expect(dialog().querySelector('[data-palette-chip]')).toBeNull();
		expect(input().getAttribute('placeholder')).toBe('Type a command or search…');

		const shell = dialog().querySelector('label') as HTMLElement;
		expect(shell.className).toContain('h-[50px]');
		const esc = within(shell).getByText('Esc');
		expect(esc.className).toContain('bg-accent');
	});

	it('labels every row by group in a fixed column so titles align', () => {
		mount();

		const labels = rows().map(
			(row) => row.querySelector<HTMLElement>('[data-group-label]')?.textContent?.trim() ?? ''
		);
		expect(labels).toEqual([
			'actions',
			'actions',
			'actions',
			'go to',
			'go to',
			'go to',
			'open recent'
		]);

		for (const row of rows()) {
			const label = row.querySelector<HTMLElement>('[data-group-label]');
			expect(label?.className).toContain('w-20');
			expect(label?.className).toContain('text-[9px]');
		}

		// No brand accent in the all state (the oracle has zero brand-violet
		// pixels): the selected label sits on ink/2, the rest on ink/3-ish,
		// and the emphasis is the accent wash plus the semibold title.
		const selected = rows()[0];
		const selectedLabel = selected.querySelector<HTMLElement>('[data-group-label]');
		expect(selectedLabel?.className).toContain('text-muted-foreground');
		expect(selectedLabel?.className).not.toContain('text-brand');
		expect(selectedLabel?.className).not.toContain('text-muted-foreground/60');

		const selectedButton = selected.querySelector('button') as HTMLElement;
		expect(selectedButton.className).toContain('bg-accent');
		const selectedTitle = selected.querySelector('[data-group-label] + span');
		expect(selectedTitle?.className).toContain('font-semibold');

		for (const row of rows().slice(1)) {
			expect(row.querySelector<HTMLElement>('[data-group-label]')?.className).toContain(
				'text-muted-foreground/60'
			);
		}
	});

	it('shows the sigil legend with each key, only while the palette is idle', async () => {
		mount();

		const legend = dialog().querySelector('[data-palette-legend]') as HTMLElement;
		expect(legend.textContent).toContain('commands');
		expect(legend.textContent).toContain('content');
		expect(legend.textContent).toContain('pages');

		const keys = [...legend.querySelectorAll('kbd')].map((k) => k.textContent?.trim());
		expect(keys).toEqual(['>', '/', '#']);

		await type('n');
		expect(dialog().querySelector('[data-palette-legend]')).toBeNull();
	});
});

describe('the commands state', () => {
	it('arms `> `, names the scope and lists actions only', async () => {
		mount();
		await arm('>');

		expect(dialog().getAttribute('data-palette-mode')).toBe('commands');
		const chip = dialog().querySelector<HTMLElement>('[data-palette-chip="commands"]');
		expect(chip).toBeTruthy();
		expect(chip?.textContent).toContain('commands');
		expect(chip?.className).toContain('bg-accent-subtle');
		expect(chip?.className).toContain('border-brand');
		expect(input().getAttribute('placeholder')).toBe('Filter commands…');

		expect(rowText()).toEqual(['Import image', 'New post n', 'Toggle mode light']);
		expect(rows().some((row) => row.querySelector('[data-group-label]'))).toBe(false);
	});

	it('filters by title and renders the empty state for a dead end', async () => {
		mount();
		await arm('>', 'post');

		expect(rowText()).toEqual(['New post n']);
	});

	it('names the dead end honestly', async () => {
		mount();
		await arm('>');
		await type('zzz');

		const empty = within(dialog()).getByText(/nothing matches/);
		expect(empty.textContent).toContain('zzz');
	});
});

describe('the content state', () => {
	it('arms `/ `, asks the API and badges each result by kind', async () => {
		vi.useFakeTimers();
		search.mockResolvedValue({
			posts: [{ slug: 'estate', title: 'Three VPS, one estate', status: 'published' }],
			photos: [{ id: 'p1', alt: 'The rack, lit', width: 1600, height: 900 }],
			tags: [{ name: 'estate', posts: 3 }]
		});
		mount();

		await type('/ ');
		expect(dialog().getAttribute('data-palette-mode')).toBe('content');
		const chip = dialog().querySelector<HTMLElement>('[data-palette-chip="content"]');
		expect(chip?.textContent).toContain('content');
		expect(input().getAttribute('placeholder')).toBe('Search posts, photos, tags…');
		// no query yet: the explicit "type at least two characters" state
		expect(within(dialog()).getByText(/type at least two characters/)).toBeTruthy();

		await type('es');
		await vi.advanceTimersByTimeAsync(250);
		await tick();

		expect(search).toHaveBeenCalledWith('es');
		expect(rowText()).toEqual([
			'The rack, lit photos',
			'Three VPS, one estate posts',
			'estate tags'
		]);
		// the badges carry the wayfinding cast (photos first, then posts, tags)
		const badges = rows().map((row) => row.querySelector<HTMLElement>('[aria-hidden="true"]'));
		expect(badges.map((b) => b?.textContent?.trim())).toEqual(['photos', 'posts', 'tags']);
		expect(badges[0]?.getAttribute('style')).toContain('--accent-teal');
		expect(badges[1]?.getAttribute('style')).toContain('--accent-blue');
		expect(badges[2]?.getAttribute('style')).toContain('--accent-slate');
	});
});

describe('the pages state', () => {
	it('arms `# `, lists destinations and recents, and jumps on Enter', async () => {
		const h = mount();
		await arm('#');

		expect(dialog().getAttribute('data-palette-mode')).toBe('pages');
		const chip = dialog().querySelector<HTMLElement>('[data-palette-chip="pages"]');
		expect(chip?.textContent).toContain('pages');
		expect(input().getAttribute('placeholder')).toBe('Jump to a page…');

		expect(rowText()).toEqual([
			'Dashboard g d',
			'Posts g p',
			'Settings',
			'On keeping a private ledger'
		]);

		await fireEvent.keyDown(input(), { key: 'Enter' });
		expect(h.dashboard).toHaveBeenCalledTimes(1);
		expect(h.onClose).toHaveBeenCalledTimes(1);
	});
});

describe('keyboard behavior', () => {
	it('moves the selection with the arrows and runs the active row with Enter', async () => {
		const h = mount();
		expect(rows()[0].getAttribute('aria-selected')).toBe('true');

		await fireEvent.keyDown(input(), { key: 'ArrowDown' });
		await fireEvent.keyDown(input(), { key: 'ArrowDown' });
		expect(rows()[2].getAttribute('aria-selected')).toBe('true');
		expect(rows()[0].getAttribute('aria-selected')).toBe('false');

		await fireEvent.keyDown(input(), { key: 'ArrowUp' });
		expect(rows()[1].getAttribute('aria-selected')).toBe('true');

		await fireEvent.keyDown(input(), { key: 'Enter' });
		expect(h.newPost).toHaveBeenCalledTimes(1);
		expect(h.importImage).not.toHaveBeenCalled();
		expect(h.onClose).toHaveBeenCalledTimes(1);
	});

	it('Escape closes and focus starts in the field', async () => {
		const h = mount();
		expect(document.activeElement).toBe(input());

		await fireEvent.keyDown(input(), { key: 'Escape' });
		expect(h.onClose).toHaveBeenCalledTimes(1);
	});

	it('an empty Backspace walks back out of a forced mode', async () => {
		mount();
		await arm('>');
		expect(dialog().getAttribute('data-palette-mode')).toBe('commands');

		await fireEvent.keyDown(input(), { key: 'Backspace' });
		expect(dialog().getAttribute('data-palette-mode')).toBe('all');
		expect(dialog().querySelector('[data-palette-chip]')).toBeNull();
	});
});
