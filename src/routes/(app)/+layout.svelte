<script lang="ts">
	import { navigating, page } from '$app/state';
	import { Search } from 'lucide-svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import Palette from '#lib/components/Palette.svelte';
	import NotificationBell from '#lib/components/notifications/NotificationBell.svelte';
	import UserMenu from '#lib/components/UserMenu.svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { navRail } from '#lib/rails.svelte.ts';
	import { writeVimCookie } from '#lib/session.ts';
	import { stateToggle } from '#lib/command-kit.ts';
	import { toggleMode, setTheme, themeState } from '#lib/theme-state.svelte.ts';
	import { THEMES } from '#lib/theme-registry.ts';
	import { baseCommands, recentCommands, type Command } from '#lib/commands.ts';
	import {
		destinationCommands,
		visibleDestinationGroups,
		visibleRailGroups
	} from '#lib/destinations.ts';
	import { pageCommands } from '#lib/page-commands.svelte.ts';
	import AppSidebar from './app-sidebar.svelte';
	import MobileDock from '#lib/components/MobileDock.svelte';
	import { setDockFab } from '#lib/dock-fab.svelte.ts';
	import { setTopbarContext } from '#lib/topbar-context.svelte.ts';
	import { topbarCrumb } from '#lib/topbar-crumb.ts';
	import { isMobileDockHidden, visibleMobileDockSlots } from '#lib/mobile-dock.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let paletteOpen = $state(false);
	let paletteTrigger: HTMLElement | null = null;
	// MUST init null, not undefined: Trigger's `ref = $bindable(null)` has a
	// fallback, and `bind:ref={undefined}` throws `props_invalid_value` at
	// HYDRATION — the throw lands inside the error-boundary render, and the
	// client router then falls back to the ROOT boundary: the error page
	// loses the shell (observed live, S2 round). null satisfies the contract.
	// This one belongs to the dock's More slot now: it is the only mobile
	// navigation door, so the sheet returns focus here.
	let moreButton = $state<HTMLButtonElement | null>(null);

	// One registry per shell render (and per client navigation). Pages paint
	// the FAB they own through this context; the chrome never guesses.
	setDockFab();

	// Topbar context: the route table names the section/page; the page (through
	// the registry) and the page load add the real child where one exists. No
	// second fetch, no invented label — and the desktop crumb is context only,
	// never a second h1. Finance's first workspace is read from the SAME load
	// the page renders (selectedId starts at workspaces[0]), so the first paint
	// is `Finance / Family` and not an empty tail.
	const topbarContext = setTopbarContext();
	const pathname = $derived(page.url.pathname);
	const pageDataChild = $derived.by((): string[] => {
		const data = page.data as
			| {
					app?: unknown;
					env?: unknown;
					workspaces?: Array<{ name?: unknown }>;
			  }
			| undefined;
		// Compare carries the full trail in the topbar (`Vault / app / env`);
		// Values keeps it in-page and Browse has no selected path.
		if (pathname === '/configs/compare' || pathname.startsWith('/configs/compare/')) {
			return [data?.app, data?.env].filter(
				(value): value is string => typeof value === 'string' && value !== ''
			);
		}
		if (pathname === '/finance' || pathname.startsWith('/finance/')) {
			const name = data?.workspaces?.[0]?.name;
			return typeof name === 'string' && name !== '' ? [name] : [];
		}
		return [];
	});
	// A live page registration (Finance workspace switch, Tasks project) wins
	// over the load's first-render default.
	const registeredChild = $derived(topbarContext.childFor(pathname));
	const crumb = $derived(
		topbarCrumb(pathname, registeredChild.length > 0 ? registeredChild : pageDataChild)
	);

	// Focus screens hide the dock (Compose, editor, diff) and give its bottom
	// reserve back to the page. Everything else keeps the reserve so the last
	// row never sits under the dock.
	const dockVisible = $derived(!isMobileDockHidden(page.url.pathname));

	// Route-progress bar — ported from earendil's shell: a three-phase state
	// machine (active sweep → guaranteed finishing beat → idle). Preloaded
	// navigations resolve in ~1 frame; the sweep-to-full + fade still runs so
	// slow loads get honest feedback and fast ones never flash awkwardly.
	// Hash-only jumps load nothing — don't bar for them.
	const navLoading = $derived(
		navigating.to !== null &&
			!(
				navigating.from !== null &&
				navigating.to.url.pathname === navigating.from.url.pathname &&
				navigating.to.url.hash !== ''
			)
	);
	let barState = $state<'idle' | 'active' | 'finishing'>('idle');
	let finishTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		if (navLoading) {
			clearTimeout(finishTimer);
			barState = 'active';
		} else if (barState === 'active') {
			barState = 'finishing';
			finishTimer = setTimeout(() => (barState = 'idle'), 280);
		}
	});

	// The scope gate is shared with the rail: the destination table is the one
	// truth, and the palette derives its `go to` rows from the SAME filtered
	// groups. A row that answers 403 is never offered. The rail drops the
	// palette-only rows (Configs, Compare) and consolidates Vault behind one
	// door; the palette keeps the complete directory.
	const held = (scope: string) => data.principal?.scopes?.includes(scope) ?? false;
	const navGroups = $derived(visibleDestinationGroups(held));
	const railGroups = $derived(visibleRailGroups(held));
	// The dock is the three destination doors plus the two fixed ends: the
	// same filtered groups decide what it may paint (DESIGN-PORTAL §5.1).
	const dockSlots = $derived(visibleMobileDockSlots(navGroups));
	/** Compose is a content action, not a destination: New post is offered
	 *  only to principals who can manage content (DESIGN-PORTAL §4.1). The
	 *  desktop rail will reuse this flag for its plus button. */
	const canCompose = $derived(held('content:manage'));

	const commands = $derived<Command[]>([
		...destinationCommands(navGroups, (href) => void goto(href)),
		...baseCommands,
		...(canCompose
			? [
					{
						id: 'action.new-post',
						title: 'New post',
						group: 'actions' as const,
						shortcut: 'n',
						run: () => void goto('/posts/new')
					}
				]
			: []),
		// Global toggles: the hint column shows CURRENT STATE — the palette
		// answers "what mode am I in?" before you flip it (owner call).
		stateToggle({
			id: 'toggle.theme',
			title: 'Toggle mode',
			on: themeState.resolvedMode === 'dark',
			onHint: 'dark',
			offHint: 'light',
			run: () => toggleMode()
		}),
		// Theme switching (the theming round): one row per registered theme —
		// the current one carries the on-state. Same write path as the grid.
		...THEMES.map((t) =>
			stateToggle({
				id: `theme.${t.id}`,
				title: `Theme: ${t.name}`,
				on: themeState.theme === t.id,
				onHint: 'current',
				offHint: 'switch',
				run: () => setTheme(t.id)
			})
		),
		stateToggle({
			id: 'toggle.vim',
			title: 'Toggle vim editing',
			on: !!data.vim,
			// cookie + invalidateAll: the layout load re-reads mellon_vim, and
			// the editor's vim compartment reconfigures WITHOUT a page reload
			run: () => {
				writeVimCookie(!data.vim);
				void invalidateAll();
			}
		}),
		// Context first: the page's verbs (editor save/publish/…) sort into the
		// 'actions' group, ranked above navigation by the palette order. The
		// rows arrive from the ACTIVE PAGE — a page the principal cannot open
		// never mounts, so it never contributes rows (the rail's scope map is
		// the single filter).
		...(pageCommands() || []),
		...recentCommands(data.recent)
	]);

	// Global ⌘K / Ctrl+K — the shell owns the one palette binding (DESIGN §7).
	$effect(() => navRail.init());
	$effect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
				e.preventDefault();
				if (!paletteOpen) {
					paletteTrigger =
						document.activeElement instanceof HTMLElement ? document.activeElement : null;
					paletteOpen = true;
				} else {
					closePalette();
				}
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	// The error boundary's "Open search" action reaches this ONE palette
	// through an event, so the boundary needs no shell state of its own.
	$effect(() => {
		const onOpen = () => {
			if (!paletteOpen) openPalette();
		};
		window.addEventListener('mellon:open-palette', onOpen);
		return () => window.removeEventListener('mellon:open-palette', onOpen);
	});

	function closePalette() {
		paletteOpen = false;
		paletteTrigger?.focus();
		paletteTrigger = null;
	}

	function openPalette() {
		paletteTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		paletteOpen = true;
	}

	// ── The sidebar block wiring (S2, D6): the block's open state is the ONE
	// source; navRail is the persistence. ⌘B and the footer toggle both arrive
	// as absolute values through onOpenChange; this derived mirrors the store
	// back into the Provider (init + external flips stay consistent), and the
	// block's writes land as optimistic overrides until the store echoes.
	let railOpen = $derived(!navRail.collapsed);
	import Snackbar from '#lib/components/Snackbar.svelte';
</script>

<!-- today's frame: one chrome mass, h-svh, NO page scroll — the content
		box below is the only scroll container -->
<Sidebar.Provider
	bind:open={railOpen}
	// 1:1 — onOpenChange hands us the OPEN value and setOpen stores its
	// inverse. A second negation here inverts the toggle (the two-click bug).
	onOpenChange={(open) => navRail.setOpen(open)}
	class="h-svh overflow-hidden bg-chrome"
>
	<div class="route-progress" data-phase={barState} aria-hidden="true"></div>

	<!-- The rail: brand header, three wayfinding groups, footer collapse
	     toggle. Below lg AppSidebar renders the More bottom sheet instead,
	     opened by the dock's More slot (Ctrl+B still toggles the same
	     sidebar-context state, so the shortcut keeps its mobile behavior). -->
	<AppSidebar groups={railGroups} {canCompose} onMobileClose={() => moreButton?.focus()} />

	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		<!-- Top bar: three-zone flow grid (§11.1) — the centered search field
		     reserves its space in the middle zone (absolute centering doesn't
		     truncate siblings). The frame's field: 40px tall, 8px radius,
		     magnifier + "Search or jump to…" + the ⌘K keycap. The LEFT zone
		     carries the page context the frames show (`Content / Photos`,
		     `Tasks / Family`, `Vault / lumen / production`) on desktop; below
		     lg it stays the brand mark, and the dock's More slot owns
		     navigation (DESIGN-PORTAL §5.3). -->
		<!-- safe-top: the topbar is the shell's top edge, so the OS inset pads
		     HERE (min-h, not h: the inset must add height, never squeeze the
		     56px row). env() = 0 wherever the device reports no inset. -->
		<header
			class="grid min-h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 bg-card px-4 safe-top lg:px-6"
		>
			<div class="col-start-1 flex min-w-0 items-center gap-1.5">
				<!-- Phones: the brand mark leads the topbar. Desktop shows the
				     page-context crumb instead (the rail owns the wordmark). -->
				<a
					href="/"
					aria-label="mellon dashboard"
					data-slot="topbar-brand"
					class="touch-target -ml-1 flex h-11 items-center px-1 font-brand text-[22px] leading-none font-semibold tracking-tight lg:hidden"
				>
					m<span class="text-brand">;</span>
				</a>
				{#if crumb.length > 0}
					<nav
						data-slot="topbar-crumb"
						aria-label="Page context"
						class="hidden min-w-0 items-center gap-1.5 text-[13px] leading-none lg:flex"
					>
						{#each crumb as segment, index (index)}
							{#if index > 0}
								<span class="shrink-0 text-muted-foreground/50" aria-hidden="true">/</span>
							{/if}
							<span
								data-slot="topbar-crumb-part"
								aria-current={segment.current ? 'page' : undefined}
								class="min-w-0 truncate {segment.current
									? 'font-medium text-foreground'
									: 'text-muted-foreground'}"
							>
								{segment.label}
							</span>
						{/each}
					</nav>
				{/if}
			</div>
			<button
				type="button"
				onclick={openPalette}
				class="hidden h-10 w-96 max-w-[42vw] items-center justify-between gap-3 rounded-lg bg-muted px-3.5 text-sm text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground md:col-start-2 md:flex md:justify-self-center"
				aria-label="Open command palette"
			>
				<span class="flex min-w-0 items-center gap-2">
					<Search class="size-4 shrink-0" />
					<span class="truncate">Search or jump to…</span>
				</span>
				<kbd
					class="shrink-0 rounded-sm border border-border bg-background px-1.5 py-0.5 font-sans text-[11px] leading-none text-muted-foreground"
				>
					⌘K
				</kbd>
			</button>
			<div class="col-start-3 flex items-center gap-2 justify-self-end">
				<!-- Phones: the palette door the ⌘K field is on desktop — same
				     round-key language as the account avatar. The 36px visible
				     control carries a 44px touch frame (48dp on coarse pointers). -->
				<button
					type="button"
					onclick={openPalette}
					aria-label="Search"
					class="touch-target flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted md:hidden"
				>
					<Search class="size-4" />
				</button>
				{#if data.principal}
					<NotificationBell count={data.unreadCount} />
					<UserMenu principal={data.principal} />
				{/if}
			</div>
		</header>

		<!-- Flat content (owner rule 2026-12-03): the page sits ON the canvas —
		     no box, border, shadow, ring or inset margin. The topbar above and
		     the rail beside it stay chrome; the content edge is the viewport
		     edge. It remains the ONE scroll container, so sticky children keep
		     working, and the dock reserve still rides its bottom padding. -->
		<Sidebar.Inset
			class={dockVisible ? 'max-lg:pb-[calc(6rem+env(safe-area-inset-bottom))]' : undefined}
		>
			{@render children()}
		</Sidebar.Inset>
	</div>

	<!-- The global mobile dock, one per shell. Hidden entirely on focus
	     screens; on every other route it carries the scope-filtered doors and
	     the page-owned FAB. -->
	{#if dockVisible}
		<MobileDock slots={dockSlots} bind:moreRef={moreButton} />
	{/if}
</Sidebar.Provider>

{#if paletteOpen}
	<Palette {commands} onClose={closePalette} />
{/if}

<!-- THE SNACKBAR: one instance for the portal; the pages fire `flash()`. -->
<Snackbar />
