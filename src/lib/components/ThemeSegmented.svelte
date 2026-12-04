<script lang="ts">
	// The MODE control (within the current theme), extracted verbatim from
	// the Settings page (2026-11-16): one segmented grammar shared by
	// Settings and the account menu — never two diverging copies. Renders
	// the preferences the CURRENT theme supports — its own modes, plus
	// System when both halves exist (a one-palette theme has nothing to
	// follow). Reads/writes the global theme state directly; no props by
	// design. The THEME picker is the grouped grid beside this, not this
	// control.
	import { Monitor, Moon, Sun } from 'lucide-svelte';
	import { setMode, themeState } from '#lib/theme-state.svelte.ts';
	import { preferenceModesOf } from '#lib/theme-registry.ts';

	interface Props {
		/** Phone-sized icon-only control: labels stay as the accessible name. */
		compact?: boolean;
		/** Fill the container (the account menu's full-width mode switch). */
		fullWidth?: boolean;
	}

	let { compact = false, fullWidth = false }: Props = $props();

	const modes = $derived(preferenceModesOf(themeState.theme));

	// Radiogroup keyboard contract: arrows (and Home/End) move the selection
	// and the focus, wrapping at the ends; one tab stop (the checked radio)
	// instead of one per button. The click path and this path both end in
	// setMode, so the cookie write stays single-doored.
	function onKeydown(e: KeyboardEvent) {
		const delta =
			e.key === 'ArrowRight' || e.key === 'ArrowDown'
				? 1
				: e.key === 'ArrowLeft' || e.key === 'ArrowUp'
					? -1
					: 0;
		const jump = e.key === 'Home' ? 0 : e.key === 'End' ? modes.length - 1 : null;
		if (delta === 0 && jump === null) return;
		if (modes.length === 0) return;
		e.preventDefault();
		const current = modes.indexOf(themeState.mode);
		const next = jump ?? (current < 0 ? 0 : (current + delta + modes.length) % modes.length);
		setMode(modes[next]);
		(e.currentTarget as HTMLElement)
			.querySelectorAll<HTMLButtonElement>('[role="radio"]')
			[next]?.focus();
	}
</script>

<div
	class="flex {fullWidth
		? 'w-full'
		: 'w-fit shrink-0'} rounded-lg border border-border bg-muted p-0.5"
	role="radiogroup"
	aria-label="Mode"
	tabindex="-1"
	onkeydown={onKeydown}
>
	{#each modes as m (m)}
		<button
			type="button"
			role="radio"
			aria-checked={themeState.mode === m}
			tabindex={themeState.mode === m ? 0 : -1}
			onclick={() => setMode(m)}
			class="touch-target flex items-center {fullWidth
				? 'flex-1 justify-center'
				: ''} gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors {themeState.mode === m
				? 'bg-card text-foreground ring-1 ring-border'
				: 'text-muted-foreground hover:text-foreground'}"
		>
			{#if m === 'dark'}
				<Moon class="size-3.5" aria-hidden="true" />
			{:else if m === 'system'}
				<Monitor class="size-3.5" aria-hidden="true" />
			{:else}
				<Sun class="size-3.5" aria-hidden="true" />
			{/if}
			<span class={compact ? 'max-sm:sr-only' : ''}
				>{m === 'dark' ? 'Dark' : m === 'system' ? 'System' : 'Light'}</span
			>
		</button>
	{/each}
</div>
