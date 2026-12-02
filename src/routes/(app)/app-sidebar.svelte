<script lang="ts">
	import { page } from '$app/state';
	import { PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import type { Destination, DestinationGroup } from '#lib/destinations.ts';

	interface Props {
		groups: DestinationGroup[];
		/** Compose is a content action, not a destination (DESIGN-PORTAL §4.1):
		 *  the plus (or "New post") renders only with `content:manage`. */
		canCompose?: boolean;
		/** Called when the USER closes the mobile sheet (X / Esc / backdrop) —
		 *  focus goes home. Navigation-close goes through `setOpenMobile` and
		 *  must not steal focus from the new page. */
		onMobileClose?: () => void;
	}

	let { groups, canCompose = false, onMobileClose }: Props = $props();

	// A user close (X / Escape / backdrop) arrives through onOpenChange; a
	// navigation close is the effect below writing setOpenMobile directly.
	// Only the user close takes focus back to the dock's More trigger — the
	// close-autofocus hook fires for both, so the flag tells them apart.
	let userDismissed = false;

	// The sidebar context is only readable BELOW the Provider, and the footer
	// toggle + the sheet dismissal both need it. The layout renders this next
	// to the Inset.
	const sidebar = Sidebar.useSidebar();

	// Navigation dismisses the sheet (today's contract — and no focus
	// ping-pong: setOpenMobile does not fire the sheet's onOpenChange).
	$effect(() => {
		void page.url.pathname;
		sidebar.setOpenMobile(false);
	});

	// The longest matching RAIL target is the active row: Vault's railHref is
	// `/configs`, so it stays lit on `/configs/vault` and `/configs/compare`
	// without a second slot (the palette-only rows never render here). With
	// the old `href`, `/configs/vault` would light no row on the rail.
	const activeHref = $derived.by(() => {
		const p = page.url.pathname;
		let best = '';
		for (const g of groups)
			for (const it of g.items) {
				const href = it.railHref ?? it.href;
				const hit = href === '/' ? p === '/' : p === href || p.startsWith(href + '/');
				if (hit && href.length > best.length) best = href;
			}
		return best;
	});

	// Rail E's anatomy (DESIGN-PORTAL §4.1): Home is an unlabeled door at the
	// top, Admin is the last group and pins above the footer, everything
	// between keeps the destination table's order (Content, Tools, Control
	// plane). No rail group ever renders an empty label.
	const homeGroup = $derived(groups.find((g) => g.label === 'Home'));
	const adminGroup = $derived(groups.find((g) => g.label === 'Admin'));
	const mainGroups = $derived(groups.filter((g) => g !== homeGroup && g !== adminGroup));

	// One slot shape in both states: 8px radius, 44px hit. Collapsed it is a
	// 44px square (56 rail - 6 each side); expanded it fills the 216px content
	// column. The active state is the neutral `bg/active` wash with an ink
	// icon — no destination hue stripe, no hue icon (DESIGN-PORTAL §4.2).
	const rowClass =
		'h-11 gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-[width,height,padding,background-color,color] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! [&_svg]:size-[19px]! hover:bg-accent/60 hover:text-foreground data-active:bg-accent data-active:text-foreground';
</script>

{#snippet navRow(item: Destination)}
	{@const href = item.railHref ?? item.href}
	{@const current = activeHref === href}
	<Sidebar.MenuItem>
		<!-- The anchor IS the menu button (child snippet): it receives the
		     block's data-active + the tooltip trigger. The built-in tooltip
		     names the row in the collapsed rail, on hover AND focus; the
		     aria-label keeps it named without pointing. -->
		<Sidebar.MenuButton isActive={current} tooltipContent={item.label} class={rowClass}>
			{#snippet child({ props })}
				<a {...props} {href} aria-label={item.label} aria-current={current ? 'page' : undefined}>
					<item.icon class="size-[19px] shrink-0" aria-hidden="true" />
					<span class="truncate group-data-[collapsible=icon]:hidden">{item.label}</span>
				</a>
			{/snippet}
		</Sidebar.MenuButton>
	</Sidebar.MenuItem>
{/snippet}

{#snippet groupBody(group: DestinationGroup)}
	<Sidebar.Menu class="gap-1">
		{#each group.items as item (item.href)}
			{@render navRow(item)}
		{/each}
	</Sidebar.Menu>
{/snippet}

{#snippet groupLabel(label: string)}
	<Sidebar.GroupLabel
		class="px-2 text-[11px] font-medium tracking-widest text-muted-foreground uppercase group-data-[collapsible=icon]:hidden"
	>
		{label}
	</Sidebar.GroupLabel>
{/snippet}

<!-- Mobile-sheet chrome only (the sheet renders below lg by IsMobile):
     today's drawer paddings, verbatim — safe-area insets included. The
     pl-[max()] overrides px-4's left, as the inline style did before; the
     bottom band follows the BOTTOM inset (the sheet is full-height, so its
     last row would otherwise sit under the home indicator), and the top
     band adds the top inset to the designed 16px. -->
<Sidebar.Root
	side="left"
	variant="sidebar"
	collapsible="icon"
	onOpenChange={(open) => {
		if (!open) userDismissed = true;
	}}
	onCloseAutoFocus={(event) => {
		if (!userDismissed) return;
		userDismissed = false;
		// Bits UI would restore focus to whatever held it before the sheet
		// opened (body after Ctrl+B); the dock's More trigger is the door.
		// preventDefault stops that restore, and the microtask lands the
		// focus after the sheet's teardown.
		event.preventDefault();
		queueMicrotask(() => onMobileClose?.());
	}}
	class="max-lg:max-w-[80vw] max-lg:px-4 max-lg:pt-[calc(1rem+env(safe-area-inset-top))] max-lg:pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-lg:pl-[max(1rem,env(safe-area-inset-left))]"
>
	<!-- Brand, then Compose. The plus sits 12px below the wordmark and 12px
	     above Home (the Home group's pt-3). Compose is an action, never an
	     active rail door. -->
	<Sidebar.Header
		class="flex flex-col items-start gap-3 p-0 px-3 pt-4 pb-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-1.5"
	>
		<a
			href="/"
			class="font-brand text-[28px] leading-[34px] font-semibold tracking-tight"
			aria-label="mellon dashboard"
		>
			<span class="group-data-[collapsible=icon]:hidden"
				>mellon<span class="text-brand">;</span></span
			>
			<span class="hidden group-data-[collapsible=icon]:inline"
				>m<span class="text-brand">;</span></span
			>
		</a>
		{#if canCompose}
			<a
				href="/posts/new"
				aria-label="New post"
				title="New post"
				class="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-primary-foreground transition-colors group-data-[collapsible=icon]:h-11 hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar focus-visible:outline-none"
			>
				<Plus class="size-4 shrink-0" aria-hidden="true" />
				<span class="group-data-[collapsible=icon]:hidden">New post</span>
			</a>
		{/if}
	</Sidebar.Header>

	<!-- A short viewport (1024×560) is shorter than the rail's doors: the
	     content box keeps vertical scrolling in icon mode instead of the
	     block's `overflow-hidden`, so Vault/Users stay reachable. The header
	     and footer stay pinned. -->
	<Sidebar.Content>
		{#if homeGroup}
			<Sidebar.Group class="p-0 px-3 pt-3 group-data-[collapsible=icon]:px-1.5">
				{@render groupBody(homeGroup)}
			</Sidebar.Group>
		{/if}

		{#each mainGroups as group, i (group.label)}
			<!-- Hairlines separate Content, Tools and Control plane; Home is
			     the unlabeled first door and Admin sits below, so neither
			     takes a rule. -->
			{#if homeGroup || i > 0}
				<!-- h-px is explicit: the vendored separator's data-horizontal
				     variant does not compile in this Tailwind pipeline, so the
				     default rule rendered zero-height. -->
				<Sidebar.Separator class="mx-3 my-2 h-px bg-border group-data-[collapsible=icon]:mx-2" />
			{/if}
			<Sidebar.Group
				class="p-0 px-3 pt-1 group-data-[collapsible=icon]:px-1.5 group-data-[collapsible=icon]:pt-0"
			>
				{@render groupLabel(group.label)}
				{@render groupBody(group)}
			</Sidebar.Group>
		{/each}

		{#if adminGroup}
			<!-- Users is the last nav group above the footer (DESIGN-PORTAL
			     §4.1), pinned there so the rail does not leave it floating in
			     the middle of a tall column. -->
			<Sidebar.Group
				class="mt-auto p-0 px-3 pt-4 group-data-[collapsible=icon]:px-1.5 group-data-[collapsible=icon]:pt-4"
			>
				{@render groupLabel(adminGroup.label)}
				{@render groupBody(adminGroup)}
			</Sidebar.Group>
		{/if}
	</Sidebar.Content>

	<Sidebar.Footer class="p-0 px-3 pb-4 group-data-[collapsible=icon]:px-1.5">
		<Sidebar.Menu>
			<Sidebar.MenuItem>
				<!-- The one collapse toggle: panel-left-close + "Collapse" when
				     expanded, panel-left-open when collapsed (with the tooltip
				     and aria-label naming it). Persistence rides the Provider's
				     onOpenChange → navRail. -->
				<Sidebar.MenuButton
					onclick={() => sidebar.toggle()}
					tooltipContent="Expand sidebar"
					data-rail-toggle
					aria-label={sidebar.state === 'collapsed' && !sidebar.isMobile
						? 'Expand sidebar'
						: 'Collapse'}
					class="h-11 gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-[width,height,padding,background-color,color] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! hover:bg-accent/60 hover:text-foreground [&_svg]:size-[19px]!"
				>
					<PanelLeftClose
						class="size-[19px] shrink-0 group-data-[collapsible=icon]:hidden"
						aria-hidden="true"
					/>
					<PanelLeftOpen
						class="hidden size-[19px] shrink-0 group-data-[collapsible=icon]:block"
						aria-hidden="true"
					/>
					<span class="group-data-[collapsible=icon]:hidden">Collapse</span>
				</Sidebar.MenuButton>
			</Sidebar.MenuItem>
		</Sidebar.Menu>
	</Sidebar.Footer>

	<!-- PRE-PAINT (review rounds 2–3): SSR cannot know localStorage, so the
	     server always ships the collapsed default. This inline script runs
	     while THAT sidebar markup is being parsed — before first paint — and
	     stamps the stored state onto the block's own attributes, so the
	     expanded rail paints its real 240px width, labels and Compose button
	     immediately. It also renames the footer toggle: its SSR aria-label is
	     "Expand sidebar" (the collapsed action), which would be wrong once
	     the rail is visually expanded — the visible "Collapse" text would
	     disagree with the name a screen reader hears. The data-rail-toggle
	     hook is stable; the normal Svelte expression stays authoritative
	     after hydration. Hydration reads the same key in the Rail
	     constructor (before the mount effect), so Svelte arrives at the same
	     state and later toggles never fight this stamp. No duplicated CSS. -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- static script, no interpolated values -->
	{@html `<script>try{var s=document.currentScript,r=s&&s.closest('[data-slot="sidebar"]');if(r&&localStorage.getItem("mellon.rail.nav")==="0"){r.setAttribute("data-state","expanded");r.setAttribute("data-collapsible","");var t=r.querySelector("[data-rail-toggle]");if(t)t.setAttribute("aria-label","Collapse")}}catch{/* storage blocked: keep the SSR collapsed rail */}</script>`}
</Sidebar.Root>
