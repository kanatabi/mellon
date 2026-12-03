<script lang="ts">
	import { CircleHelp } from 'lucide-svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';

	interface Props {
		heading: string;
		/** Changed METADATA names (Title/Subtitle/Tags/Cover/Publish date/
		 *  Social preview) — the values live on the diff page; the dialog
		 *  answers "what did this touch?". */
		changed: string[];
		/** Whether the body changed — the confirm points at the diff page
		 *  for the exact lines instead of listing them. */
		bodyChanged?: boolean;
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
		bodyChanged = false,
		rev = null,
		confirmLabel,
		canDiff = true,
		onConfirm,
		onCheckDiff,
		onClose
	}: Props = $props();

	// The save-confirm gate (owner call 2026-11-21): every save/publish with
	// pending changes asks WHAT changed first — names only — and offers the
	// full diff page instead of a blind write. The body is a pointer to the
	// diff page, never a list of its lines. Same busy-aware dismissal as the
	// house Confirm: a half-run confirm must not be stray-keyed away.
	// Frame anatomy (07 Dialogs, the publish card): the quiet help tile +
	// 15px question, the consequence at 13px, verbs right-aligned — Cancel is
	// the card+border control, Check diff rides the same quiet surface, and
	// the save verb is the INK fill.
	let open = $state(true);
	let busy = $state(false);

	const rows = $derived([
		...changed.map((label) => ({ label })),
		...(bodyChanged ? [{ label: 'Body' }] : [])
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
	<AlertDialog.Content
		class="max-w-md gap-3 rounded-xl border border-border bg-card p-5 ring-0 sm:max-w-md"
	>
		<div class="flex items-center gap-2.5">
			<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-muted">
				<CircleHelp class="size-[15px] text-muted-foreground" aria-hidden="true" />
			</span>
			<AlertDialog.Title class="text-[15px] leading-5 font-semibold text-foreground">
				{heading}
			</AlertDialog.Title>
		</div>
		<!-- the changed list: ONE ATTRIBUTE PER LINE (owner feedback — the comma
		     string read as noise); Description goes sr-only (a <ul> may not
		     live inside the dialog's <p> description). -->
		<AlertDialog.Description class="sr-only">
			The attributes changed since the last save are listed below.
		</AlertDialog.Description>
		<div class="text-[13px] leading-[19px] text-muted-foreground">
			<p>{summary}</p>
			{#if count > 0}
				<ul class="mt-1.5 space-y-1">
					{#each rows as row (row.label)}
						<li class="font-mono text-foreground"><span class="text-brand">+</span> {row.label}</li>
					{/each}
				</ul>
			{/if}
		</div>
		<!-- UNIFORM BUTTON ROW (owner feedback): same height/padding/type across
		     all three — they differ only in fill (card+border / quiet surface /
		     ink). -->
		<div class="flex flex-wrap items-center justify-end gap-2">
			<AlertDialog.Cancel
				class="h-8 bg-card px-3.5 py-0 text-[13px] font-medium text-foreground"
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
					class="h-8 rounded-lg bg-card px-3.5 py-0 text-[13px] font-medium text-foreground hover:text-foreground"
					disabled={busy}
					onclick={() => {
						if (busy) return;
						busy = true;
						onCheckDiff();
					}}
				>
					Check diff
				</Button>
			{/if}
			<Button
				type="button"
				variant="primary"
				class="h-8 rounded-lg bg-foreground px-3.5 py-0 text-[13px] font-medium text-card hover:bg-foreground/90"
				disabled={busy}
				onclick={() => void confirm()}
			>
				{confirmLabel}
			</Button>
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
