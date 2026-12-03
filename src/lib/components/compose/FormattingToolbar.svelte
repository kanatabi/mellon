<script module lang="ts">
	export type ToolbarAction = 'bold' | 'italic' | 'heading' | 'list' | 'quote' | 'link' | 'image';
</script>

<script lang="ts">
	/**
	 * FormattingToolbar — the compose typing state's markdown templates
	 * (DESIGN-PORTAL §5.4/§6.6): 52px band, 44px buttons, templates only —
	 * no rich-text transforms, no fake keyboard. Presentational: the host
	 * (PostEditor) owns the editor, reads the selection and dispatches the
	 * template edit; the Image door opens the existing picker, the Link
	 * door opens the LinkSheet.
	 */
	import { Bold, Heading2, ImagePlus, Italic, Link as LinkIcon, List, Quote } from 'lucide-svelte';

	interface Props {
		onapply: (action: ToolbarAction) => void;
		/** Fires on the FIRST contact with the bar (touch/pointer/mouse down),
		 *  before the browser can move focus or collapse the editor selection.
		 *  The host freezes the selection here and applies from that snapshot. */
		oncapture?: () => void;
	}

	let { onapply, oncapture }: Props = $props();

	const buttons: Array<{ kind: ToolbarAction; label: string; icon: typeof Bold }> = [
		{ kind: 'bold', label: 'Bold', icon: Bold },
		{ kind: 'italic', label: 'Italic', icon: Italic },
		{ kind: 'heading', label: 'Heading 2', icon: Heading2 },
		{ kind: 'list', label: 'List', icon: List },
		{ kind: 'quote', label: 'Quote', icon: Quote },
		{ kind: 'link', label: 'Link', icon: LinkIcon },
		{ kind: 'image', label: 'Image', icon: ImagePlus }
	];
</script>

<!-- FULL-BLEED to the content box (same pattern as the diff footer):
     `-mx-4 sm:-mx-6` cancels the shell's horizontal padding exactly, so the
     row gains the 32/48px the column was missing without escaping the main's
     scroll clip. Seven 44px doors are 308px: at 390 the band is 364 wide
     (px-1.5 -> 352); at 360 it is 334 (322); at 350 and below the doors drop
     to 40px visible (320 -> 282 >= 280), with the 44px hit kept by
     touch-target. No inter-button minimum gap: justify-between owns the
     leftover (6px gutters keep the first/last doors ~19px from the screen). -->
<div
	class="-mx-4 flex h-[52px] items-center justify-between border-t border-border bg-card px-1.5 sm:-mx-6"
	role="group"
	aria-label="Markdown formatting"
	onpointerdown={() => oncapture?.()}
	ontouchstart={() => oncapture?.()}
>
	{#each buttons as b (b.kind)}
		<!-- mousedown is swallowed so the editor keeps focus: the template
		     lands at the live cursor without a focus round-trip -->
		<button
			type="button"
			aria-label={b.label}
			title={b.label}
			onmousedown={(e) => e.preventDefault()}
			onclick={() => onapply(b.kind)}
			class="touch-target grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none active:scale-[0.96] @max-[18.25rem]/editor:size-10"
		>
			<b.icon class="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
		</button>
	{/each}
</div>
