<script lang="ts">
	// ONE theme card (the theming round, 2026-11-23): name + an IN-CARD
	// variant toggle (the owner call — stacked dual panes made every card
	// a scroll of paired posters) + ONE pane. The pane is a REAL mockup
	// painted with the theme's own tokens — the card carries the theme's
	// preview values through the shared ThemePane's inline custom
	// properties, so the house utility classes (bg-card, text-foreground,
	// bg-brand…) resolve inside its scope. No CSS duplication, no iframe.
	// aria-pressed card buttons in a labeled group: every card stays tabbable.
	// The variant lens is a real radiogroup (arrow-key roving, one tab stop).
	// The variant toggle is a PREVIEW LENS, local to the card — the
	// header's segmented is the worn-mode control; this one never writes
	// the cookie. Default = the mode being worn, clamped to the theme's
	// own modes.
	import type { Snippet } from 'svelte';
	import { Check } from 'lucide-svelte';
	import type { ThemeDef } from '#lib/theme-registry.ts';
	import ThemePane from '#lib/components/ThemePane.svelte';
	import type { ThemeMode } from '#lib/theme.ts';

	interface Props {
		theme: ThemeDef;
		selected: boolean;
		/** The worn mode — the variant lens opens on it (clamped). */
		wornMode: ThemeMode;
		onSelect: () => void;
		/** Custom themes' manage row (copy/rename/delete) — the built-ins
		 *  render none. The actions belong to the PAGE, not this card. */
		actions?: Snippet;
	}

	let { theme, selected, wornMode, onSelect, actions }: Props = $props();

	// the card remounts per open; the worn mode IS the honest seed for the
	// preview lens
	// svelte-ignore state_referenced_locally
	let variant = $state<ThemeMode>(theme.modes.includes(wornMode) ? wornMode : theme.modes[0]);

	// The lens is a real radiogroup: arrows move the preview variant and the
	// focus, one tab stop (the active one), wrapping at the ends.
	function onLensKeydown(e: KeyboardEvent) {
		const delta =
			e.key === 'ArrowRight' || e.key === 'ArrowDown'
				? 1
				: e.key === 'ArrowLeft' || e.key === 'ArrowUp'
					? -1
					: 0;
		if (delta === 0 || theme.modes.length === 0) return;
		e.preventDefault();
		e.stopPropagation();
		const current = theme.modes.indexOf(variant);
		const next = (current + delta + theme.modes.length) % theme.modes.length;
		variant = theme.modes[next] as ThemeMode;
		(e.currentTarget as HTMLElement).parentElement
			?.querySelectorAll<HTMLElement>('[role="radio"]')
			[next]?.focus();
	}
</script>

<button
	type="button"
	aria-pressed={selected}
	aria-label="Theme {theme.name}"
	onclick={onSelect}
	class="flex w-full flex-col gap-2 rounded-lg border p-2.5 text-left transition-colors {selected
		? 'border-brand ring-1 ring-brand'
		: 'border-border hover:border-brand/50'}"
>
	<!-- TWO ROWS, always (QA 2026-12-03): the name owns the first line so a
	     long custom name never competes with the lens and the manage row;
	     the second line carries the preview lens and the page's actions,
	     wrapping the actions to their own line when a 3-up track (220px)
	     cannot hold both. Every inner control carries a 44px touch frame
	     without growing its painted box. -->
	<span data-slot="theme-card-header" class="flex w-full min-w-0 flex-col gap-1.5">
		<span data-slot="theme-card-name-row" class="flex w-full min-w-0 items-center gap-2">
			<span
				data-slot="theme-card-name"
				class="min-w-0 flex-1 truncate font-mono text-xs {selected
					? 'text-foreground'
					: 'text-muted-foreground'}"
			>
				{theme.name}
			</span>
			{#if selected}
				<Check class="size-3.5 shrink-0 text-brand" aria-hidden="true" />
			{/if}
		</span>
		<span
			data-slot="theme-card-controls"
			class="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
		>
			<!-- the variant lens: one mini segmented in the card's own header
			     row; single-mode themes render a plain indicator -->
			{#if theme.modes.length === 2}
				<span
					class="flex shrink-0 rounded-lg border border-border bg-muted p-0.5"
					role="radiogroup"
					aria-label="{theme.name} variant"
					tabindex="-1"
					onkeydown={onLensKeydown}
				>
					{#each theme.modes as m (m)}
						<span
							class="touch-target min-w-8 rounded-md px-1.5 py-1 text-center font-mono text-[10px] transition-colors {variant ===
							m
								? 'bg-card text-foreground ring-1 ring-border'
								: 'text-muted-foreground hover:text-foreground'}"
							role="radio"
							aria-checked={variant === m}
							tabindex={variant === m ? 0 : -1}
							onclick={(e) => {
								e.stopPropagation();
								variant = m as ThemeMode;
							}}
							onkeydown={(e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									e.stopPropagation();
									variant = m as ThemeMode;
								}
							}}
						>
							{m === 'dark' ? 'Dark' : 'Light'}
						</span>
					{/each}
				</span>
			{:else}
				<span class="font-mono text-[10px] text-muted-foreground/50">
					{variant === 'dark' ? 'dark only' : 'light only'}
				</span>
			{/if}
			<!-- The page's manage actions. Their own handlers stop the bubble,
			     so a rename/delete click never also selects the theme. -->
			<span
				data-slot="theme-card-actions"
				class="ml-auto flex min-w-0 flex-wrap items-center gap-3"
			>
				{@render actions?.()}
			</span>
		</span>
	</span>
	<span class="overflow-hidden rounded-lg border border-border">
		<ThemePane tokens={theme.preview[variant] ?? {}} />
	</span>
</button>
