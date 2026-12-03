<script lang="ts">
	import { CircleHelp, TriangleAlert } from 'lucide-svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';

	interface Props {
		/** The question, full — the caller owns the nouns. */
		heading: string;
		/** The honest consequence, in plain words. */
		description?: string;
		/** The verb on the arming control. */
		confirmLabel?: string;
		cancelLabel?: string;
		/** Destructive arms the outlined danger verb; default is the ink verb. */
		destructive?: boolean;
		/** Resolves once the choice is Confirm. */
		onConfirm: () => void;
		onClose: () => void;
	}

	let {
		heading,
		description,
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		destructive = true,
		onConfirm,
		onClose
	}: Props = $props();

	// The house confirm — the NATIVE confirm()'s replacement (D15). The OS
	// dialog cannot be themed (browsers render it, custom copy ignored) — the
	// same class of leak as the native <select> ban: every surface here is
	// themed, the popup included. Mounts already-open (callers conditional-
	// render, the DeleteDialog's pattern); the block owns focus scope +
	// dismissal, busy-aware: a half-run confirm must not be dismissed by a
	// stray key. Frame anatomy (07 Dialogs): the 28px icon tile beside the
	// 15px question, the consequence at 13px, verbs right-aligned at 8px gap —
	// the destructive verb is the OUTLINED danger (card + danger border +
	// danger text), the primary verb is the INK fill, never the violet wash.
	let open = $state(true);
	let busy = $state(false);

	async function confirm() {
		if (busy) return;
		busy = true;
		try {
			onConfirm();
		} finally {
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
		<div class="flex items-center gap-2.5">
			<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-muted">
				{#if destructive}
					<TriangleAlert class="size-[15px] text-danger" aria-hidden="true" />
				{:else}
					<CircleHelp class="size-[15px] text-muted-foreground" aria-hidden="true" />
				{/if}
			</span>
			<AlertDialog.Title class="text-[15px] leading-5 font-semibold text-foreground">
				{heading}
			</AlertDialog.Title>
		</div>
		{#if description}
			<AlertDialog.Description class="text-[13px] leading-[19px] text-muted-foreground">
				{description}
			</AlertDialog.Description>
		{/if}
		<div class="flex items-center justify-end gap-2">
			<AlertDialog.Cancel
				class="h-8 bg-card px-3.5 py-0 text-[13px] font-medium text-foreground"
				onclick={(e) => {
					if (busy) e.preventDefault();
				}}
			>
				{cancelLabel}
			</AlertDialog.Cancel>
			{#if destructive}
				<Button
					type="button"
					variant="danger"
					class="h-8 rounded-lg border-danger bg-card px-3.5 py-0 text-[13px] font-medium"
					disabled={busy}
					onclick={() => void confirm()}
				>
					{confirmLabel}
				</Button>
			{:else}
				<Button
					type="button"
					variant="primary"
					class="h-8 rounded-lg bg-foreground px-3.5 py-0 text-[13px] font-medium text-card hover:bg-foreground/90"
					disabled={busy}
					onclick={() => void confirm()}
				>
					{confirmLabel}
				</Button>
			{/if}
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
