<script lang="ts">
	import { RotateCcw, TriangleAlert } from 'lucide-svelte';

	/**
	 * DiffConflictBanner — the rev-mismatch state (the Diff · conflict
	 * frame): the buffer forked from a rev that is no longer head, so a
	 * plain save would CAS-fail. The amber frame (the shipped warning hue
	 * — attention is a design token the CSS does not expose) carries the
	 * icon and the border only; TITLE and BODY stay ink, the contrast-safe
	 * posture for reading text (DESIGN-PORTAL §3.1's amber debt note).
	 *
	 * The copy names both revs and says what saving does — the same honesty
	 * as the shipped notice, restructured per the frame: a titled banner,
	 * not a run-on alert line. `onreload` is the "Reload head" door — the
	 * page owns what reloading means (it re-fetches the server's head).
	 */
	interface Props {
		baseRev: number;
		headRev: number;
		onreload: () => void;
	}

	let { baseRev, headRev, onreload }: Props = $props();
</script>

<div
	role="alert"
	class="flex flex-col gap-2 rounded-lg border border-accent-amber bg-accent-amber/10 px-3 py-2"
>
	<div class="flex items-center justify-between gap-2">
		<span class="flex min-w-0 items-center gap-1.5">
			<TriangleAlert class="size-[13px] shrink-0 text-accent-amber" aria-hidden="true" />
			<span class="text-[11px] font-semibold text-foreground">Saved elsewhere</span>
		</span>
		<button
			type="button"
			onclick={onreload}
			class="touch-target flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10px] font-medium text-brand transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			<RotateCcw class="size-[11px]" aria-hidden="true" />
			Reload head
		</button>
	</div>
	<p class="text-[11px] leading-4 text-foreground">
		This post was saved elsewhere since your edits. Your rev {baseRev} → head rev {headRev}. Saving
		overwrites head with your buffer.
	</p>
</div>
