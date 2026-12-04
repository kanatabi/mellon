<script lang="ts">
	import { ChevronRight } from 'lucide-svelte';
	import { page } from '$app/state';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import { SETTINGS_GROUPS, visibleSettingsSections } from '#lib/settings-nav.ts';

	// The settings directory (the phone frame's Settings index): grouped rows,
	// the same list the desktop shell renders as a nav. `/settings` used to
	// redirect to Appearance; the index gives phones the push-navigation door
	// the More sheet opens and keeps the desktop arrival honest.
	const held = (scope: string) => page.data?.principal?.scopes?.includes(scope) ?? false;
	const sections = $derived(visibleSettingsSections(held));
	const groups = $derived(
		SETTINGS_GROUPS.map((group) => ({
			...group,
			sections: sections.filter((s) => s.group === group.group)
		})).filter((group) => group.sections.length)
	);
</script>

<svelte:head>
	<title>Settings · mellon</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-4">
	<PageHeader title="Settings" subtitle="Your account, this browser, and the console." />

	{#each groups as group (group.group)}
		<section class="flex flex-col gap-1.5" aria-labelledby="settings-group-{group.group}">
			<h2
				id="settings-group-{group.group}"
				class="px-1 text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase"
			>
				{group.label}
			</h2>
			<ul class="overflow-hidden rounded-lg border border-border bg-card">
				{#each group.sections as s (s.href)}
					{@const Icon = s.icon}
					<li class="border-b border-border last:border-b-0">
						<a
							href={s.href}
							class="flex min-h-14 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none focus-visible:ring-inset"
						>
							<span
								class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-brand"
								aria-hidden="true"
							>
								<Icon class="size-4" />
							</span>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="text-sm font-medium text-foreground">{s.label}</span>
								<span class="truncate text-xs leading-5 text-muted-foreground">{s.summary}</span>
							</span>
							<ChevronRight class="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
