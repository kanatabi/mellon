<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Plus, UserMinus, UserPlus, Users, Wallet } from 'lucide-svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { FinanceInvite, FinanceMember, FinancePerson, FinanceRole } from '#lib/api/types.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import type { PageData } from './$types';

	// M1: workspace data plumbing. The global rail + finance sub-sidebar of
	// the design land with M7; this page proves creation, the switcher, the
	// roster and the invite flow against the real API.
	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	const principal = $derived(page.data.principal);
	const me = $derived(principal?.id ?? '');
	const held = (scope: string) => principal?.scopes?.includes(scope) ?? false;
	const canCreate = $derived(held('finance:workspace.manage'));

	// svelte-ignore state_referenced_locally
	let selectedId = $state<string | null>(data.workspaces[0]?.id ?? null);
	let selected = $derived(data.workspaces.find((w) => w.id === selectedId) ?? null);

	let members = $state<FinanceMember[]>([]);
	let membersLoading = $state(false);
	let membersError = $state<string | null>(null);
	let membersGen = 0;

	let createName = $state('');
	let createBusy = $state(false);
	let createError = $state<string | null>(null);

	let inviteUsername = $state('');
	let inviteBusy = $state(false);
	let inviteError = $state<string | null>(null);
	let people = $state<FinancePerson[]>([]);
	let peopleOpen = $state(false);
	let peopleLoading = $state(false);
	let peopleError = $state<string | null>(null);
	let peopleGen = 0;
	let activePerson = $state(-1);
	let peopleTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(peopleTimer));

	let roleBusyId = $state<string | null>(null);
	let removeTarget = $state<FinanceMember | null>(null);
	let archiveOpen = $state(false);
	let archiveBusy = $state(false);

	// Keep the selection honest after invalidateAll: a workspace archived
	// in another tab (or removed by another admin) must not strand the page
	// on the empty state while other memberships still exist.
	$effect(() => {
		if (selectedId && !data.workspaces.some((w) => w.id === selectedId)) {
			selectedId = data.workspaces[0]?.id ?? null;
		}
	});

	$effect(() => {
		const id = selectedId;
		closePeople();
		peopleError = null;
		if (!id) {
			members = [];
			membersLoading = false;
			return;
		}
		const canRead = data.workspaces.find((w) => w.id === id)?.permissions.workspaceRead ?? false;
		if (!canRead) {
			members = [];
			membersLoading = false;
			membersError = 'Reading the roster needs finance:read or finance:workspace.read.';
			return;
		}
		void loadMembers(id);
	});

	async function loadMembers(id: string) {
		const gen = ++membersGen;
		membersLoading = true;
		membersError = null;
		try {
			const rows = await client.financeMembers(id);
			if (gen !== membersGen) return;
			members = rows;
		} catch (e) {
			if (gen !== membersGen) return;
			membersError = errorText(e);
		} finally {
			if (gen === membersGen) membersLoading = false;
		}
	}

	async function createWorkspace() {
		const name = createName.trim();
		if (!name || createBusy) return;
		createBusy = true;
		createError = null;
		try {
			const workspace = await client.financeWorkspaceCreate({ name });
			createName = '';
			await invalidateAll();
			selectedId = workspace.id;
			flash({ kind: 'ok', title: `Created ${workspace.name}` });
		} catch (e) {
			createError = errorText(e);
		} finally {
			createBusy = false;
		}
	}

	async function invite() {
		if (!selected || !inviteUsername.trim() || inviteBusy) return;
		inviteBusy = true;
		inviteError = null;
		try {
			await client.financeInviteCreate(selected.id, inviteUsername.trim(), 'member');
			inviteUsername = '';
			closePeople();
			peopleError = null;
			flash({ kind: 'ok', title: 'Invitation sent' });
		} catch (e) {
			inviteError = errorText(e);
		} finally {
			inviteBusy = false;
		}
	}

	function closePeople() {
		clearTimeout(peopleTimer);
		peopleGen++;
		peopleLoading = false;
		peopleError = null;
		people = [];
		peopleOpen = false;
		activePerson = -1;
	}

	function onInviteInput() {
		clearTimeout(peopleTimer);
		peopleError = null;
		const term = inviteUsername.trim().replace(/^@/, '');
		if (!selected || term.length === 0) {
			closePeople();
			return;
		}
		// Clear the previous term's rows immediately: nothing stale may stay
		// clickable during the debounce.
		peopleGen++;
		peopleLoading = false;
		people = [];
		peopleOpen = false;
		activePerson = -1;
		peopleTimer = setTimeout(() => void searchPeople(term), 180);
	}

	async function searchPeople(term: string) {
		if (!selected) return;
		const gen = ++peopleGen;
		peopleLoading = true;
		try {
			const rows = await client.financePeople(selected.id, term, 6);
			if (gen !== peopleGen) return;
			people = rows;
			peopleOpen = rows.length > 0;
			activePerson = -1;
		} catch (e) {
			if (gen !== peopleGen) return;
			people = [];
			peopleOpen = false;
			peopleError = errorText(e);
		} finally {
			if (gen === peopleGen) peopleLoading = false;
		}
	}

	function pickPerson(person: FinancePerson) {
		inviteUsername = `@${person.username}`;
		closePeople();
	}

	function onInviteKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			// Escape must also cancel a pending debounce/in-flight search,
			// before the panel has rows to show.
			closePeople();
			return;
		}
		if (!peopleOpen || people.length === 0) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			activePerson = (activePerson + 1) % people.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			activePerson = activePerson <= 0 ? people.length - 1 : activePerson - 1;
		} else if (e.key === 'Enter' && activePerson >= 0) {
			e.preventDefault();
			pickPerson(people[activePerson]);
		}
	}

	async function setRole(member: FinanceMember, role: FinanceRole) {
		if (!selected || roleBusyId) return;
		roleBusyId = member.userId;
		try {
			await client.financeMemberRole(selected.id, member.userId, role);
			await loadMembers(selected.id);
			await invalidateAll();
			flash({ kind: 'ok', title: `${member.name || member.username} is now ${role}` });
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not change the role', description: errorText(e) });
		} finally {
			roleBusyId = null;
		}
	}

	async function removeMember() {
		if (!selected || !removeTarget) return;
		const workspaceId = selected.id;
		const removingSelf = removeTarget.userId === me;
		try {
			await client.financeMemberRemove(workspaceId, removeTarget.userId);
			flash({ kind: 'ok', title: 'Member removed' });
			removeTarget = null;
			await invalidateAll();
			if (removingSelf) selectedId = data.workspaces[0]?.id ?? null;
			else await loadMembers(workspaceId);
		} catch (e) {
			flash({ kind: 'danger', title: 'Could not remove the member', description: errorText(e) });
		}
	}

	async function archiveWorkspace() {
		if (!selected || archiveBusy) return;
		archiveBusy = true;
		try {
			await client.financeWorkspaceArchive(selected.id);
			flash({ kind: 'ok', title: `${selected.name} archived` });
			archiveOpen = false;
			await invalidateAll();
			selectedId = data.workspaces[0]?.id ?? null;
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not archive the workspace',
				description: errorText(e)
			});
		} finally {
			archiveBusy = false;
		}
	}

	async function acceptInvite(invite: FinanceInvite) {
		try {
			await client.financeInviteAccept(invite.id);
			await invalidateAll();
			selectedId = invite.workspaceId;
			flash({ kind: 'ok', title: `Joined ${invite.workspaceName}` });
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not accept the invitation',
				description: errorText(e)
			});
		}
	}

	async function declineInvite(invite: FinanceInvite) {
		try {
			await client.financeInviteDecline(invite.id);
			await invalidateAll();
		} catch (e) {
			flash({
				kind: 'danger',
				title: 'Could not decline the invitation',
				description: errorText(e)
			});
		}
	}

	const adminCount = $derived(members.filter((m) => m.role === 'admin').length);
</script>

<svelte:head>
	<title>Finance · mellon</title>
</svelte:head>

<section class="flex flex-col gap-5">
	<div class="flex flex-col gap-1">
		<h1 class="text-3xl font-semibold tracking-tight">Finance</h1>
		<p class="text-xs leading-relaxed text-muted-foreground">
			Plan spending, track baskets, and keep savings and debt in one place.
			<span class="ml-1 font-mono text-[11px] text-muted-foreground/80"
				>API {data.meta.apiVersion} · {data.meta.defaultCurrency}</span
			>
		</p>
	</div>

	{#if data.invites.length > 0}
		<div class="flex flex-col gap-2">
			{#each data.invites as invite (invite.id)}
				<div
					class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
				>
					<div class="flex items-center gap-2 text-sm">
						<UserPlus size={16} style="color: var(--accent-teal)" />
						<span>
							<strong>{invite.inviterName || 'Someone'}</strong> invited you to
							<strong>{invite.workspaceName}</strong> as {invite.role}
						</span>
					</div>
					<div class="flex items-center gap-2">
						<Button variant="primary" size="xs" onclick={() => void acceptInvite(invite)}
							>Accept</Button
						>
						<Button variant="outline" size="xs" onclick={() => void declineInvite(invite)}
							>Decline</Button
						>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<div class="grid gap-4 lg:grid-cols-[280px_1fr]">
		<aside class="flex flex-col gap-3">
			<div class="flex items-center justify-between">
				<h2 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
					Workspaces
				</h2>
				<span class="text-xs text-muted-foreground">{data.workspaces.length}</span>
			</div>

			<div class="flex flex-col gap-1.5">
				{#each data.workspaces as workspace (workspace.id)}
					<button
						type="button"
						class="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors {workspace.id ===
						selectedId
							? 'border-border bg-accent'
							: 'border-transparent hover:bg-accent/60'}"
						onclick={() => (selectedId = workspace.id)}
					>
						<span
							class="grid size-8 shrink-0 place-items-center rounded-md bg-background"
							style="color: var(--accent-teal)"
						>
							<Wallet size={15} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-col">
							<span class="truncate text-sm font-medium">{workspace.name}</span>
							<span class="text-[11px] text-muted-foreground"
								>{workspace.role} · {workspace.defaultCurrency}</span
							>
						</span>
					</button>
				{:else}
					<p
						class="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground"
					>
						No workspaces yet.
					</p>
				{/each}
			</div>

			{#if canCreate}
				<form
					class="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
					onsubmit={(e) => {
						e.preventDefault();
						void createWorkspace();
					}}
				>
					<label
						class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
						for="ws-name">New workspace</label
					>
					<Input
						id="ws-name"
						bind:value={createName}
						placeholder="Family, Personal, …"
						maxlength={80}
					/>
					{#if createError}
						<p class="text-xs text-danger">{createError}</p>
					{/if}
					<Button
						type="submit"
						variant="primary"
						size="xs"
						disabled={createBusy || !createName.trim()}
					>
						<Plus size={14} /> Create
					</Button>
				</form>
			{/if}
		</aside>

		<div class="flex min-w-0 flex-col gap-4">
			{#if selected}
				<div class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="flex flex-col gap-0.5">
							<h2 class="text-lg font-semibold tracking-tight">{selected.name}</h2>
							<p class="text-xs text-muted-foreground">
								{selected.defaultCurrency} · {selected.timezone} · your role: {selected.role}
							</p>
						</div>
						{#if selected.permissions.workspaceManage}
							<Button variant="outline" size="xs" onclick={() => (archiveOpen = true)}
								>Archive</Button
							>
						{/if}
					</div>

					<div class="flex flex-col gap-2">
						<div class="flex items-center gap-1.5">
							<Users size={14} class="text-muted-foreground" />
							<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
								Members
							</h3>
						</div>
						{#if membersLoading}
							<p class="text-xs text-muted-foreground">Loading the roster…</p>
						{:else if membersError}
							<p class="text-xs text-danger">{membersError}</p>
						{:else}
							<ul class="divide-y divide-border rounded-lg border border-border">
								{#each members as member (member.userId)}
									<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
										<div class="flex min-w-0 items-center gap-2">
											<span
												class="grid size-7 place-items-center rounded-full bg-accent text-xs font-medium"
											>
												{(member.name || member.username || '?').slice(0, 1).toUpperCase()}
											</span>
											<span class="flex min-w-0 flex-col">
												<span class="truncate text-sm"
													>{member.name || member.username || member.userId}</span
												>
												<span class="text-[11px] text-muted-foreground"
													>@{member.username || 'unknown'}</span
												>
											</span>
											{#if member.role === 'admin'}
												<span class="rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-medium"
													>admin</span
												>
											{/if}
										</div>
										<div class="flex items-center gap-1.5">
											{#if selected.permissions.workspaceManage && member.role === 'member'}
												<Button
													variant="ghost"
													size="xs"
													disabled={roleBusyId === member.userId}
													onclick={() => void setRole(member, 'admin')}>Make admin</Button
												>
											{:else if selected.permissions.workspaceManage && member.role === 'admin' && adminCount > 1}
												<Button
													variant="ghost"
													size="xs"
													disabled={roleBusyId === member.userId}
													onclick={() => void setRole(member, 'member')}>Make member</Button
												>
											{/if}
											{#if selected.permissions.workspaceManage}
												<Button
													variant="ghost"
													size="xs"
													aria-label="Remove member"
													onclick={() => (removeTarget = member)}
												>
													<UserMinus size={14} />
												</Button>
											{/if}
										</div>
									</li>
								{/each}
							</ul>
						{/if}
					</div>

					{#if selected.role === 'admin' && !selected.permissions.workspaceManage}
						<p
							class="rounded-md border border-border bg-background p-2 text-xs text-muted-foreground"
						>
							You are a workspace admin, but member management also needs
							<code class="font-mono">finance:workspace.manage</code>.
						</p>
					{/if}

					{#if selected.permissions.workspaceManage}
						<form
							class="flex flex-col gap-2 sm:flex-row sm:items-end"
							onsubmit={(e) => {
								e.preventDefault();
								void invite();
							}}
						>
							<div
								class="relative flex flex-1 flex-col gap-1"
								onfocusout={(e) => {
									const next = e.relatedTarget as Node | null;
									if (!(e.currentTarget as HTMLElement).contains(next)) closePeople();
								}}
							>
								<label
									class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
									for="invite-user">Invite by username</label
								>
								<Input
									id="invite-user"
									bind:value={inviteUsername}
									placeholder="@username"
									autocomplete="off"
									role="combobox"
									aria-expanded={peopleOpen}
									aria-controls="finance-people"
									oninput={onInviteInput}
									onkeydown={onInviteKeydown}
									onfocus={() => {
										if (people.length > 0) peopleOpen = true;
									}}
								/>
								{#if peopleError}
									<p class="text-xs text-danger">{peopleError}</p>
								{/if}
								{#if peopleOpen || peopleLoading}
									<div
										id="finance-people"
										role="listbox"
										class="absolute top-full z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-card shadow-lg"
									>
										{#if peopleLoading}
											<p class="px-3 py-2 text-xs text-muted-foreground">Searching…</p>
										{:else}
											{#each people as person, index (person.id)}
												<button
													type="button"
													role="option"
													aria-selected={activePerson === index}
													class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-accent {activePerson ===
													index
														? 'bg-accent'
														: ''}"
													onclick={() => pickPerson(person)}
												>
													<span class="text-sm">{person.name || person.username}</span>
													<span class="text-[11px] text-muted-foreground">@{person.username}</span>
												</button>
											{/each}
										{/if}
									</div>
								{/if}
							</div>
							<Button
								type="submit"
								variant="primary"
								size="xs"
								disabled={inviteBusy || !inviteUsername.trim()}
							>
								<UserPlus size={14} /> Invite
							</Button>
						</form>
						{#if inviteError}
							<p class="text-xs text-danger">{inviteError}</p>
						{/if}
					{/if}
				</div>
			{:else}
				<div
					class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card p-8 text-center"
				>
					<span
						class="grid size-10 place-items-center rounded-lg bg-accent"
						style="color: var(--accent-teal)"
					>
						<Wallet size={20} strokeWidth={1.75} />
					</span>
					<h2 class="text-base font-semibold">Create your first workspace</h2>
					<p class="max-w-sm text-xs leading-relaxed text-muted-foreground">
						A workspace is the privacy boundary: members share its accounts, plans and expenses.
						Start with one for yourself, or one for the family.
					</p>
					{#if canCreate}
						<form
							class="mt-2 flex w-full max-w-sm items-center gap-2"
							onsubmit={(e) => {
								e.preventDefault();
								void createWorkspace();
							}}
						>
							<Input bind:value={createName} placeholder="Family, Personal, …" maxlength={80} />
							<Button
								type="submit"
								variant="primary"
								size="xs"
								disabled={createBusy || !createName.trim()}
							>
								<Plus size={14} /> Create
							</Button>
						</form>
						{#if createError}
							<p class="text-xs text-danger">{createError}</p>
						{/if}
					{:else}
						<p class="text-xs text-muted-foreground">
							Ask an administrator for <code class="font-mono">finance:workspace.manage</code> to create
							one.
						</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</section>

{#if removeTarget}
	<Confirm
		heading={`Remove ${removeTarget.name || removeTarget.username || 'this member'}?`}
		description="They lose access to this workspace's plans, expenses and accounts. You can invite them again."
		confirmLabel="Remove"
		onConfirm={() => void removeMember()}
		onClose={() => (removeTarget = null)}
	/>
{/if}

{#if archiveOpen && selected}
	<Confirm
		heading={`Archive ${selected.name}?`}
		description="The workspace disappears from every member's list. Plans and history stay in the database, but the app has no unarchive action in MVP."
		confirmLabel="Archive"
		onConfirm={() => void archiveWorkspace()}
		onClose={() => (archiveOpen = false)}
	/>
{/if}
