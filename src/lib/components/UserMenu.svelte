<script lang="ts">
	import type { Principal } from '#lib/api/types.ts';
	// The account surface (owner redesign 2026-11-28, realigned to frame 01
	// User menu): an identity pill in the top bar opens the frame's menu —
	// the identity head, the three account rows, the Appearance block that
	// acts in place, and the destructive sign-out. No fake plan/billing/
	// switch-account rows. The ADMIN chip is SCOPE-DERIVED (`users:manage`),
	// never an invented role; the full scope list stays the identity
	// tooltip. DropdownMenu keeps Esc, roving focus, typeahead and
	// focus-return-to-trigger.
	import { ChevronDown, LogOut, Settings, Shield, User } from 'lucide-svelte';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import ThemeSegmented from '#lib/components/ThemeSegmented.svelte';
	import { cn } from '#lib/utils.js';
	import { THEMES } from '#lib/theme-registry.ts';
	import { getCustomTheme } from '#lib/custom-themes.svelte.ts';
	import { themeState } from '#lib/theme-state.svelte.ts';

	interface Props {
		principal: Principal;
	}

	let { principal }: Props = $props();

	const displayName = $derived(principal.name || principal.username);
	const initial = $derived(displayName.slice(0, 1).toUpperCase());
	const scopeTitle = $derived(principal.scopes.join(' · '));
	// The frame's ADMIN chip marks the admin DOOR the principal actually
	// holds — lumen grants `users:manage`, not a role. No scope, no chip.
	const isAdmin = $derived(principal.scopes.includes('users:manage'));
	// The frame's "Portal" caption is the ACTIVE THEME's name — real state,
	// the same summary the More sheet renders.
	const currentThemeName = $derived(
		THEMES.find((theme) => theme.id === themeState.theme)?.name ??
			getCustomTheme(themeState.theme)?.name ??
			themeState.theme
	);

	// The frame's row grammar: 36px rows, 14px muted icons, 12px medium
	// labels, 10px horizontal inset, 6px corners.
	const rowClass =
		'h-9 gap-2 rounded-md px-2.5 text-xs font-medium text-foreground hover:bg-accent/60 hover:text-foreground focus:bg-accent/60 focus:text-foreground';
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger
		aria-label="Account menu for {principal.username}"
		class="flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-card p-1 transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none max-lg:touch-target sm:pr-2.5"
	>
		<span
			aria-hidden="true"
			class="grid size-7 shrink-0 place-items-center rounded-full bg-brand/15 font-mono text-[11px] font-bold text-brand uppercase"
		>
			{initial}
		</span>
		<span class="hidden max-w-32 truncate text-xs font-medium text-foreground sm:block">
			{displayName}
		</span>
		<ChevronDown
			class="hidden size-3.5 shrink-0 text-muted-foreground sm:block"
			aria-hidden="true"
		/>
	</DropdownMenu.Trigger>

	<DropdownMenu.Content
		side="bottom"
		align="end"
		class="w-[300px] rounded-[10px] border border-border bg-card p-2 ring-0"
	>
		<!-- The identity head: avatar + name + handle, with the scope list as
		     a tooltip, not a micro-mono wall. -->
		<div class="flex items-center gap-2.5 px-2 py-2" data-slot="account-card">
			<span
				aria-hidden="true"
				class="grid size-9 shrink-0 place-items-center rounded-full bg-accent-subtle font-mono text-xs font-semibold text-brand uppercase"
			>
				{initial}
			</span>
			<span class="min-w-0 flex-1" title={scopeTitle}>
				<span class="block truncate text-[13px] leading-4 font-semibold text-foreground">
					{displayName}
				</span>
				<span class="block truncate font-mono text-[10px] leading-4 text-muted-foreground">
					@{principal.username}
				</span>
			</span>
			{#if isAdmin}
				<!-- Frame 01: a fixed 40×20 mono chip, right-aligned flush with
				     the identity content edge — not an inline name suffix. -->
				<span
					data-slot="admin-chip"
					class="grid h-5 w-10 shrink-0 place-items-center rounded bg-muted font-mono text-[9px] font-medium text-muted-foreground"
				>
					ADMIN
				</span>
			{/if}
		</div>

		<DropdownMenu.Separator class="my-1 bg-border" />

		<DropdownMenu.Item class={rowClass}>
			{#snippet child({ props })}
				<a
					{...props}
					href="/settings/profile"
					class={cn(props.class as string | undefined, 'flex w-full items-center gap-2')}
				>
					<User class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					Profile
				</a>
			{/snippet}
		</DropdownMenu.Item>

		<DropdownMenu.Item class={rowClass}>
			{#snippet child({ props })}
				<a
					{...props}
					href="/settings"
					class={cn(props.class as string | undefined, 'flex w-full items-center gap-2')}
				>
					<Settings class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					Settings
				</a>
			{/snippet}
		</DropdownMenu.Item>

		<DropdownMenu.Item class={rowClass}>
			{#snippet child({ props })}
				<a
					{...props}
					href="/settings/security"
					class={cn(props.class as string | undefined, 'flex w-full items-center gap-2')}
				>
					<Shield class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					Security
				</a>
			{/snippet}
		</DropdownMenu.Item>

		<DropdownMenu.Separator class="my-1 bg-border" />

		<!-- The Appearance block (the frame's in-place mode control): the
		     active theme's name beside the label, the segmented beneath. The
		     full theme grid lives behind Settings · Appearance. -->
		<div class="px-2 py-2" data-slot="account-appearance">
			<div class="flex items-center justify-between gap-2">
				<span class="text-xs leading-4 font-medium text-foreground">Appearance</span>
				<span class="truncate text-[10px] leading-4 text-muted-foreground">{currentThemeName}</span>
			</div>
			<div class="mt-1.5">
				<ThemeSegmented fullWidth />
			</div>
		</div>

		<DropdownMenu.Separator class="my-1 bg-border" />

		<!-- Same POST /logout the old menu carried — the session revocation is
		     lumen's truth. The child snippet makes the ITEM the submit button. -->
		<form method="POST" action="/logout">
			<DropdownMenu.Item
				variant="destructive"
				class="h-9 gap-2 rounded-md px-2.5 text-xs font-medium hover:bg-danger/10 focus:bg-danger/10"
			>
				{#snippet child({ props })}
					<button
						{...props}
						type="submit"
						class={cn(props.class as string | undefined, 'flex w-full items-center gap-2')}
					>
						<LogOut class="size-3.5 shrink-0" aria-hidden="true" />
						Sign out
					</button>
				{/snippet}
			</DropdownMenu.Item>
		</form>
	</DropdownMenu.Content>
</DropdownMenu.Root>
