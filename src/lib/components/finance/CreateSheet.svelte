<script lang="ts">
	import { BookOpen, ChevronRight, Receipt } from 'lucide-svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';

	/**
	 * The FAB's sheet: create one thing, or jump to the ledger. Settings stays
	 * absent on purpose — this sheet is for new records, not configuration.
	 */
	interface Props {
		open?: boolean; // $bindable
		workspace: string;
		onExpense: () => void;
		onLedger: () => void;
		onClose?: () => void;
		canExpense?: boolean;
	}

	let {
		open = $bindable(false),
		workspace,
		onExpense,
		onLedger,
		onClose,
		canExpense = true
	}: Props = $props();

	function run(action: () => void) {
		open = false;
		action();
	}
</script>

<Sheet.Root bind:open onOpenChange={(next) => !next && onClose?.()}>
	<Sheet.Content
		side="bottom"
		class="max-h-[80dvh] gap-0 border-border bg-card pb-[calc(1rem+env(safe-area-inset-bottom))]"
	>
		<Sheet.Header class="px-5 pt-3 pb-2">
			<Sheet.Title class="font-sans text-lg font-semibold tracking-tight">Create</Sheet.Title>
			<Sheet.Description class="font-sans text-xs leading-relaxed text-muted-foreground">
				Add a record to <span class="font-medium text-foreground">{workspace}</span>.
			</Sheet.Description>
		</Sheet.Header>

		<div class="flex flex-col gap-2 px-3 pb-3">
			{#if canExpense}
				<button
					type="button"
					data-create-tile="expense"
					class="flex animate-in items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-3 text-left duration-200 fade-in-0 fill-mode-both slide-in-from-bottom-2 hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:animate-none"
					style="animation-delay: 0ms"
					onclick={() => run(onExpense)}
				>
					<span
						class="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"
						aria-hidden="true"
					>
						<Receipt size={19} strokeWidth={1.75} />
					</span>
					<span class="flex min-w-0 flex-col">
						<span class="text-sm font-medium">Add expense</span>
						<span class="text-[11px] text-muted-foreground"
							>Record a basket against a plan and period.</span
						>
					</span>
					<ChevronRight
						size={16}
						class="ml-auto shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>
				</button>
			{/if}

			<button
				type="button"
				data-create-tile="ledger"
				class="flex animate-in items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left duration-200 fade-in-0 fill-mode-both slide-in-from-bottom-1 hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none motion-reduce:animate-none"
				style="animation-delay: 60ms"
				onclick={() => run(onLedger)}
			>
				<span
					class="grid size-8 shrink-0 place-items-center rounded-full bg-accent"
					aria-hidden="true"
				>
					<BookOpen size={15} strokeWidth={1.75} />
				</span>
				<span class="flex min-w-0 flex-col">
					<span class="text-sm">Accounts &amp; ledger</span>
					<span class="text-[11px] text-muted-foreground">Balances, entries and transfers.</span>
				</span>
				<ChevronRight size={15} class="ml-auto shrink-0 text-muted-foreground" aria-hidden="true" />
			</button>
		</div>
	</Sheet.Content>
</Sheet.Root>
