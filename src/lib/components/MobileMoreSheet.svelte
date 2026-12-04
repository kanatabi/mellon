<script lang="ts">
	import { ChevronRight, Settings as SettingsIcon, Sun, X } from 'lucide-svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import ThemeSegmented from '#lib/components/ThemeSegmented.svelte';
	import { THEMES } from '#lib/theme-registry.ts';
	import { getCustomTheme } from '#lib/custom-themes.svelte.ts';
	import { themeState } from '#lib/theme-state.svelte.ts';
	import type { Destination, DestinationGroup } from '#lib/destinations.ts';

	interface Props {
		open?: boolean;
		/** The rail slice of the destination table: scope filtering is already
		 *  applied, so a row that would 403 never renders here either. */
		groups: DestinationGroup[];
		/** Called only when the USER closes the sheet (X / Escape / backdrop).
		 *  Navigation closes must not steal focus from the new page. */
		onDismiss?: () => void;
	}

	let { open = $bindable(false), groups, onDismiss }: Props = $props();

	// A user close arrives through onOpenChange; navigation is a direct
	// setOpenMobile from the shell and never fires it. Only the user close
	// takes focus back to the dock's More trigger.
	let userDismissed = false;

	function handleOpenChange(next: boolean) {
		if (!next) userDismissed = true;
	}

	function handleCloseAutoFocus(event: Event) {
		if (!userDismissed) return;
		userDismissed = false;
		// Bits UI would restore focus to whatever held it before the sheet
		// opened (body after Ctrl+B); the dock's More trigger is the door.
		event.preventDefault();
		queueMicrotask(() => onDismiss?.());
	}

	// The four gated rows come from the ONE destination table by stable id.
	// Settings and Theme are not destinations: Settings is a link to the
	// settings surface, and the theme control acts in place.
	const items = $derived(groups.flatMap((group) => group.items));
	const byId = (id: string) => items.find((item) => item.id === id);
	const photos = $derived(byId('go.photos'));
	const tags = $derived(byId('go.tags'));
	const vault = $derived(byId('go.vault'));
	const users = $derived(byId('go.users'));

	const hasContent = $derived(Boolean(photos || tags));
	const hasControlPlane = $derived(Boolean(vault));
	const hasAdmin = $derived(Boolean(users));

	const currentThemeName = $derived(
		THEMES.find((theme) => theme.id === themeState.theme)?.name ??
			getCustomTheme(themeState.theme)?.name ??
			themeState.theme
	);
	// The summary names the PREFERENCE: `System` is real state, not a
	// disguised light/dark. The painted mode still follows the resolver.
	const currentMode = $derived(
		themeState.mode === 'system' ? 'System' : themeState.resolvedMode === 'dark' ? 'Dark' : 'Light'
	);
	const themeSummary = $derived(`${currentThemeName} · ${currentMode}`);

	// 44px hit rows, icon tile, label, chevron (DESIGN-PORTAL §5.2/§6.5).
	// The bottom rule is the group separator: the last destination row draws
	// the line above Settings, exactly like the design.
	const rowClass =
		'group flex min-h-11 items-center gap-3 border-b border-border/70 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-inset focus-visible:outline-none';
	const tileClass =
		'grid size-7 shrink-0 place-items-center rounded-lg bg-accent-subtle text-muted-foreground';
	const groupLabelClass =
		'pt-3 pb-1 text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase';
</script>

{#snippet navRow(item: Destination)}
	{@const href = item.railHref ?? item.href}
	<a data-more-row={item.id} {href} class={rowClass}>
		<span class={tileClass}>
			<item.icon class="size-[15px]" strokeWidth={1.75} aria-hidden="true" />
		</span>
		<span class="min-w-0 flex-1 truncate text-[13px] font-medium">{item.label}</span>
		<ChevronRight class="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
	</a>
{/snippet}

<Sheet.Root bind:open onOpenChange={handleOpenChange}>
	<!-- A real bottom sheet: 16px top radius, solid card, scrim, no grabber
	     because it does not drag. The header stays put; the body scrolls
	     inside the max height so the close control never leaves. -->
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		showGrabber={false}
		overlayVariant="scrim"
		data-more-sheet
		onCloseAutoFocus={handleCloseAutoFocus}
		class="text-card-foreground max-h-[85svh] gap-0 rounded-t-2xl border-t border-border bg-card p-0 shadow-lg"
	>
		<Sheet.Header class="flex shrink-0 flex-row items-start justify-between gap-4 px-5 pt-5 pb-1">
			<div class="min-w-0">
				<Sheet.Title class="font-brand text-2xl leading-[34px] font-semibold tracking-tight">
					More
				</Sheet.Title>
				<Sheet.Description class="text-[13px] leading-[18px] text-muted-foreground">
					Everything else in the estate.
				</Sheet.Description>
			</div>
			<Sheet.Close
				class="touch-target grid size-11 shrink-0 place-items-center rounded-lg bg-accent-subtle text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			>
				<X class="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
				<span class="sr-only">Close</span>
			</Sheet.Close>
		</Sheet.Header>

		<div
			class="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
		>
			{#if hasContent}
				<section aria-labelledby="more-content-label" data-more-group="content">
					<h3 id="more-content-label" class={groupLabelClass}>Content</h3>
					{#if photos}
						{@render navRow(photos)}
					{/if}
					{#if tags}
						{@render navRow(tags)}
					{/if}
				</section>
			{/if}

			{#if hasControlPlane && vault}
				<section aria-labelledby="more-control-plane-label" data-more-group="control-plane">
					<h3 id="more-control-plane-label" class={groupLabelClass}>Control plane</h3>
					<!-- ONE Vault row: Configs and Compare live inside the surface
					     and in the palette, never as separate doors. -->
					{@render navRow(vault)}
				</section>
			{/if}

			{#if hasAdmin && users}
				<section aria-labelledby="more-admin-label" data-more-group="admin">
					<h3 id="more-admin-label" class={groupLabelClass}>Admin</h3>
					{@render navRow(users)}
				</section>
			{/if}

			<!-- Settings is not a rail destination: it lives in the account
			     menu and here, where the mobile shell has no rail. -->
			<a
				data-more-row="settings"
				href="/settings"
				class="group flex min-h-14 items-center gap-3 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none focus-visible:ring-inset"
			>
				<span class={tileClass}>
					<SettingsIcon class="size-[15px]" strokeWidth={1.75} aria-hidden="true" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-[13px] font-medium">Settings</span>
					<span class="truncate text-[11px] leading-4 text-muted-foreground">
						Appearance, access, and the editor
					</span>
				</span>
				<ChevronRight class="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
			</a>

			<p class="pt-4 text-[11px] leading-4 text-muted-foreground">
				Rows appear when your scopes allow them.
			</p>

			<!-- Theme acts in place: the segmented shows only the modes the
			     active theme actually ships, so a single-mode theme renders
			     one honest state instead of an impossible Light/Dark pair. -->
			<div data-more-theme class="mt-12 flex min-h-14 items-center gap-3">
				<span class={tileClass}>
					<Sun class="size-[15px]" strokeWidth={1.75} aria-hidden="true" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-[13px] font-medium">Theme</span>
					<span class="truncate text-[11px] leading-4 text-muted-foreground">{themeSummary}</span>
				</span>
				<ThemeSegmented />
			</div>
		</div>
	</Sheet.Content>
</Sheet.Root>
