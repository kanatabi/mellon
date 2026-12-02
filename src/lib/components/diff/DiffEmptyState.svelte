<script lang="ts">
	import { ArrowLeft, FileDiff } from 'lucide-svelte';

	/**
	 * DiffEmptyState — the no-buffer state (the Diff · empty frame): the
	 * editor is clean, there is nothing to review, and the honest door is
	 * BACK — a link, not a scripted detour. The copy is the frozen empty
	 * vocabulary (DESIGN-PORTAL §7: Nothing pending / The editor is clean.
	 * No changes to review. / Back to editor); the icon chip is the
	 * accent/subtle wash over the file-diff glyph — the one quiet brand
	 * moment the empty screen gets.
	 *
	 * The page centers it inside the content area; this card is the state
	 * itself, sized by its content.
	 */
	interface Props {
		/** Where "Back to editor" goes — the post's editor route. */
		href: string;
	}

	let { href }: Props = $props();
</script>

<div
	class="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-6"
>
	<span
		class="flex size-12 items-center justify-center rounded-xl bg-accent-subtle"
		aria-hidden="true"
	>
		<FileDiff class="size-5 text-brand" />
	</span>
	<div class="flex flex-col items-center gap-1.5">
		<h2 class="font-brand text-xl font-semibold text-foreground">Nothing pending</h2>
		<p class="max-w-[260px] text-center text-[11px] leading-[17px] text-muted-foreground">
			The editor is clean. No changes to review.
		</p>
	</div>
	<a
		{href}
		class="flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		<ArrowLeft class="size-3.5" aria-hidden="true" />
		Back to editor
	</a>
</div>
