<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ArrowLeft, ChevronRight } from 'lucide-svelte';
	import { page } from '$app/state';
	import {
		SETTINGS_GROUPS,
		visibleSettingsSections,
		type SettingsSection
	} from '#lib/settings-nav.ts';

	/**
	 * The settings shell (2026-11-23, restyled to the fidelity frames):
	 * a grouped section nav + slot on desktop, a plain slot on phones — the
	 * phone index at `/settings` is the directory, so a sub-page opens with a
	 * back row instead of a second nav. The nav is the ONE directory
	 * (`#lib/settings-nav.ts`); the index renders the same list as rows.
	 *
	 * Users is a SEPARATE surface (/admin/users) — the last row, arrowed,
	 * and only for principals who can open it.
	 */
	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	const held = (scope: string) => page.data?.principal?.scopes?.includes(scope) ?? false;
	const sections = $derived(visibleSettingsSections(held));
	// The directory IS the nav; the theme editor owns its own back arrow and
	// a full-width canvas — neither draws the section nav beside them.
	const plain = $derived(
		page.url.pathname === '/settings' || page.url.pathname.startsWith('/settings/themes/')
	);
	const grouped = $derived(
		SETTINGS_GROUPS.map((group) => ({
			...group,
			sections: sections.filter((s) => s.group === group.group && s.href !== '/admin/users')
		})).filter((group) => group.sections.length)
	);
	const users = $derived(sections.find((s) => s.href === '/admin/users'));

	function sectionActive(s: SettingsSection): boolean {
		return page.url.pathname === s.href;
	}
</script>

{#if !plain}
	<a
		href="/settings"
		class="mb-3 -ml-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-medium text-foreground transition-colors hover:text-brand lg:hidden"
	>
		<ArrowLeft class="size-4" aria-hidden="true" />
		Settings
	</a>
{/if}

<div
	data-slot="settings-shell"
	class="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6 {plain
		? ''
		: 'mx-auto w-full max-w-[83.5rem]'}"
>
	{#if !plain}
		<nav
			class="hidden shrink-0 flex-col gap-0.5 rounded-lg border border-border bg-card p-2 lg:sticky lg:top-4 lg:flex lg:w-52"
			aria-label="Settings sections"
		>
			{#each grouped as group (group.group)}
				<p
					class="px-2.5 pt-2 pb-1 text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase"
				>
					{group.label}
				</p>
				{#each group.sections as s (s.href)}
					{@const Icon = s.icon}
					{@const active = sectionActive(s)}
					<a
						href={s.href}
						aria-current={active ? 'page' : undefined}
						class="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors {active
							? 'bg-accent font-medium text-foreground'
							: 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}"
					>
						<Icon
							class="size-4 {active ? 'text-brand' : 'text-muted-foreground'}"
							aria-hidden="true"
						/>
						{s.label}
					</a>
				{/each}
			{/each}
			{#if users}
				{@const Icon = users.icon}
				<span class="mx-2 my-1 border-t border-border" aria-hidden="true"></span>
				<a
					href={users.href}
					class="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
				>
					<Icon class="size-4" aria-hidden="true" />
					{users.label}
					<ChevronRight class="ml-auto size-3.5 text-muted-foreground/60" aria-hidden="true" />
				</a>
			{/if}
		</nav>
	{/if}
	<!-- 13rem nav + 24px gap leave 1104px of content at 1440/56-rail
	     (the frames' 1100px measure). Cap the measure so wider desktops
	     grow the margins, never the forms. Plain routes (the index and the
	     theme editor) keep their own canvas widths. -->
	<div
		data-slot="settings-content"
		class="flex min-w-0 flex-1 flex-col gap-4 {plain ? '' : 'lg:max-w-[69rem]'}"
	>
		{@render children()}
	</div>
</div>
