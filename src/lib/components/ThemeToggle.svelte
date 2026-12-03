<script lang="ts">
	import { Moon, Sun } from 'lucide-svelte';
	import { cn } from '#lib/utils.js';
	import type { ThemeMode } from '#lib/theme.ts';

	/**
	 * ONE mode switch behind every door (DESIGN-PORTAL §5.3/§6.1). The icon
	 * form is the desktop chrome control; the pill is the phone auth frame's
	 * labelled switch. Both announce the mode they switch TO, so the visible
	 * label and the accessible name never disagree.
	 */
	interface Props {
		mode: ThemeMode;
		onToggle: () => void;
		variant?: 'icon' | 'pill';
		class?: string;
	}

	let { mode, onToggle, variant = 'icon', class: className }: Props = $props();

	const next = $derived<ThemeMode>(mode === 'dark' ? 'light' : 'dark');
	const label = $derived(`Switch to ${next} mode`);
</script>

{#if variant === 'pill'}
	<button
		type="button"
		class={cn(
			'touch-target flex h-10 items-center gap-2 rounded-lg border border-border bg-accent px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
			className
		)}
		aria-label={label}
		onclick={onToggle}
	>
		{#if next === 'dark'}
			<Moon class="size-4 text-muted-foreground" aria-hidden="true" />
		{:else}
			<Sun class="size-4 text-muted-foreground" aria-hidden="true" />
		{/if}
		<span class="capitalize">{next}</span>
	</button>
{:else}
	<button
		type="button"
		class={cn(
			'flex size-7 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none',
			className
		)}
		aria-label={label}
		onclick={onToggle}
	>
		{#if mode === 'dark'}
			<Moon class="size-3.5" aria-hidden="true" />
		{:else}
			<Sun class="size-3.5" aria-hidden="true" />
		{/if}
	</button>
{/if}
