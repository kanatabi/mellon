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

	const pathname = $derived(page.url.pathname);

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
</script>

<div class="flex min-w-0 flex-col gap-4">
	{#if showPath}
		<header class="flex min-w-0 flex-col gap-2">
			<!-- Values and Compare keep the frame's in-page path: app / env, the
			     env carrying the pin lock, plus the real pickers. `Vault` stays
			     in the topbar, so it is not repeated here. The tab strip is the
			     page's first row (VaultTabs) so its right-hand controls share it. -->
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
		</header>
	{/if}

	{@render children()}
</div>
