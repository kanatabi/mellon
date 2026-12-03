<script lang="ts">
	/**
	 * LinkSheet — the compose link door (DESIGN-PORTAL §5.4): a small bottom
	 * sheet with Link text + URL that inserts `[text](url)`. The OS owns the
	 * keyboard; the sheet rides ABOVE it — the visualViewport inset lifts
	 * the content and caps its height, so no field or button ever sits under
	 * the keys. Focus lands on the URL (the text arrives prefilled with the
	 * editor's selection, the one thing the user did not just type).
	 */
	import { tick } from 'svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { trackKeyboardInset } from '#lib/compose/keyboard-inset.ts';

	interface Props {
		/** Sheet visibility — the host owns the trigger (the toolbar). */
		open?: boolean;
		/** Prefill for the link text: the selection the button found. */
		prefill?: string;
		oninsert: (text: string, url: string) => void;
	}

	let { open = $bindable(false), prefill = '', oninsert }: Props = $props();

	let text = $state('');
	let url = $state('');
	let urlEl: HTMLInputElement | undefined = $state();
	let inset = $state(0);
	const trimmed = $derived(url.trim());

	// Seed the fields on open (a reopen after cancel reseeds from whatever
	// the editor had selected), then hand the keyboard to the URL field.
	$effect(() => {
		if (!open) return;
		text = prefill;
		url = '';
		void tick().then(() => urlEl?.focus());
	});

	// The keyboard rider: while open, track the OS inset and lift the sheet
	// clear of the keys (visualViewport shrinks; the layout viewport — where
	// the fixed sheet sits — does not).
	$effect(() => {
		if (!open) return;
		inset = 0;
		return trackKeyboardInset((px) => (inset = px));
	});
	// The content is PORTALED, and bits-ui owns its style attribute, so the
	// lift finds the sheet by its slot marker and rides CSS properties —
	// never the attribute, never ref plumbing.
	$effect(() => {
		if (!open) return;
		void inset;
		const el = document.querySelector<HTMLElement>('[data-link-sheet]');
		if (!el) return;
		if (inset > 0) {
			el.style.bottom = `${inset}px`;
			el.style.maxHeight = `calc(100vh - ${inset}px)`;
		} else {
			el.style.bottom = '';
			el.style.maxHeight = '';
		}
	});

	function insert() {
		if (!trimmed) return;
		open = false;
		oninsert(text.trim() || prefill.trim(), trimmed);
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		showGrabber={false}
		overlayVariant="scrim"
		data-link-sheet
		class="gap-4 rounded-t-2xl border-t border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
	>
		<Sheet.Header class="p-0">
			<Sheet.Title class="text-xl leading-snug font-semibold tracking-tight"
				>Insert link</Sheet.Title
			>
		</Sheet.Header>
		<div class="flex flex-col gap-3">
			<label class="flex flex-col gap-1.5">
				<span
					class="font-mono text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
					>Link text</span
				>
				<input
					bind:value={text}
					type="text"
					class="h-11 rounded-lg border border-border bg-muted/40 px-3 text-sm outline-none focus-visible:border-brand"
				/>
			</label>
			<label class="flex flex-col gap-1.5">
				<span
					class="font-mono text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
					>URL</span
				>
				<input
					bind:this={urlEl}
					bind:value={url}
					type="url"
					placeholder="https://…"
					class="h-11 rounded-lg border border-border bg-muted/40 px-3 font-mono text-sm outline-none focus-visible:border-brand"
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							insert();
						}
					}}
				/>
			</label>
			<p class="font-mono text-[10px] text-muted-foreground/70">
				Inserts [{text.trim() || prefill.trim() || 'text'}]({trimmed || 'url'}) at the cursor.
			</p>
		</div>
		<Sheet.Footer class="gap-2 p-0">
			<button
				type="button"
				disabled={!trimmed}
				onclick={insert}
				class="touch-target h-11 w-full rounded-lg bg-brand px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
			>
				Insert
			</button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
