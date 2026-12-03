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

	const modes = $derived(preferenceModesOf(themeState.theme));
</script>

<div
	class="flex w-fit shrink-0 rounded-lg border border-border bg-muted p-0.5"
	role="radiogroup"
	aria-label="Mode"
>
	{#each modes as m (m)}
		<button
			type="button"
			role="radio"
			aria-checked={themeState.mode === m}
			onclick={() => setMode(m)}
			class="touch-target flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors {themeState.mode ===
			m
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
			{m === 'dark' ? 'Dark' : m === 'system' ? 'System' : 'Light'}
		</button>
	{/each}
</div>
