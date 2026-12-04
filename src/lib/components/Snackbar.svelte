<script lang="ts">
	import { CircleAlert, CircleCheck, TriangleAlert, X } from 'lucide-svelte';
	import { fly } from 'svelte/transition';
	import { dismissFlash, flashState } from '#lib/flash.svelte.ts';

	/**
	 * THE SNACKBAR v3 (the fidelity round, frame 01 Snackbars): the flash
	 * round's anatomy rebuilt to the frame — a 360px card floating 40px off
	 * the corner, a 26px icon TILE that carries the kind (the success tile
	 * on the quiet brand surface, the others on the muted surface), the
	 * 11px bold title, the 10px description lines, the accent-colored in-card
	 * action, and the small dismiss. The danger kind is sticky (an error must
	 * not dissolve while unread); the actionable kinds carry their action.
	 * ONE instance, mounted in the app layout.
	 */
	const f = $derived(flashState.current);
</script>

{#if f}
	<div
		class="fixed right-10 bottom-10 z-50 w-[360px] max-w-[calc(100vw-2rem)]"
		transition:fly={{ x: 24, duration: 200 }}
	>
		<div
			role={f.kind === 'danger' ? 'alert' : 'status'}
			class="flex items-start gap-2.5 rounded-lg border border-border bg-card p-3 shadow-[0_12px_32px_rgba(23,21,33,0.15)]"
		>
			<!-- The kind's tile: ok on the quiet brand surface with the positive
			     mark; warn/danger on the muted surface with their marks. -->
			<div
				class="grid size-6.5 shrink-0 place-items-center rounded-md {f.kind === 'ok'
					? 'bg-accent-subtle'
					: 'bg-muted'}"
			>
				{#if f.kind === 'danger'}
					<TriangleAlert class="size-[13px] text-danger" aria-hidden="true" />
				{:else if f.kind === 'warn'}
					<CircleAlert class="size-[13px] text-accent-amber" aria-hidden="true" />
				{:else}
					<CircleCheck class="size-[13px] text-diff-add" aria-hidden="true" />
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<p class="text-[11px] leading-4 font-semibold text-foreground">{f.title}</p>
				{#if f.description}
					<p class="mt-0.5 text-[10px] leading-[15px] break-words text-muted-foreground">
						{f.description}
					</p>
				{/if}
				{#if f.action}
					<button
						type="button"
						class="mt-1 text-[10px] leading-4 font-medium text-brand underline-offset-2 transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
						onclick={() => {
							// Take the door from the module BEFORE dismissing: the
							// derived card state re-evaluates the moment the flash
							// retires, and the template's `f` would read null.
							const action = flashState.current?.action;
							dismissFlash();
							action?.run();
						}}
					>
						{f.action.label}
					</button>
				{/if}
			</div>
			<button
				type="button"
				onclick={dismissFlash}
				aria-label="Dismiss notification"
				class="rounded-full p-1 text-muted-foreground/60 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			>
				<X class="size-3" aria-hidden="true" />
			</button>
		</div>
	</div>
{/if}
