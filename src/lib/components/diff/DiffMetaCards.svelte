<script lang="ts">
	import type { DiffMetaRow } from '#lib/diff-rows.ts';

	/**
	 * DiffMetaCards — the metadata state's mobile body (the Diff · metadata
	 * frame): tables stack into cards on the phone (DESIGN-PORTAL §5.5),
	 * one card per field — the mono label and its status chip on the head,
	 * then the SAVED value block (the del tint) over the PENDING one (the
	 * add tint), each naming its own side. The desktop keeps the per-key
	 * table (DiffTable); this is the stacked dialect of the same
	 * DiffMetaRow grain.
	 *
	 * The tints belong to the CHANGE, not to the sides: an unchanged field
	 * carries no del/add fill and no red/green ink — the card dims, the
	 * same quiet the desktop table gives its same rows (opacity-60), so a
	 * reader never mistakes a resting value for an edit (the page shows
	 * unchanged fields whenever Hide unchanged is off).
	 *
	 * Values render verbatim — relay honesty: the thumbnail key carries a
	 * URL and the card draws it as the cover it IS; the text stays the
	 * stored value, never a prettified basename.
	 */
	interface Props {
		rows: DiffMetaRow[];
	}

	let { rows }: Props = $props();

	const chip: Record<DiffMetaRow['status'], string> = {
		changed: 'bg-accent-amber/15 text-accent-amber',
		unchanged: 'bg-muted text-muted-foreground'
	};
</script>

<div class="flex flex-col gap-2">
	{#each rows as row (row.key)}
		{@const changed = row.status === 'changed'}
		<article
			class="flex flex-col gap-1 rounded-lg border border-border bg-card p-2 {changed
				? ''
				: 'opacity-60'}"
		>
			<header class="flex min-h-4 items-center justify-between gap-2">
				<h3 class="font-mono text-[10px] font-semibold text-foreground">{row.label}</h3>
				<span class="rounded px-1.5 py-0.5 text-[9px] font-medium {chip[row.status]}">
					{row.status}
				</span>
			</header>
			<div class="flex flex-col gap-0.5 rounded-md p-1.5 {changed ? 'bg-diff-del/15' : ''}">
				<span class="font-mono text-[8px] tracking-wide text-foreground">saved (head)</span>
				{#if row.thumb && row.from}
					<img
						src={row.from}
						alt="saved cover"
						class="h-4 w-7 shrink-0 rounded-[3px] border border-border object-cover"
					/>
				{/if}
				<p
					class="font-mono text-[11px] leading-[14px] break-words {changed
						? 'text-diff-del'
						: 'text-muted-foreground'}"
				>
					{row.from || '—'}
				</p>
			</div>
			<div class="flex flex-col gap-0.5 rounded-md p-1.5 {changed ? 'bg-diff-add/15' : ''}">
				<span class="font-mono text-[8px] tracking-wide text-foreground">pending</span>
				{#if row.thumb && row.to}
					<img
						src={row.to}
						alt="pending cover"
						class="h-4 w-7 shrink-0 rounded-[3px] border border-border object-cover"
					/>
				{/if}
				<p
					class="font-mono text-[11px] leading-[14px] break-words {changed
						? 'text-diff-add'
						: 'text-muted-foreground'}"
				>
					{row.to || '—'}
				</p>
			</div>
		</article>
	{/each}
</div>
