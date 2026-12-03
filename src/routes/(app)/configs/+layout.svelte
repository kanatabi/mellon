<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';

	/**
	 * The one Vault surface (DESIGN-PORTAL §4.4): Browse is `/configs`, Values
	 * is `/configs/vault`, Compare is `/configs/compare`. The labels are the
	 * owner's, so the third tab is Compare, never Diff. Every tab is a real
	 * link — direct routes and palette doors keep working; the rail's Vault
	 * door stays `/configs` and is active on all three paths (destinations.ts).
	 */
	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	const tabs = [
		{ href: '/configs', label: 'Browse', exact: true },
		{ href: '/configs/vault', label: 'Values', exact: false },
		{ href: '/configs/compare', label: 'Compare', exact: false }
	] as const;

	const pathname = $derived(page.url.pathname);
	// Browse is the surface root, so only its own path lights it; the two
	// internals also own their descendants (`/configs/vault/...`).
	const isActive = (tab: (typeof tabs)[number]) =>
		tab.exact
			? pathname === tab.href
			: pathname === tab.href || pathname.startsWith(`${tab.href}/`);
</script>

<div class="flex min-w-0 flex-col gap-4">
	<header class="flex min-w-0 flex-col">
		<!-- The surface label is for assistive tech only: the frames carry the
		     context in the topbar and start with the tabs (DESIGN-PORTAL §1.4).
		     It stays in the tree as the shared "Vault" landmark text. -->
		<span class="sr-only">Vault</span>

		<!-- Underline tabs (DESIGN-PORTAL §6.2): 40px visible, 44px hit via the
		     pseudo-element slop, ink underline on the active label. The strip
		     scrolls on narrow screens instead of pushing the page sideways. -->
		<nav
			class="flex min-w-0 gap-5 overflow-x-auto overscroll-x-contain py-1"
			aria-label="Vault sections"
		>
			{#each tabs as tab (tab.href)}
				{@const current = isActive(tab)}
				<a
					href={tab.href}
					aria-current={current ? 'page' : undefined}
					class="relative flex h-10 shrink-0 items-center px-1 text-[13px] font-medium whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none {current
						? 'text-foreground after:bg-foreground'
						: 'text-muted-foreground after:bg-transparent hover:text-foreground'}"
				>
					{tab.label}
				</a>
			{/each}
		</nav>
	</header>

	{@render children()}
</div>
