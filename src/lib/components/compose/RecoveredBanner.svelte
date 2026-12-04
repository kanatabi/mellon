<script lang="ts">
	/**
	 * RecoveredBanner — the autosave recovery state (the compose round,
	 * DESIGN-PORTAL §5.4/§7). Owner QA 2026-12-03: ONE row — the message and
	 * Review/Restore/Discard share the line (the old stacked banner read as
	 * two rows of chrome on the phone). The three verbs share the frame's
	 * primary height (40px, `h-10`) — Review is no longer a shorter secondary
	 * box (the owner read the 36-vs-40 pair as a bug, not a hierarchy);
	 * Discard stays quiet (no fill, no border) but height-matched. Every
	 * action's HIT frame is 44px (48dp on coarse pointers) via the invisible
	 * `touch-target` overlay, so the painted surface stays small while the
	 * finger target does not. Copy is the spec's: "Recovered unsaved changes
	 * from 14:02." with the stale clause kept when head moved on.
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
	class="flex w-full flex-row items-center gap-2 rounded-lg border border-brand/40 bg-accent-subtle p-2.5 text-sm"
	role="status"
>
	<p class="flex min-w-0 grow items-center gap-2 text-[11px] leading-4 text-foreground">
		<History class="hidden size-3.5 shrink-0 text-brand sm:block" aria-hidden="true" />
		<span class="min-w-0">
			Recovered unsaved changes from <span class="font-mono">{stamp}</span>.{stale
				? ' The post was saved elsewhere since.'
				: ''}
		</span>
	</p>
	<div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
		<button
			type="button"
			onclick={onreview}
			class="touch-target flex h-10 shrink-0 items-center rounded-lg border border-border bg-card px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none sm:px-3"
		>
			Review
		</button>
		<button
			type="button"
			onclick={onrestore}
			class="touch-target flex h-10 shrink-0 items-center rounded-lg bg-brand px-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none sm:px-3"
		>
			Restore
		</button>
		<button
			type="button"
			onclick={ondiscard}
			class="touch-target flex h-10 shrink-0 items-center rounded-lg px-1.5 text-xs text-muted-foreground transition-colors hover:text-danger focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none sm:px-2"
		>
			Discard
		</button>
	</div>
</div>
