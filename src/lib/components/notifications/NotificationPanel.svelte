<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { BellOff, X } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { NotificationItem } from '#lib/api/types.ts';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Skeleton } from '#lib/components/ui/skeleton/index.js';
	import { isSameOriginPath, renderNotificationBody } from '#lib/notifications/render.ts';
	import { relativeTime } from '#lib/notifications/time.ts';

	/**
	 * The bell's panel: PULL-ON-OPEN only (no polling, no timers). Mounting
	 * the panel IS the refresh trigger — each open fetches a fresh page.
	 * Lumen's copy is rendered as-is (ghost-field); bodies pass through the
	 * shared sanitizer; click-through accepts same-origin paths only.
	 * Frame anatomy (07 Notifications): the 15px head with the X door, the
	 * unread count and Mark-all-read on the sub line, 12px titles with the
	 * amber unread dot, and the quiet muted foot.
	 */
	interface Props {
		/** The bell's current unread count — gates the "mark all" action. */
		unread: number;
		/** One row became read: the bell decrements its badge. */
		onRead: () => void;
		onAllRead: () => void;
		/** The bell owns the popover; close it after a click-through. */
		onClose: () => void;
	}

	let { unread, onRead, onAllRead, onClose }: Props = $props();

	/** A wire row plus its sanitized body, computed once per fetch. */
	interface Row extends NotificationItem {
		html: string;
	}

	let items = $state<Row[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let markingAll = $state(false);
	// Stale-response guard: a retry (or a reopen) must not let an older
	// request overwrite the newer list.
	let generation = 0;

	async function load() {
		const gen = ++generation;
		loading = true;
		loadError = null;
		try {
			const page = await client.notifications({ limit: 20 });
			if (gen !== generation) return;
			items = page.items.map((item) => ({ ...item, html: renderNotificationBody(item.body) }));
		} catch (e) {
			if (gen !== generation) return;
			// Quiet inline failure — an admin-plane outage never becomes a
			// thrown page. errorText keeps lumen's copy verbatim.
			loadError = errorText(e);
		} finally {
			if (gen === generation) loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	async function markReadAndGo(item: Row) {
		if (item.readAt === null) {
			item.readAt = new Date().toISOString();
			onRead();
		}
		// Best-effort: the row is the user's intent. A failed mark is logged
		// quietly and MUST NOT trap the click-through.
		try {
			await client.notificationMarkRead(item.id);
		} catch {
			/* quiet degradation: the next layout load re-reads lumen's truth */
		}
		const target = typeof item.payload?.url === 'string' ? item.payload.url : null;
		// Same-origin paths only — a notification must never point the
		// portal somewhere its bearer does not belong.
		if (target !== null && isSameOriginPath(target)) {
			onClose();
			await goto(target);
		}
	}

	async function markAll() {
		if (markingAll || unread === 0) return;
		markingAll = true;
		actionError = null;
		const now = new Date().toISOString();
		for (const item of items) item.readAt ??= now;
		// Optimistic, per the brief: the visible rows and the badge move now;
		// the call is best-effort and a failure is surfaced quietly below.
		onAllRead();
		try {
			await client.notificationsMarkAllRead();
		} catch (e) {
			actionError = errorText(e);
		} finally {
			markingAll = false;
		}
	}

	function onRowClick(e: MouseEvent, item: Row) {
		// The body's inline links are their own destinations — let SvelteKit
		// route them instead of double-navigating through payload.url.
		if ((e.target as HTMLElement).closest('a')) return;
		void markReadAndGo(item);
	}

	function onRowKey(e: KeyboardEvent, item: Row) {
		if (e.target !== e.currentTarget) return; // a nested link owns its keys
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			void markReadAndGo(item);
		}
	}
</script>

<div class="flex max-h-[min(75vh,32rem)] flex-col">
	<div class="flex shrink-0 items-center justify-between gap-3 px-3.5 pt-3.5 pb-2">
		<h2 class="text-[15px] leading-5 font-semibold text-foreground">Notifications</h2>
		<Popover.Close
			class="grid size-6.5 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
		>
			<X class="size-3.5" aria-hidden="true" />
			<span class="sr-only">Close notifications</span>
		</Popover.Close>
	</div>
	<div class="flex shrink-0 items-center justify-between gap-3 px-3.5 pb-2.5">
		<p class="text-[11px] leading-4 text-muted-foreground">{unread} unread</p>
		<button
			type="button"
			data-slot="mark-all-read"
			class="rounded-sm text-[11px] leading-4 font-medium text-foreground transition-colors hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
			disabled={unread === 0 || loading || markingAll}
			onclick={() => void markAll()}
		>
			Mark all read
		</button>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border">
		{#if loading}
			<div
				class="space-y-4 p-3.5"
				role="status"
				aria-busy="true"
				aria-label="Loading notifications"
			>
				{#each [0, 1, 2] as i (i)}
					<div class="space-y-2">
						<Skeleton class="h-3 w-2/3" />
						<Skeleton class="h-3 w-full" />
					</div>
				{/each}
			</div>
		{:else if loadError}
			<div class="space-y-2 p-3.5">
				<p class="text-[13px] text-muted-foreground">couldn't load notifications</p>
				<p class="font-mono text-[11px] break-words text-muted-foreground">{loadError}</p>
				<Button type="button" variant="quiet" class="mt-1 px-2.5 py-1" onclick={() => void load()}>
					Try again
				</Button>
			</div>
		{:else if items.length === 0}
			<div class="flex flex-col items-center gap-2 p-3.5 py-10 text-center text-muted-foreground">
				<BellOff class="size-5" aria-hidden="true" />
				<p class="text-[13px]">You're all caught up.</p>
			</div>
		{:else}
			<ul aria-label="Notifications">
				{#each items as item (item.id)}
					{@const target = typeof item.payload?.url === 'string' ? item.payload.url : null}
					{@const opens = target !== null && isSameOriginPath(target)}
					{@const rowUnread = item.readAt === null}
					<li class="border-b border-border last:border-b-0">
						<!-- A row is a button-shaped target (the house clickable-row
						     pattern): Enter/Space mirror the click; nested body links
						     keep their own navigation. The popover owns Esc/outside.
						     The amber dot is the unread mark — the only unread wash
						     is the dot itself, per the frame. -->
						<div
							role="button"
							tabindex="0"
							data-slot="notification-row"
							data-unread={rowUnread ? 'true' : undefined}
							class="flex cursor-pointer items-start gap-2.5 px-3.5 py-3 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-inset"
							onclick={(e) => onRowClick(e, item)}
							onkeydown={(e) => onRowKey(e, item)}
						>
							<span
								aria-hidden="true"
								class="mt-[5px] size-1.5 shrink-0 rounded-full {rowUnread
									? 'bg-accent-amber'
									: 'bg-transparent'}"
							></span>
							<div class="min-w-0 flex-1">
								<div class="flex items-baseline justify-between gap-3">
									<p
										class="truncate text-xs text-foreground {rowUnread
											? 'font-semibold'
											: 'font-medium'}"
									>
										{item.title}
									</p>
									<time
										datetime={item.createdAt}
										class="shrink-0 font-mono text-[10px] leading-4 text-muted-foreground"
									>
										{relativeTime(item.createdAt)}
									</time>
								</div>
								{#if item.html}
									<div
										class="notification-body mt-[3px] text-[11px] leading-[15px] break-words text-muted-foreground [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2 [&_b]:font-semibold [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono"
									>
										<!-- eslint-disable-next-line svelte/no-at-html-tags -- item.html IS sanitized output of renderNotificationBody (DOMPurify + lumen's inline allowlist; href/style re-scoped), never raw wire HTML -->
										{@html item.html}
									</div>
								{/if}
								{#if item.app}
									<p class="mt-[3px] text-[10px] leading-4 text-muted-foreground">{item.app}</p>
								{/if}
								{#if opens}
									<span class="sr-only">opens {target}</span>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if actionError}
		<p
			class="shrink-0 border-t border-border px-3.5 py-2 text-[10px] leading-4 break-words text-muted-foreground"
			role="status"
		>
			mark all read failed — {actionError}
		</p>
	{/if}
	{#if !loading && !loadError && items.length > 0}
		<!-- The frame's quiet foot: the surface's rule on the left, the row
		     count on the right — both real, nothing invented. -->
		<div
			class="flex shrink-0 items-center justify-between gap-3 bg-muted px-3.5 py-2.5"
			data-slot="notification-foot"
		>
			<p class="text-[10px] leading-4 text-muted-foreground">
				Newest first. Opening a row marks it read.
			</p>
			<p class="shrink-0 font-mono text-[10px] leading-4 text-muted-foreground">
				{items.length} recent
			</p>
		</div>
	{/if}
</div>
