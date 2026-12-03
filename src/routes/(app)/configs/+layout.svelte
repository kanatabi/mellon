<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import PathPicker from '#lib/components/vault/path-picker.svelte';
	import { orderEnvs } from '#lib/secrets-diff.ts';
	import { firstEnvFor, groupVaultPaths, vaultPathHref, type VaultPath } from '#lib/vault-path.ts';

	/**
	 * The one Vault surface (DESIGN-PORTAL §4.4): Browse is `/configs`, Values
	 * is `/configs/vault`, Compare is `/configs/compare`. The labels are the
	 * owner's, so the third tab is Compare, never Diff. Every tab is a real
	 * link — direct routes and palette doors keep working; the rail's Vault
	 * door stays `/configs` and is active on all three paths (destinations.ts).
	 *
	 * Values and Compare both keep the in-page `app / env` crumb (the topbar
	 * owns `Vault`); Browse names the surface only in the topbar and keeps its
	 * app filter. Every tab preserves the live `app`/`env` query, so the
	 * Compare ↔ Values hop keeps its path. The pages' loads already resolved
	 * the URL — or the first granted path — so the crumb renders the loaded
	 * default and a selection only writes the URL; it never invents a path.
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

	// The child load's merged data (page.data) carries the same path table the
	// Values/Compare loads use; the layout reads it without a second fetch.
	const vaultPaths = $derived.by((): VaultPath[] => {
		const raw = page.data?.paths;
		if (!Array.isArray(raw)) return [];
		return raw as VaultPath[];
	});
	const apps = $derived(groupVaultPaths(vaultPaths));
	const app = $derived(typeof page.data?.app === 'string' ? page.data.app : '');
	const env = $derived(typeof page.data?.env === 'string' ? page.data.env : '');
	const meta = $derived(
		(page.data?.meta ?? null) as { currentVersion?: number; pinnedVersion?: number | null } | null
	);
	const envs = $derived(orderEnvs(apps.find((a) => a.app === app)?.envs ?? []));
	const pinnedVersion = $derived(meta?.pinnedVersion ?? null);
	const cas = $derived(meta?.currentVersion ?? 0);
	// Values and Compare both show the in-page path crumb, naming just
	// `app / env` (the topbar owns `Vault`). Browse has no selected path, only
	// its app filter.
	const showPath = $derived(
		apps.length > 0 &&
			app !== '' &&
			env !== '' &&
			(pathname.startsWith('/configs/vault') || pathname.startsWith('/configs/compare'))
	);

	const selectPath = (nextApp: string, nextEnv: string) => {
		void goto(vaultPathHref(pathname, nextApp, nextEnv));
	};

	// Every tab keeps the live path: a Compare → Values hop (or back) must not
	// silently fall to the first granted app/env. The URL is the first truth
	// (a direct /configs/vault reads the loaded default from page.data), so a
	// Browse visit between the two also keeps it.
	const activeApp = $derived(
		page.url.searchParams.get('app') ?? (typeof page.data?.app === 'string' ? page.data.app : '')
	);
	const activeEnv = $derived(
		page.url.searchParams.get('env') ?? (typeof page.data?.env === 'string' ? page.data.env : '')
	);
	const tabHref = (href: string): string => {
		const params: string[] = [];
		if (activeApp) params.push(`app=${encodeURIComponent(activeApp)}`);
		if (activeEnv) params.push(`env=${encodeURIComponent(activeEnv)}`);
		return params.length ? `${href}?${params.join('&')}` : href;
	};
</script>

<div class="flex min-w-0 flex-col gap-4">
	<header class="flex min-w-0 flex-col gap-2">
		{#if showPath}
			<!-- Values and Compare keep the frame's in-page path: app / env, the
			     env carrying the pin lock, plus the real pickers. `Vault` stays
			     in the topbar, so it is not repeated here. -->
			<nav
				data-slot="vault-breadcrumb"
				class="flex min-w-0 flex-wrap items-center gap-1 font-mono text-xs"
				aria-label="Vault path"
			>
				<PathPicker
					{apps}
					{app}
					{env}
					{envs}
					{pinnedVersion}
					{cas}
					onApp={(nextApp) => selectPath(nextApp, firstEnvFor(apps, nextApp, envs[0] ?? env))}
					onEnv={(nextEnv) => selectPath(app, nextEnv)}
				/>
			</nav>
		{/if}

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
	</header>

	{@render children()}
</div>
