<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { ArrowUpRight, Check, Copy, KeyRound, Plus, Trash2, Users } from 'lucide-svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import DeleteDialog from '#lib/components/DeleteDialog.svelte';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import DataTable, { type ContentColumn } from '#lib/components/content/data-table.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import { client } from '#lib/api/client.ts';
	import type { AdminUserRow } from '#lib/api/types.ts';
	import type { ActionData, PageData } from './$types';

	interface Props {
		data: PageData;
		form: ActionData;
	}

	let { data, form }: Props = $props();

	// The users page is QUIET on purpose (owner call 2026-11-24): the table
	// reads username · scopes · state · since · Manage, and every lifecycle
	// verb lives in the PER-USER drawer — one user at a time, the list
	// visible behind it. Scope VOCABULARY management is the dedicated
	// settings/scopes section, not this page.
	let createOpen = $state(false);
	let manageTarget = $state<string | null>(null);
	let deleteTarget = $state<string | null>(null);
	const manageUser = $derived(data.users.find((u) => u.username === manageTarget) ?? null);
	const manageState = $derived(manageUser ? stateOf(manageUser) : null);

	// Focus ownership: both sheets open from a control that stays mounted, so
	// closing returns the caret to the thing that opened it (§6.5). The
	// empty-state door is a second create origin; the header door is the
	// fallback once the first row retires the empty state.
	let newUserEl = $state<HTMLElement | null>(null);
	let createOrigin = $state<HTMLElement | null>(null);
	let manageOrigin = $state<HTMLElement | null>(null);
	function focusCreateOrigin() {
		const target = createOrigin?.isConnected ? createOrigin : newUserEl;
		void tick().then(() => target?.focus());
	}

	// the grant: the picker IS the grant (roles are gone — the spine ruling)
	let newScopes = $state<string[]>(['content:manage']);
	// The manage drawer edits a local copy of the grant; every server answer
	// refreshes data and the effect re-seeds from lumen's truth.
	let manageScopes = $state<string[]>([]);
	$effect(() => {
		if (manageUser) manageScopes = [...manageUser.scopes];
	});

	// Errors belong to the dialog that submitted them: the form prop outlives
	// the action, so a create error must not surface in a later manage drawer
	// (and a reset error must die when the drawer closes).
	let createSubmitted = $state(false);
	let manageAction = $state<string | null>(null);

	// The one-time truth: temps exist in THIS render only. A create makes a
	// dialog; a reset reveals inside the drawer that issued it, and closing
	// the drawer consumes the reveal.
	const createdUser = $derived(form?.created ?? null);
	let resetReveal = $state<{ username: string; tempPassword: string } | null>(null);
	let resetShown = $state<string | null>(null);
	$effect(() => {
		const username = form?.resetFor;
		const tempPassword = form?.tempPassword;
		if (!username || !tempPassword) return;
		const key = `${username}:${tempPassword}`;
		if (resetShown !== key) {
			resetShown = key;
			resetReveal = { username, tempPassword };
		}
	});

	let createdOpen = $state(false);
	let createdShown = $state<string | null>(null);
	$effect(() => {
		const created = form?.created;
		if (!created) return;
		const key = `${created.username}:${created.tempPassword}`;
		if (createdShown !== key) {
			createdShown = key;
			createdOpen = true;
		}
	});

	let copied = $state<string | null>(null);
	let copyFailed = $state<string | null>(null);
	async function copyPassword(password: string, key: string) {
		copied = null;
		copyFailed = null;
		try {
			await navigator.clipboard.writeText(password);
			copied = key;
		} catch {
			copyFailed = key;
		}
	}
	$effect(() => {
		// a new temp (reset or create) retires the old copy confirmation
		void form?.tempPassword;
		copied = null;
		copyFailed = null;
	});

	// ── table grammar ────────────────────────────────────────────────────────
	const columns: ContentColumn[] = [
		{ key: 'username', label: 'Username', grow: true },
		{ key: 'scopes', label: 'Scopes', width: '120px', hideOnMobile: true },
		{ key: 'state', label: 'State', width: '140px' },
		{ key: 'since', label: 'Since', width: '130px', hideOnMobile: true },
		{ key: 'manage', label: 'Manage', width: '96px', align: 'right' }
	];

	const dateFmt = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
	function fmtDate(iso: string) {
		if (!iso) return 'No date';
		const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
		return Number.isNaN(date.getTime()) ? 'No date' : dateFmt.format(date);
	}

	function initial(user: AdminUserRow) {
		return (user.name?.trim() || user.username).slice(0, 1).toUpperCase();
	}

	type UserState = {
		label: string;
		tone: 'positive' | 'attention' | 'neutral';
		className: string;
	};
	function stateOf(user: AdminUserRow): UserState {
		if (user.disabled) return { label: 'Disabled', tone: 'neutral', className: 'text-danger' };
		if (user.mustChange) return { label: 'Temp password', tone: 'attention', className: '' };
		return { label: 'Active', tone: 'positive', className: '' };
	}

	function scopeLabel(user: AdminUserRow) {
		return `${user.scopes.length} ${user.scopes.length === 1 ? 'scope' : 'scopes'}`;
	}

	function openManage(username: string, event: MouseEvent) {
		manageOrigin = event.currentTarget as HTMLElement;
		manageAction = null;
		manageTarget = username;
	}

	async function openCreatedUser() {
		const username = createdUser?.username;
		createdOpen = false;
		if (!username) return;
		await tick();
		manageOrigin =
			document.querySelector<HTMLElement>(`[data-manage-user="${username}"]`) ?? newUserEl;
		manageAction = null;
		manageTarget = username;
	}

	async function deleteManagedUser() {
		const username = deleteTarget;
		if (!username) return;
		const origin = manageOrigin;
		// the browser client relays to lumen (the RBAC guards' 400/409 copies
		// land in the dialog's inline failure — verbatim)
		await client.deleteUser(username);
		await invalidateAll();
		// The deleted row takes the Manage control with it. Clear the target
		// so a later account with the same handle cannot auto-open the drawer,
		// then land focus on the origin when it survived, else the page door.
		if (manageTarget === username) manageTarget = null;
		await tick();
		setTimeout(() => {
			if (origin?.isConnected) origin.focus();
			else newUserEl?.focus();
		}, 0);
	}
</script>

<svelte:head>
	<title>Users · mellon</title>
</svelte:head>

<section class="flex flex-col gap-5">
	<Dialog.Root
		bind:open={createOpen}
		onOpenChange={(open) => {
			createSubmitted = false;
			if (!open) focusCreateOrigin();
		}}
	>
		<PageHeader
			title="Users"
			subtitle={`${data.users.length} ${data.users.length === 1 ? 'account' : 'accounts'} · scopes are checked on every request.`}
		>
			{#snippet actions()}
				<!-- the door sits above the table, on the title line -->
				<Dialog.Trigger
					bind:ref={newUserEl}
					onclick={() => (createOrigin = newUserEl)}
					class="flex h-9 shrink-0 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-medium whitespace-nowrap text-background transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
				>
					New user
				</Dialog.Trigger>
			{/snippet}
		</PageHeader>

		<div
			class="flex flex-col gap-1.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-4"
		>
			<p>Scopes are lumen's truth; the portal renders them as affordances.</p>
			<a
				href="/settings/scopes"
				class="inline-flex w-fit shrink-0 items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
			>
				Open the scope catalog
				<ArrowUpRight class="size-3.5" aria-hidden="true" />
			</a>
		</div>

		<!-- Closes on SUCCESS: the one-time temp-password dialog below is what
		     the user reads next; a failed submit keeps the dialog open with the
		     error inline. bits-ui autofocuses the username field. -->
		<Dialog.Content class="gap-0 overflow-hidden p-0 sm:max-w-[512px]">
			<Dialog.Header class="gap-1 px-5 pt-5 pb-4">
				<Dialog.Title class="text-xl font-semibold tracking-tight">New user</Dialog.Title>
				<Dialog.Description class="text-xs leading-relaxed text-muted-foreground">
					A username and the scopes lumen will check.
				</Dialog.Description>
			</Dialog.Header>
			<form
				method="POST"
				action="?/create"
				class="flex flex-col"
				onsubmit={() => (createSubmitted = true)}
				use:enhance={() => {
					// close on SUCCESS only — a failed submit keeps the dialog open
					// with the error inline; the one-time dialog lives on the page
					return async ({ update, result }) => {
						await update();
						if (result.type === 'success') {
							createOpen = false;
							newScopes = ['content:manage'];
						}
					};
				}}
			>
				<div class="flex flex-col gap-4 px-5 pb-4">
					<label class="flex flex-col gap-1.5">
						<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
							>Username</span
						>
						<Input
							type="text"
							name="username"
							required
							autofocus
							pattern={'^[a-z0-9][a-z0-9.\\-_]{1,31}$'}
							title="lowercase letters, digits, dot, dash, underscore · 2 to 32 chars"
							class="h-11"
						/>
					</label>

					<!-- the grant: one checkbox per catalog scope — the picker IS the
					     grant (roles are gone, the spine ruling) -->
					<fieldset class="flex min-w-0 flex-col gap-1.5">
						<legend
							class="flex w-full items-baseline justify-between gap-3 text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
						>
							<span>Scopes</span>
							<span class="text-[10px] font-normal tracking-normal normal-case"
								>the picker is the exact grant</span
							>
						</legend>
						<div
							class="flex max-h-[min(320px,38svh)] flex-col gap-0.5 overflow-y-auto rounded-lg bg-muted/60 p-1.5"
						>
							{#each data.catalog as c (c.scope)}
								<label
									class="touch-target grid min-h-11 grid-cols-[auto_minmax(0,max-content)_minmax(0,1fr)] items-start gap-x-3 rounded-md px-2 py-1.5 transition-colors hover:bg-muted max-sm:grid-cols-[auto_minmax(0,1fr)]"
								>
									<input
										type="checkbox"
										name="scopes"
										value={c.scope}
										bind:group={newScopes}
										class="mt-1 size-4 accent-brand"
									/>
									<span
										class="min-w-0 font-mono text-xs break-words text-foreground"
										title={c.scope}>{c.scope}</span
									>
									<span
										class="min-w-0 text-[11px] leading-relaxed break-words text-muted-foreground max-sm:col-start-2"
										title={c.description}
									>
										{c.description}
									</span>
								</label>
							{/each}
						</div>
					</fieldset>

					<div
						class="flex items-start gap-2 rounded-md bg-muted px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground"
					>
						<KeyRound class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
						<span>
							lumen mints a one-time temporary password after create. It is shown once, then never
							again.
						</span>
					</div>
					{#if form?.error && createSubmitted}
						<p class="text-xs leading-relaxed text-danger" role="alert">{form.error}</p>
					{/if}
				</div>
				<div
					class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4"
				>
					<span class="text-[11px] text-muted-foreground">new accounts start active</span>
					<div class="flex items-center gap-2">
						<Dialog.Close
							class="h-9 rounded-lg border border-border bg-card px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
						>
							Cancel
						</Dialog.Close>
						<Button
							type="submit"
							variant="primary"
							class="h-9 rounded-md bg-foreground text-background hover:bg-foreground/90"
						>
							Create user
						</Button>
					</div>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Root>

	<!-- overflow-hidden clips the shared card's square-bg header band to the
	     card's radius: without it the header surface paints past the rounded
	     top corners (DESIGN-PORTAL §6.4 card grammar). Local wrapper, not a
	     shared-component edit. -->
	<div class="min-w-0 overflow-hidden rounded-lg">
		<DataTable
			{columns}
			rows={data.users}
			rowKey={(user) => user.username}
			label="Users"
			rowClass={(user) =>
				`lg:h-14 ${manageTarget === user.username ? 'bg-accent hover:bg-accent focus-within:bg-accent' : ''}`}
		>
			{#snippet cell(user: AdminUserRow, column: ContentColumn)}
				{#if column.key === 'username'}
					{@const named = user.name && user.name !== user.username}
					<div class="flex min-w-0 items-center gap-3">
						<span
							class="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-medium text-foreground uppercase"
							aria-hidden="true">{initial(user)}</span
						>
						<span class="flex min-w-0 flex-col">
							<span class="block truncate text-foreground">{user.username}</span>
							<!-- ONE secondary line so every desktop row is the same two-line
							     height; phones fold the scope count into that line (their
							     Scopes column is hidden) and keep the record's email to the
							     drawer. -->
							<span
								class="flex min-w-0 items-baseline gap-1.5 text-xs leading-4 text-muted-foreground"
							>
								{#if named}
									<span class="min-w-0 truncate">{user.name}</span>
								{/if}
								{#if user.email}
									<!-- the dot rides the email group so <=lg hides both
									     (the mobile span supplies its own single separator) -->
									<span class="flex min-w-0 items-baseline gap-1.5 max-lg:hidden">
										{#if named}
											<span class="shrink-0" aria-hidden="true">·</span>
										{/if}
										<span class="min-w-0 truncate font-mono text-[10px] text-muted-foreground/70"
											>{user.email}</span
										>
									</span>
								{/if}
								<span class="shrink-0 text-[11px] lg:hidden">
									{named ? '· ' : ''}{scopeLabel(user)}
								</span>
							</span>
						</span>
					</div>
				{:else if column.key === 'scopes'}
					<span class="text-xs text-muted-foreground">{scopeLabel(user)}</span>
				{:else if column.key === 'state'}
					{@const state = stateOf(user)}
					<StatusBadge
						label={state.label}
						tone={state.tone}
						variant="plain"
						class={state.className}
					/>
				{:else if column.key === 'since'}
					<time
						datetime={user.createdAt}
						class="font-mono text-xs text-muted-foreground tabular-nums"
						>{fmtDate(user.createdAt)}</time
					>
				{:else if column.key === 'manage'}
					<Button
						type="button"
						variant="quiet"
						class="touch-target py-1.5"
						data-manage-user={user.username}
						onclick={(event) => openManage(user.username, event)}
					>
						Manage<span class="sr-only"> {user.username}</span>
					</Button>
				{/if}
			{/snippet}

			{#snippet empty()}
				<EmptyState
					icon={Users}
					title="No users yet"
					description="The roster comes from lumen. Create the first account to grant access."
				>
					{#snippet action()}
						<Button
							variant="primary"
							onclick={(event) => {
								createOrigin = event.currentTarget as HTMLElement;
								createOpen = true;
							}}>New user</Button
						>
					{/snippet}
				</EmptyState>
			{/snippet}
		</DataTable>
	</div>

	{#if manageTarget && manageUser}
		<Dialog.Root
			open={manageTarget !== null}
			onOpenChange={(open) => {
				if (!open) {
					manageTarget = null;
					manageAction = null;
					resetReveal = null;
					const origin = manageOrigin;
					void tick().then(() => origin?.focus());
				}
			}}
		>
			<Dialog.Content
				class="flex max-h-[85svh] w-full flex-col gap-0 overflow-hidden p-0 max-lg:top-auto max-lg:right-0 max-lg:bottom-0 max-lg:left-0 max-lg:mx-0 max-lg:my-0 max-lg:max-w-none max-lg:rounded-t-2xl max-lg:rounded-b-none lg:top-0 lg:right-0 lg:bottom-0 lg:left-auto lg:my-0 lg:h-full lg:max-h-none lg:w-[480px] lg:max-w-none lg:rounded-none lg:border-l lg:border-border"
			>
				<Dialog.Header class="shrink-0 gap-1 border-b border-border px-5 py-4 pr-14">
					<div class="flex min-w-0 items-center gap-3">
						<span
							class="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm font-medium text-foreground uppercase"
							aria-hidden="true">{initial(manageUser)}</span
						>
						<div class="min-w-0">
							<Dialog.Title class="truncate text-xl font-semibold tracking-tight">
								{manageUser.username}
							</Dialog.Title>
							<Dialog.Description class="truncate font-mono text-[10px] text-muted-foreground">
								{#if manageUser.email}{manageUser.email} ·
								{/if}joined {fmtDate(manageUser.createdAt)}
							</Dialog.Description>
						</div>
					</div>
				</Dialog.Header>

				<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
					{#if form?.manageError}
						<p class="text-xs leading-relaxed text-danger" role="alert">{form.manageError}</p>
					{/if}
					{#if form?.error && (manageAction === 'reset' || manageAction === 'scopes')}
						<p class="text-xs leading-relaxed text-danger" role="alert">{form.error}</p>
					{/if}
					{#if form?.deleteError}
						<p class="text-xs leading-relaxed text-danger" role="alert">{form.deleteError}</p>
					{/if}
					{#if form?.revoked?.username === manageUser.username}
						<p class="text-xs leading-relaxed text-brand" role="status">
							{manageUser.username}'s sessions revoked · they sign in again.
						</p>
					{/if}
					{#if form?.forced === manageUser.username}
						<p class="text-xs leading-relaxed text-brand" role="status">
							{manageUser.username} must complete a password change on next use.
						</p>
					{/if}
					{#if form?.disabled?.username === manageUser.username}
						<p class="text-xs leading-relaxed text-brand" role="status">
							{manageUser.username} is disabled; their sessions end on the next request.
						</p>
					{/if}
					{#if form?.enabled?.username === manageUser.username}
						<p class="text-xs leading-relaxed text-brand" role="status">
							{manageUser.username} can sign in again.
						</p>
					{/if}
					{#if form?.scopesSet?.username === manageUser.username}
						<p class="text-xs leading-relaxed text-brand" role="status">
							Scopes saved. Other sessions end on their next request.
						</p>
					{/if}

					<!-- SCOPES: the assignment REPLACES the set and bumps
					     token_version — the user's other sessions die (the copy says
					     what they lose) -->
					<form
						id="manage-scopes"
						method="POST"
						action="?/scopes"
						class="flex flex-col gap-2"
						onsubmit={() => (manageAction = 'scopes')}
						use:enhance
					>
						<input type="hidden" name="username" value={manageUser.username} />
						<fieldset class="flex flex-col gap-2">
							<legend
								class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
							>
								Scopes: the exact grant
							</legend>
							<div class="flex flex-wrap gap-1.5">
								{#each data.catalog as c (c.scope)}
									<label class="touch-target inline-flex" title={c.description}>
										<input
											type="checkbox"
											name="scopes"
											value={c.scope}
											bind:group={manageScopes}
											class="peer sr-only"
										/>
										<span
											class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 font-mono text-[11px] text-muted-foreground transition-colors peer-checked:border-brand/40 peer-checked:bg-accent-subtle peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-brand/50 peer-focus-visible:outline-none"
										>
											{#if manageScopes.includes(c.scope)}
												<Check class="size-3.5 text-brand" aria-hidden="true" />
											{:else}
												<Plus class="size-3.5" aria-hidden="true" />
											{/if}
											{c.scope}
										</span>
									</label>
								{/each}
							</div>
							<p class="text-[11px] leading-relaxed text-muted-foreground">
								changes apply on the next request; lumen enforces, the portal renders.
							</p>
						</fieldset>
					</form>

					<!-- The manage drawer reads real fields only: lumen's row carries no
					     role, last-login or session-count columns, so none are invented. -->
					<div class="flex flex-col gap-2 border-t border-border pt-3 text-xs">
						<div class="flex items-center justify-between gap-4">
							<span class="text-muted-foreground">state</span>
							{#if manageState}
								<StatusBadge
									label={manageState.label}
									tone={manageState.tone}
									variant="plain"
									class={manageState.className}
								/>
							{/if}
						</div>
						<div class="flex items-center justify-between gap-4">
							<span class="text-muted-foreground">joined</span>
							<span class="font-mono text-foreground tabular-nums"
								>{fmtDate(manageUser.createdAt)}</span
							>
						</div>
						<div class="flex items-center justify-between gap-4">
							<span class="text-muted-foreground">scopes</span>
							<span class="text-foreground">{scopeLabel(manageUser)}</span>
						</div>
						{#if manageUser.email}
							<div class="flex items-center justify-between gap-4">
								<span class="text-muted-foreground">email</span>
								<span class="min-w-0 truncate font-mono text-foreground">{manageUser.email}</span>
							</div>
						{/if}
					</div>

					{#if resetReveal && resetReveal.username === manageUser.username}
						<div class="flex flex-col gap-1.5 rounded-lg bg-muted px-3 py-2.5" role="status">
							<span class="text-[11px] font-medium text-foreground">Temporary password</span>
							<div class="flex items-center gap-2">
								<code class="min-w-0 flex-1 truncate font-mono text-sm select-all"
									>{resetReveal.tempPassword}</code
								>
								<Button
									type="button"
									variant="quiet"
									class="touch-target shrink-0 py-1"
									onclick={() => copyPassword(resetReveal?.tempPassword ?? '', 'reset')}
								>
									{#if copied === 'reset'}
										<Check class="size-3.5" aria-hidden="true" />
										Copied
									{:else}
										<Copy class="size-3.5" aria-hidden="true" />
										Copy
									{/if}
								</Button>
							</div>
							<span class="text-[10px] leading-relaxed text-muted-foreground">
								shown exactly once · lumen stores argon2id only · leaving this page loses it
							</span>
							{#if copyFailed === 'reset'}
								<p class="text-[10px] text-danger" role="alert">clipboard blocked by the browser</p>
							{/if}
						</div>
					{/if}

					<!-- SESSIONS & PASSWORD -->
					<div class="flex flex-col gap-2 border-t border-border pt-3">
						<p class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
							sessions &amp; password
						</p>
						<form
							method="POST"
							action="?/reset"
							onsubmit={() => (manageAction = 'reset')}
							use:enhance
						>
							<input type="hidden" name="username" value={manageUser.username} />
							<Button type="submit" variant="quiet" class="w-full justify-center py-2">
								Reset password
							</Button>
						</form>
						<form method="POST" action="?/revoke" use:enhance>
							<input type="hidden" name="username" value={manageUser.username} />
							<Button type="submit" variant="quiet" class="w-full justify-center py-2">
								Revoke sessions
							</Button>
						</form>
						<form method="POST" action="?/forceChange" use:enhance>
							<input type="hidden" name="username" value={manageUser.username} />
							<Button type="submit" variant="quiet" class="w-full justify-center py-2">
								Force change on next login
							</Button>
						</form>
					</div>

					<!-- The lifecycle verbs lumen exposes beyond the reference's rows stay
					     reachable: disable/enable lives here, delete in the footer. -->
					<form
						id="manage-disable"
						method="POST"
						action={manageUser.disabled ? '?/enable' : '?/disable'}
						use:enhance
					>
						<input type="hidden" name="username" value={manageUser.username} />
					</form>
				</div>

				<div
					class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4"
				>
					<div class="flex flex-wrap items-center gap-1">
						<Button
							type="button"
							variant="danger"
							class="border-transparent px-2"
							onclick={() => (deleteTarget = manageUser.username)}
						>
							<Trash2 class="size-3.5" aria-hidden="true" />
							Delete user
						</Button>
						{#if manageUser.disabled}
							<Button type="submit" form="manage-disable" variant="quiet" class="py-1.5">
								Enable account
							</Button>
						{:else}
							<Button type="submit" form="manage-disable" variant="quiet" class="py-1.5">
								Disable account
							</Button>
						{/if}
					</div>
					<Button
						type="submit"
						form="manage-scopes"
						variant="primary"
						class="h-9 rounded-md bg-foreground text-background hover:bg-foreground/90"
					>
						Save scopes
					</Button>
				</div>
			</Dialog.Content>
		</Dialog.Root>
	{/if}

	{#if createdUser}
		<Dialog.Root
			bind:open={createdOpen}
			onOpenChange={(open) => {
				createdOpen = open;
				if (!open) focusCreateOrigin();
			}}
		>
			<Dialog.Content class="gap-0 overflow-hidden p-0 sm:max-w-[512px]">
				<Dialog.Header class="gap-1 border-b border-border px-5 py-4 pr-14">
					<div class="flex items-center gap-3">
						<span
							class="grid size-6 shrink-0 place-items-center rounded-full bg-diff-add/15"
							aria-hidden="true"
						>
							<Check class="size-4 text-diff-add" />
						</span>
						<div class="min-w-0">
							<Dialog.Title class="text-xl font-semibold tracking-tight">User created</Dialog.Title>
							<Dialog.Description class="text-xs text-muted-foreground">
								{createdUser.username} · {scopeLabel(createdUser)}
							</Dialog.Description>
						</div>
					</div>
				</Dialog.Header>
				<div class="flex flex-col gap-2 px-5 py-4">
					<p class="text-xs text-muted-foreground">Temporary password, shown exactly once.</p>
					<div class="flex items-center gap-2 rounded-lg bg-muted px-3 py-2.5">
						<code class="min-w-0 flex-1 truncate font-mono text-sm select-all"
							>{createdUser.tempPassword}</code
						>
						<Button
							type="button"
							variant="quiet"
							class="touch-target shrink-0 py-1"
							onclick={() => copyPassword(createdUser.tempPassword, 'created')}
						>
							{#if copied === 'created'}
								<Check class="size-3.5" aria-hidden="true" />
								Copied
							{:else}
								<Copy class="size-3.5" aria-hidden="true" />
								Copy
							{/if}
						</Button>
					</div>
					<p class="text-[11px] leading-relaxed text-muted-foreground">
						Copy it now. It cannot be shown again. {createdUser.username} must change it on first sign-in;
						the account is active immediately.
					</p>
					{#if copyFailed === 'created'}
						<p class="text-[11px] text-danger" role="alert">clipboard blocked by the browser</p>
					{/if}
				</div>
				<div
					class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4"
				>
					<span class="text-[11px] text-muted-foreground">they can sign in now</span>
					<div class="flex items-center gap-2">
						<Button variant="quiet" class="py-2" onclick={openCreatedUser}>Open users</Button>
						<Button
							variant="primary"
							class="h-9 rounded-md bg-foreground text-background hover:bg-foreground/90"
							onclick={() => {
								createdOpen = false;
								focusCreateOrigin();
							}}
						>
							Done
						</Button>
					</div>
				</div>
			</Dialog.Content>
		</Dialog.Root>
	{/if}

	{#if deleteTarget}
		<DeleteDialog
			heading={'Delete the user "' + deleteTarget + '"?'}
			description="the account and its scope grants are removed · the estate's content is NOT theirs, it survives · their sessions die immediately"
			confirmText={deleteTarget}
			confirmLabel="Delete user"
			onConfirm={deleteManagedUser}
			onClose={() => (deleteTarget = null)}
		/>
	{/if}
</section>
