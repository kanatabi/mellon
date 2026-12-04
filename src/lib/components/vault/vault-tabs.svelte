<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';

	/**
	 * The Vault tab strip (DESIGN-PORTAL §4.4): Browse / Values / Compare are
	 * real links, active by pathname. The page supplies the right-hand controls
	 * (`actions`) so the frame's one-row header holds the search, env switcher
	 * and verbs beside the tabs instead of on a second toolbar row.
	 *
	 * Every tab preserves the LIVE query — app/env for the path surfaces and
	 * from/to for a Compare pair — so the three routes never lose context on a
	 * hop.
	 */
	interface Props {
		actions?: Snippet;
	}

	let { actions }: Props = $props();

	const tabs = [
		{ href: '/configs', label: 'Browse', exact: true },
		{ href: '/configs/vault', label: 'Values', exact: false },
		{ href: '/configs/compare', label: 'Compare', exact: false }
	] as const;

	const pathname = $derived(page.url.pathname);
	const isActive = (tab: (typeof tabs)[number]) =>
		tab.exact
			? pathname === tab.href
			: pathname === tab.href || pathname.startsWith(`${tab.href}/`);
	const tabHref = (href: string) => {
		const params = new SvelteURLSearchParams(page.url.search);
		// A direct Values visit resolves its path in the load, not the URL;
		// carry that default so the Compare hop keeps the same app/env.
		if (!params.has('app') && typeof page.data?.app === 'string') params.set('app', page.data.app);
		if (!params.has('env') && typeof page.data?.env === 'string') params.set('env', page.data.env);
		const qs = params.toString();
		return qs ? `${href}?${qs}` : href;
	};
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
	<!-- Underline tabs (§6.2): 40px visible, 44px hit via the pseudo slop.
	     The strip scrolls on narrow screens instead of pushing the page. -->
	<nav
		class="flex min-w-0 flex-1 gap-5 overflow-x-auto overscroll-x-contain py-1"
		aria-label="Vault sections"
	>
		{#each tabs as tab (tab.href)}
			{@const current = isActive(tab)}
			<a
				href={tabHref(tab.href)}
				aria-current={current ? 'page' : undefined}
				class="relative flex h-10 shrink-0 items-center px-1 text-[13px] font-medium whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none {current
					? 'text-foreground after:bg-foreground'
					: 'text-muted-foreground after:bg-transparent hover:text-foreground'}"
			>
				{tab.label}
			</a>
		{/each}
	</nav>

	{#if actions}
		<div
			data-slot="vault-actions"
			class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2"
		>
			{@render actions()}
		</div>
	{/if}
</div>
