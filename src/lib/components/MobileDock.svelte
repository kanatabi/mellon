<script lang="ts">
	import { Ellipsis, FileText, House, ListTodo, Plus, Wallet } from 'lucide-svelte';
	import { page } from '$app/state';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { useDockFab } from '#lib/dock-fab.svelte.ts';
	import { activeMobileDockSlot, type MobileDockSlot } from '#lib/mobile-dock.ts';

	interface Props {
		/** The shell needs the More button to return focus when the sheet is
		 *  dismissed by the user (X / Escape / backdrop). */
		moreRef?: HTMLButtonElement | null;
		/** The doors this principal can open, in fixed dock order. The shell
		 *  derives them from the destination table; a scoped-out door never
		 *  renders, so it can never redirect or 403. */
		slots: MobileDockSlot[];
	}

	let { moreRef = $bindable(null), slots }: Props = $props();

	const sidebar = Sidebar.useSidebar();
	const dockFab = useDockFab();
	const active = $derived(activeMobileDockSlot(page.url.pathname));
	const fab = $derived(dockFab.current);

	// Dock E (DESIGN-PORTAL §5.1): up to five doors, fixed order. More is the
	// only slot that is not a destination: it opens the More bottom sheet.
	const allItems: Array<{ id: MobileDockSlot; label: string; icon: typeof House; href?: string }> =
		[
			{ id: 'home', label: 'Home', icon: House, href: '/' },
			{ id: 'posts', label: 'Posts', icon: FileText, href: '/posts' },
			{ id: 'finance', label: 'Finance', icon: Wallet, href: '/finance' },
			{ id: 'tasks', label: 'Tasks', icon: ListTodo, href: '/tasks' },
			{ id: 'more', label: 'More', icon: Ellipsis }
		];
	const items = $derived(allItems.filter((item) => slots.includes(item.id)));

	const slotClass =
		'flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[10px] transition-colors duration-200 ease-out motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none';
</script>

<!-- One floating layer (DESIGN-PORTAL §3.5): the dock and its context FAB.
     The outer frame is pointer-transparent so the transparent gutter never
     steals taps from the page; only the dock and FAB are hit targets. The
     FAB is a sibling of the nav, not a child: navigation semantics stay the
     dock's alone. -->
<div
	data-dock-frame
	class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden"
>
	<div class="pointer-events-auto flex items-end gap-3">
		<nav
			aria-label="Mobile navigation"
			data-dock
			class="flex h-14 items-center rounded-2xl border border-border bg-card p-1.5 shadow-lg"
		>
			{#each items as item (item.id)}
				{#if item.href}
					<a
						href={item.href}
						data-dock-slot={item.id}
						aria-current={active === item.id ? 'page' : undefined}
						class="{slotClass} touch-target {active === item.id
							? 'bg-accent-subtle text-brand'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						<item.icon class="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
						<span class="text-[9px] leading-none font-medium">{item.label}</span>
					</a>
				{:else}
					<button
						bind:this={moreRef}
						type="button"
						data-dock-slot={item.id}
						aria-haspopup="dialog"
						aria-expanded={sidebar.openMobile}
						aria-current={active === item.id ? 'page' : undefined}
						onclick={() => sidebar.setOpenMobile(true)}
						class="{slotClass} touch-target {active === item.id
							? 'bg-accent-subtle text-brand'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						<item.icon class="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
						<span class="text-[9px] leading-none font-medium">{item.label}</span>
					</button>
				{/if}
			{/each}
		</nav>

		{#if fab}
			<!-- A separate FAB, never a notch in the dock: 52px, 14px radius,
			     one gap to the right (DESIGN-PORTAL §6.6). The route owns the
			     action, the dock only paints it. -->
			{#if fab.href}
				<a
					href={fab.href}
					data-dock-fab
					aria-label={fab.label}
					class="grid size-[52px] shrink-0 place-items-center rounded-[14px] bg-brand text-primary-foreground shadow-lg transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none motion-reduce:transition-none"
				>
					<Plus class="size-6" strokeWidth={2} aria-hidden="true" />
				</a>
			{:else}
				<button
					type="button"
					data-dock-fab
					aria-label={fab.label}
					onclick={() => fab.onclick?.()}
					class="grid size-[52px] shrink-0 place-items-center rounded-[14px] bg-brand text-primary-foreground shadow-lg transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:outline-none motion-reduce:transition-none"
				>
					<Plus class="size-6" strokeWidth={2} aria-hidden="true" />
				</button>
			{/if}
		{/if}
	</div>
</div>
