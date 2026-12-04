<script lang="ts">
	import { TriangleAlert } from 'lucide-svelte';
	import { fade } from 'svelte/transition';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import { ApiError } from '#lib/api/client.ts';

	interface Props {
		/** Full question, e.g. `Delete "my title"?` — the caller owns the noun. */
		heading: string;
		/** The honest consequence, in plain words (owner call: warn loudly). */
		description: string;
		/** The string retyped to arm the button (post slug, photo id…). */
		confirmText: string;
		confirmLabel?: string;
		submitText?: string;
		/** Things that will break — listed, never blocking (warn-vs-block:
		 *  the choice stays the human's, with full information). */
		references?: { slug: string; title: string }[];
		/** Resolves once the deletion is done; errors may reject. */
		onConfirm: () => Promise<void>;
		onClose: () => void;
	}

	let {
		heading,
		description,
		confirmText,
		confirmLabel = 'confirm slug',
		submitText = 'Delete',
		references,
		onConfirm,
		onClose
	}: Props = $props();

	// SHADCN-PLAN 5.2: the hand-rolled overlay (manual Esc/backdrop wiring,
	// scale transition, manual aria) rewritten over ui/alert-dialog — the
	// block owns the modal semantics, focus scope, and dismissal (Esc and
	// backdrop both route through onOpenChange(false) → onClose; disabled
	// while busy — a half-run delete must not be abandoned by a stray key).
	// The mounts render the component ALREADY-OPEN ({#if confirmDelete}), so
	// open starts true. The TYPE-TO-CONFIRM stays ours: it IS the component's
	// point (GitHub's pattern, owner call 2026-11-08 — destructive actions
	// need more than a click). The destructive grammar holds (frame 07
	// Dialogs): the warning tile + 15px question up top, the retyped object
	// on the quiet surface, and the OUTLINED danger verb — card + danger
	// border + danger text — never the violet, never a danger fill.
	let open = $state(true);
	let typed = $state('');
	let busy = $state(false);
	let failed = $state('');
	const ready = $derived(typed === confirmText && !busy);

	async function submit() {
		if (!ready) return;
		busy = true;
		failed = '';
		try {
			await onConfirm();
			onClose();
		} catch (e) {
			failed = e instanceof ApiError ? e.message : 'could not delete';
			busy = false;
		}
	}
</script>

<AlertDialog.Root
	bind:open
	onOpenChange={(o) => {
		if (!o && !busy) onClose();
	}}
>
	<AlertDialog.Content
		class="max-w-md gap-3 rounded-xl border border-border bg-card p-5 ring-0 sm:max-w-md"
	>
		<form
			class="flex flex-col gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			<div class="flex items-center gap-2.5">
				<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-muted">
					<TriangleAlert class="size-[15px] text-danger" aria-hidden="true" />
				</span>
				<AlertDialog.Title class="text-[15px] leading-5 font-semibold text-foreground">
					{heading}
				</AlertDialog.Title>
			</div>
			<AlertDialog.Description class="text-[13px] leading-[19px] text-muted-foreground">
				{description}
			</AlertDialog.Description>
			{#if references?.length}
				<div>
					<p class="mb-1.5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
						used in · {references.length}
					</p>
					<ul
						class="max-h-36 overflow-y-auto rounded-md border border-border bg-muted/30 px-2.5 py-1.5"
					>
						{#each references as ref (ref.slug)}
							<li class="truncate py-0.5 text-[13px]">
								<span class="text-foreground">{ref.title}</span>
								<span class="ml-1.5 font-mono text-[10px] text-muted-foreground">{ref.slug}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<!-- The object being deleted, on the quiet surface (frame 07's
			     object row): the exact string the arm expects, selectable. -->
			<p class="rounded-md bg-muted px-2.5 py-2 font-mono text-[13px] text-foreground select-all">
				{confirmText}
			</p>
			<label class="flex flex-col gap-1.5">
				<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
					{confirmLabel}
				</span>
				<input
					type="text"
					class="rounded-md border border-border bg-transparent px-2.5 py-2 font-mono text-[13px] outline-none focus-visible:border-danger"
					autocomplete="off"
					spellcheck="false"
					placeholder={confirmText}
					bind:value={typed}
					disabled={busy}
				/>
			</label>
			{#if failed}
				<p
					class="text-xs leading-relaxed text-danger"
					role="alert"
					transition:fade={{ duration: 120 }}
				>
					{failed}
				</p>
			{/if}
			<div class="flex items-center justify-end gap-2">
				<AlertDialog.Cancel
					class="h-8 bg-card px-3.5 py-0 text-[13px] font-medium text-foreground"
					onclick={(e) => {
						if (busy) e.preventDefault();
					}}
				>
					Cancel
				</AlertDialog.Cancel>
				<Button
					type="submit"
					variant="danger"
					class="h-8 rounded-lg border-danger bg-card px-3.5 py-0 text-[13px] font-medium"
					disabled={!ready}
				>
					{busy ? 'Deleting…' : submitText}
				</Button>
			</div>
		</form>
	</AlertDialog.Content>
</AlertDialog.Root>
