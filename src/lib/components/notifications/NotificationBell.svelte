<script lang="ts">
	import { Bell } from 'lucide-svelte';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import NotificationPanel from './NotificationPanel.svelte';

	/**
	 * The topbar bell (the notifications round): the badge is the LAYOUT's
	 * unread count (server-pulled on navigation, fail-soft at 0 there);
	 * in-session reads move it optimistically. The panel itself is
	 * PULL-ON-OPEN — mounted per open, so every open is a fresh page.
	 * Frame grammar (07 Notifications): the door carries the amber presence
	 * dot, not the count — the count lives in the accessible name and in the
	 * panel's sub line, where there is room to read it.
	 */
	interface Props {
		count: number;
	}

	let { count: serverCount }: Props = $props();

	// In-session reads move the dot optimistically; the layout's next
	// navigation load is lumen's truth and RESETS the adjustment. The
	// server render starts from the count, so the dot is in the first
	// paint (no hydration flash).
	let readInSession = $state(0);
	const unread = $derived(Math.max(0, serverCount - readInSession));
	$effect(() => {
		void serverCount;
		readInSession = 0;
	});

	let open = $state(false);
	// 0 hides the dot; the count above 99 still rides the accessible name.
	const hasUnread = $derived(unread > 0);
</script>

<Popover.Root bind:open>
	<Popover.Trigger
		aria-label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'}
		class="relative flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-lg:touch-target"
	>
		<Bell class="size-4" aria-hidden="true" />
		{#if hasUnread}
			<span
				aria-hidden="true"
				data-slot="notification-badge"
				class="absolute top-1 right-1 size-[7px] rounded-[4px] bg-accent-amber ring-2 ring-card"
			></span>
		{/if}
	</Popover.Trigger>

	<Popover.Content
		side="bottom"
		align="end"
		class="w-[380px] max-w-[calc(100vw-1rem)] gap-0 overflow-hidden rounded-xl border border-border bg-card p-0 ring-0"
	>
		{#if open}
			<NotificationPanel
				{unread}
				onRead={() => (readInSession += 1)}
				onAllRead={() => (readInSession = serverCount)}
				onClose={() => (open = false)}
			/>
		{/if}
	</Popover.Content>
</Popover.Root>
