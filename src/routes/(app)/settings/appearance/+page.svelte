<script lang="ts">
	import { Copy, Palette, Pencil, Plus, Trash2 } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { fade } from 'svelte/transition';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import ThemeSegmented from '#lib/components/ThemeSegmented.svelte';
	import ThemeCard from '#lib/components/ThemeCard.svelte';
	import ThemePane from '#lib/components/ThemePane.svelte';
	import ThemeImportDialog from '#lib/components/ThemeImportDialog.svelte';
	import ThemeRenameDialog from '#lib/components/ThemeRenameDialog.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import {
		CORE_TOKENS,
		FAMILIES,
		PREVIEW_TOKENS,
		THEMES,
		type ThemeDef
	} from '#lib/theme-registry.ts';
	import { setTheme, themeState } from '#lib/theme-state.svelte.ts';
	import { customThemes, deleteCustomTheme, saveCustomTheme } from '#lib/custom-themes.svelte.ts';
	import { toThemeDef, type CustomTheme } from '#lib/custom-theme.ts';
	import Button from '#lib/components/ui/button/button.svelte';

	// The APPEARANCE section: the current theme's specimen on the left, the
	// grouped library on the right. Mechanics are unchanged — one write path
	// (`setTheme`: store + cookie + View Transition), family section headers
	// (never tabs), custom themes live in localStorage.
	let importOpen = $state(false);
	let renameTarget = $state<CustomTheme | null>(null);
	let deleteTarget = $state<CustomTheme | null>(null);
	let note = $state('');

	const allThemes = $derived<ThemeDef[]>([...THEMES, ...customThemes.items.map(toThemeDef)]);
	const customById = $derived(
		new Map<string, CustomTheme>(customThemes.items.map((t) => [t.id, t]))
	);
	const customDefs = $derived(allThemes.filter((t) => t.family === 'custom'));
	const families = $derived(FAMILIES.filter((f) => f.family !== 'custom'));
	const current = $derived(allThemes.find((t) => t.id === themeState.theme) ?? THEMES[0]);
	const currentPreview = $derived(
		current.preview[themeState.resolvedMode] ?? current.preview[current.modes[0]] ?? {}
	);
	const currentFamily = $derived(FAMILIES.find((f) => f.family === current.family));
	const label = 'text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase';
	// The palette strip's short names — the token ids are the hint, not the label.
	const SWATCH: Record<string, string> = {
		background: 'bg',
		card: 'card',
		foreground: 'ink',
		border: 'line',
		muted: 'muted',
		brand: 'brand',
		danger: 'danger',
		'accent-amber': 'amber'
	};

	function imported(theme: CustomTheme) {
		saveCustomTheme(theme);
		importOpen = false;
		setTheme(theme.id);
	}

	function copyJson(theme: CustomTheme) {
		void navigator.clipboard
			.writeText(JSON.stringify(theme, null, '\t'))
			.then(() => (note = 'theme JSON copied'))
			.catch(() => (note = ''));
	}

	function renamed(name: string) {
		if (!renameTarget) return;
		saveCustomTheme({ ...renameTarget, name });
		renameTarget = null;
	}

	function deleted() {
		if (!deleteTarget) return;
		const gone = deleteTarget.id;
		deleteTarget = null;
		deleteCustomTheme(gone);
		// deleting the ACTIVE theme must not leave ghost inline vars: fall
		// back to the portal through the ONE write path (cookie rewritten).
		if (themeState.theme === gone) setTheme('portal');
	}
</script>

{#snippet themeCard(t: ThemeDef)}
	{@const custom = customById.get(t.id)}
	<ThemeCard
		theme={t}
		selected={themeState.theme === t.id}
		wornMode={themeState.resolvedMode}
		onSelect={() => setTheme(t.id)}
	>
		{#snippet actions()}
			{#if custom}
				<a
					href={`/settings/themes/edit/${custom.id}`}
					aria-label="Edit {custom.name} in the theme editor"
					title="Edit"
					onclick={(e) => e.stopPropagation()}
					class="touch-target grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
				>
					<Palette class="size-3" />
				</a>
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						void copyJson(custom);
					}}
					aria-label="Copy {custom.name}'s JSON"
					title="Copy JSON"
					class="touch-target grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
				>
					<Copy class="size-3" />
				</button>
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						renameTarget = custom;
					}}
					aria-label="Rename {custom.name}"
					title="Rename"
					class="touch-target grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
				>
					<Pencil class="size-3" />
				</button>
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						deleteTarget = custom;
					}}
					aria-label="Delete {custom.name}"
					title="Delete"
					class="touch-target grid size-8 shrink-0 place-items-center rounded-full text-danger transition-colors hover:text-danger"
				>
					<Trash2 class="size-3" />
				</button>
			{:else}
				<a
					href="/settings/themes/edit/new?fork={t.id}"
					aria-label="Fork {t.name} into a new theme"
					title="Fork this theme"
					onclick={(e) => e.stopPropagation()}
					class="touch-target grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
				>
					<Palette class="size-3" />
				</a>
			{/if}
		{/snippet}
	</ThemeCard>
{/snippet}

<svelte:head>
	<title>Appearance · settings · mellon</title>
</svelte:head>

<div class="flex flex-col gap-4">
	<PageHeader
		title="Appearance"
		subtitle="Choose a palette and a mode; custom themes live in this browser."
	>
		{#snippet actions()}
			<ThemeSegmented compact />
		{/snippet}
	</PageHeader>

	<!-- The frame's 380:716 split (35/65) from xl up; below xl the specimen
	     stacks above the library (at 1024 a sticky 796px specimen would trap
	     the New theme/Import doors at the end of a 5k library). Fractional
	     tracks keep the frame ratio without freezing a rem width. -->
	<div
		data-slot="settings-columns"
		class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.53fr)_minmax(0,1fr)] xl:items-start"
	>
		<SectionCard class="overflow-hidden xl:sticky xl:top-4">
			<div
				class="-mx-4 -mt-4 mb-0 flex items-center justify-between gap-3 border-b border-border px-4 py-2"
			>
				<p class={label}>Current theme</p>
				<StatusBadge label="Worn" tone="positive" />
			</div>
			<div class="flex flex-col gap-3 pt-3">
				<div class="overflow-hidden rounded-lg border border-border bg-background p-2.5">
					<ThemePane tokens={currentPreview} />
				</div>
				<div>
					<h2 class="text-lg leading-6 font-semibold text-foreground">{current.name}</h2>
					<p class="text-[11px] leading-4 text-muted-foreground">
						{currentFamily?.hint ?? currentFamily?.title ?? ''}
					</p>
				</div>
				<div class="flex items-center justify-between gap-3 border-t border-border pt-2.5">
					<span class="text-[11px] text-muted-foreground">previewing</span>
					<span class="font-mono text-[10px] text-muted-foreground">
						{themeState.mode === 'system'
							? 'System'
							: themeState.resolvedMode === 'dark'
								? '☾ Dark'
								: '☀ Light'}
					</span>
				</div>
				<div class="flex flex-col gap-1.5">
					<p class={label}>Palette</p>
					<div class="flex flex-wrap gap-2">
						{#each PREVIEW_TOKENS as token (token)}
							<span class="flex w-9 flex-col items-center gap-1">
								<span
									class="size-5 rounded-full border border-border"
									style={`background-color: ${currentPreview[token] ?? 'transparent'}`}
									title={token}
								></span>
								<span class="text-[8px] leading-2 text-muted-foreground"
									>{SWATCH[token] ?? token}</span
								>
							</span>
						{/each}
					</div>
				</div>
				<dl class="flex flex-col gap-1 border-t border-border pt-2.5 text-xs">
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Family</dt>
						<dd class="text-right text-foreground">{currentFamily?.title ?? current.family}</dd>
					</div>
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Modes</dt>
						<dd class="text-right text-foreground">
							{current.modes.map((m) => (m === 'dark' ? 'Dark' : 'Light')).join(' · ')}
						</dd>
					</div>
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Core tokens</dt>
						<dd class="text-right text-foreground">{CORE_TOKENS.length}</dd>
					</div>
				</dl>
				<p class="border-t border-border pt-2.5 text-[11px] leading-4 text-muted-foreground">
					custom themes live in this browser; export the JSON to move them.
				</p>
				<!-- Both doors share ONE frame height: 36px desktop, 40px below
				     lg (the size="mobile" pair adds the touch hit area without
				     growing the painted box). The primary's h-auto/py-2 and the
				     outline's h-8 are overridden by the call-site pair. -->
				<div class="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="primary"
						size="mobile"
						class="h-9 flex-1 py-0"
						onclick={() => goto('/settings/themes/edit/new')}
					>
						<Palette class="size-3.5" />
						New theme
					</Button>
					<Button
						type="button"
						variant="outline"
						size="mobile"
						class="h-9 py-0"
						onclick={() => (importOpen = true)}
					>
						<Plus class="size-3.5" />
						Import
					</Button>
				</div>
				{#if note}
					<p
						class="text-xs leading-relaxed text-brand"
						role="status"
						transition:fade={{ duration: 150 }}
					>
						{note}
					</p>
				{/if}
			</div>
		</SectionCard>

		<SectionCard
			title="Theme library"
			description="{allThemes.length} themes · {families.length + 1} families"
			class="min-w-0"
		>
			<div class="flex flex-col gap-5">
				<div class="flex flex-col gap-2">
					<div class="flex items-baseline justify-between gap-3">
						<p class={label}>Your themes · {customDefs.length}</p>
						<span class="font-mono text-[10px] text-muted-foreground/60">kept in this browser</span>
					</div>
					{#if customDefs.length === 0}
						<p
							class="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] leading-4 text-muted-foreground"
						>
							No custom themes yet. Use New theme on the left.
						</p>
					{:else}
						<!-- 1 phone / 2 tablet / 3 at 1440. The tracks are
						     minmax(0,1fr): cards share the pane, no fixed max. -->
						<div
							data-slot="theme-grid"
							class="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-2"
						>
							{#each customDefs as t (t.id)}
								{@render themeCard(t)}
							{/each}
						</div>
					{/if}
				</div>

				{#each families as f (f.family)}
					{@const group = allThemes.filter((t) => t.family === f.family)}
					{#if group.length}
						<div class="flex flex-col gap-2">
							<div>
								<p class={label}>
									{f.title} · {group.length}
									{group.length === 1 ? 'theme' : 'themes'}
								</p>
								{#if f.hint}
									<p class="text-[11px] leading-4 text-muted-foreground">{f.hint}</p>
								{/if}
							</div>
							<div
								data-slot="theme-grid"
								class="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-2"
							>
								{#each group as t (t.id)}
									{@render themeCard(t)}
								{/each}
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</SectionCard>
	</div>
</div>

{#if importOpen}
	<ThemeImportDialog onImported={imported} onClose={() => (importOpen = false)} />
{/if}
{#if renameTarget}
	<ThemeRenameDialog
		current={renameTarget.name}
		onSave={renamed}
		onClose={() => (renameTarget = null)}
	/>
{/if}
{#if deleteTarget}
	<Confirm
		heading={'Delete the theme "' + deleteTarget.name + '"?'}
		description="it lives only in THIS browser (localStorage) — the copy JSON button is the backup"
		confirmLabel="Delete theme"
		onConfirm={deleted}
		onClose={() => (deleteTarget = null)}
	/>
{/if}
