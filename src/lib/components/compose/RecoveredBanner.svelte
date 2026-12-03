<script lang="ts">
	/**
	 * RecoveredBanner — the autosave recovery state (the compose round,
	 * DESIGN-PORTAL §5.4/§7): a 84px accent-tinted banner — 10px padding,
	 * one 16px message line, an 8px gap, a 40px action row (the Restore's
	 * visible box; Review reads 36 inside it). Every action's HIT frame is
	 * 44px (48dp on coarse pointers) via the invisible `touch-target`
	 * overlay, so the painted surface stays small while the finger target
	 * does not. Copy is the spec's: "Recovered unsaved changes from 14:02."
	 * with the stale clause kept when head moved on.
	 */
	import { History } from 'lucide-svelte';
	import { fade } from 'svelte/transition';

	interface Props {
		/** The buffer's stamp, already formatted by the host. */
		stamp: string;
		/** True when the post was saved elsewhere after the buffer forked. */
		stale?: boolean;
		onreview: () => void;
		onrestore: () => void;
		ondiscard: () => void;
	}

	let { stamp, stale = false, onreview, onrestore, ondiscard }: Props = $props();
</script>

<div
	transition:fade={{ duration: 150 }}
	class="flex w-full flex-col gap-2 rounded-lg border border-brand/40 bg-accent-subtle p-2.5 text-sm"
	role="status"
>
	<p class="flex min-w-0 items-center gap-2 text-[11px] leading-4 text-foreground">
		<History class="size-3.5 shrink-0 text-brand" aria-hidden="true" />
		<span class="min-w-0 grow-1">
			Recovered unsaved changes from <span class="font-mono">{stamp}</span>.{stale
				? ' The post was saved elsewhere since.'
				: ''}
		</span>
	</p>
	<div class="flex items-center justify-end gap-2">
		<button
			type="button"
			onclick={onreview}
			class="touch-target flex h-9 items-center rounded-lg border border-border bg-card px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none"
		>
			Review
		</button>
		<button
			type="button"
			onclick={onrestore}
			class="touch-target flex h-10 items-center rounded-lg bg-brand px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none"
		>
			Restore
		</button>
		<button
			type="button"
			onclick={ondiscard}
			class="touch-target flex h-9 items-center rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:text-danger focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none"
		>
			Discard
		</button>
	</div>
</div>
