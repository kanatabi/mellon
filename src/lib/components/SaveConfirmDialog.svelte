<script lang="ts">
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import { ArrowLeftRight } from 'lucide-svelte';

	interface Props {
		heading: string;
		/** Changed METADATA names (Title/Subtitle/Tags/Cover/Publish date/
		 *  Social preview) — the values live on the diff page; the dialog
		 *  answers "what did this touch?". */
		changed: string[];
		/** Whether the body changed — the confirm points at the diff page
		 *  for the exact lines instead of listing them. */
		bodyChanged: boolean;
		/** The head revision the names are relative to; null in create mode. */
		rev?: number | null;
		/** The verb on the arming control ('Save draft' | 'Save Post' | 'Publish'). */
		confirmLabel: string;
		/** False in create mode: nothing is saved yet, so there is nothing to diff against. */
		canDiff?: boolean;
		onConfirm: () => void;
		onCheckDiff: () => void;
		onClose: () => void;
	}

	let {
		heading,
		changed,
		bodyChanged,
		rev = null,
		confirmLabel,
		canDiff = true,
		onConfirm,
		onCheckDiff,
		onClose
	}: Props = $props();

	// The save-confirm gate (owner call 2026-11-21): every save/publish with
	// pending changes asks WHAT changed first — the changed metadata by
	// name, the body as a pointer to the diff page (its lines are the diff
	// page's truth, never a dialog list). Same busy-aware dismissal as the
	// house Confirm: a half-run confirm must not be stray-keyed away.
	let open = $state(true);
	let busy = $state(false);

	const rows = $derived([
		...changed.map((label) => ({ label, changed: true })),
		...(bodyChanged ? [{ label: 'Body', changed: true }] : [])
	]);
	const count = $derived(rows.length);
	const verb = $derived(confirmLabel === 'Publish' ? 'publish' : 'save');
	// One string, one text node — the app compiles with preserved
	// whitespace, so a multi-line template would render literal tabs into
	// the sentence.
	const summary = $derived(
		count === 0
			? 'no changes detected'
			: `${count} ${count === 1 ? 'field' : 'fields'} changed${rev !== null ? ` since rev ${rev}` : ''}. ${
					canDiff
						? `Check the diff for the exact lines, or ${verb} now.`
						: 'Nothing is saved yet — there is no head to diff against.'
				}`
	);

	function confirm() {
		if (busy) return;
		busy = true;
		onConfirm();
	}
</script>

<AlertDialog.Root
	bind:open
	onOpenChange={(o) => {
		if (!o && !busy) onClose();
	}}
>
	<AlertDialog.Content class="max-w-md rounded-lg border-0 bg-card p-5 shadow-2xl sm:max-w-md">
		<AlertDialog.Title class="text-xl leading-snug font-semibold tracking-tight">
			{heading}
		</AlertDialog.Title>
		<AlertDialog.Description class="sr-only">
			The attributes changed since the last save are listed below.
		</AlertDialog.Description>
		<div class="mt-3 text-sm leading-relaxed text-muted-foreground">
			<p>{summary}</p>
			{#if count > 0}
				<ul class="mt-2 divide-y divide-border rounded-lg border border-border">
					{#each rows as row (row.label)}
						<li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
							<span class="text-foreground">{row.label}</span>
							<span
								class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase"
							>
								changed
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		<!-- UNIFORM BUTTON ROW (owner feedback): same height/padding/type across
		     all three — they differ only in fill (outlined / quiet-surface /
		     violet). -->
		<div class="mt-5 flex flex-wrap items-center justify-end gap-2">
			<AlertDialog.Cancel
				class="h-auto rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
				onclick={(e) => {
					if (busy) e.preventDefault();
				}}
			>
				Cancel
			</AlertDialog.Cancel>
			{#if canDiff}
				<Button
					type="button"
					variant="quiet"
					class="h-auto rounded-lg px-4 py-2 font-sans text-sm"
					disabled={busy}
					onclick={() => {
						if (busy) return;
						busy = true;
						onCheckDiff();
					}}
				>
					<ArrowLeftRight class="size-3.5" aria-hidden="true" />
					Check diff
				</Button>
			{/if}
			<Button type="button" variant="primary" disabled={busy} onclick={() => void confirm()}>
				{confirmLabel}
			</Button>
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
