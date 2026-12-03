<script lang="ts">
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
		class="max-w-md gap-0 rounded-xl border border-border bg-card p-0 ring-0 sm:max-w-md"
	>
		<div class="flex items-start justify-between gap-3 px-5 pt-5">
			<AlertDialog.Title class="text-xl leading-7 font-semibold tracking-tight text-foreground">
				{heading}
			</AlertDialog.Title>
		</div>
		<!-- the changed list: ONE ATTRIBUTE PER LINE (owner feedback — the comma
		     string read as noise); Description goes sr-only (a <ul> may not
		     live inside the dialog's <p> description). -->
		<AlertDialog.Description class="sr-only">
			The attributes changed since the last save are listed below.
		</AlertDialog.Description>
		<div class="px-5 pt-2 text-[13px] leading-[19px] text-muted-foreground">
			<p>{summary}</p>
		</div>
		{#if count > 0}
			<ul
				class="mx-5 mt-4 divide-y divide-border rounded-lg border border-border bg-card"
				aria-label="Changed fields"
			>
				{#each rows as row (row.label)}
					<li class="flex h-11 items-center justify-between gap-3 px-3">
						<span class="text-[13px] text-foreground">{row.label}</span>
						<span
							class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-muted-foreground uppercase"
						>
							Changed
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="flex flex-col gap-2 px-5 pt-4 pb-5">
			{#if canDiff}
				<Button
					type="button"
					variant="quiet"
					class="h-10 w-full justify-center rounded-lg border border-border bg-card px-3.5 text-[13px] font-medium text-foreground hover:text-foreground"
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
			<div class="grid grid-cols-2 gap-2">
				<AlertDialog.Cancel
					class="h-8 bg-card px-3.5 py-0 text-[13px] font-medium text-foreground"
					onclick={(e) => {
						if (busy) e.preventDefault();
					}}
				>
					Cancel
				</AlertDialog.Cancel>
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
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
