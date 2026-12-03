<script lang="ts">
	import { KeyRound, Trash2, LoaderCircle } from 'lucide-svelte';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { webauthnCreate, type SerializedCreationOptions } from '#lib/webauthn.client.ts';
	import { ActionFailure, submitAction } from '#lib/action-post.ts';
	import type { ActionData, PageData } from './$types';

	interface Props {
		data: PageData;
		form: ActionData;
	}

	let { data, form }: Props = $props();

	// the PASSKEY registration (the auth-method seam): begin (authed via
	// the session cookie) -> the browser's WebAuthn ceremony -> finish.
	// The private key never leaves the authenticator; the server stores
	// the public half. The roster refreshes via invalidateAll.
	let registering = $state(false);
	let pkMessage = $state('');
	let pkLabel = $state('');
	let pkOk = $state('');

	const fieldLabel =
		'text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase';

	async function addPasskey() {
		if (registering) return;
		registering = true;
		pkMessage = '';
		const label = pkLabel.trim() || 'passkey';
		try {
			// the action envelope is NOT the action's return value: unwrap it
			// in ONE place (src/lib/action-post.ts) — reading `begin.options`
			// off the envelope is the bug that crashed this button
			const begin = await submitAction<{ state: string; options: SerializedCreationOptions }>(
				'passkeyRegisterBegin',
				{ ready: '1' }
			);
			if (begin.kind !== 'data') throw new Error('session expired — sign in again');
			const attestation = await webauthnCreate(begin.data.options);
			const done = await submitAction<{ pk: { passkey: { label: string } } }>(
				'passkeyRegisterFinish',
				{
					state: begin.data.state,
					label,
					response: JSON.stringify(attestation)
				}
			);
			if (done.kind !== 'data') throw new Error('session expired — sign in again');
			pkOk = done.data.pk.passkey.label;
			pkLabel = '';
			await invalidateAll();
		} catch (err) {
			const fail =
				err instanceof ActionFailure ? (err.data as { pk?: { message?: string } }) : null;
			pkMessage =
				fail?.pk?.message ??
				(err instanceof Error && err.message ? err.message : 'passkey registration failed');
		} finally {
			registering = false;
		}
	}
</script>

<svelte:head>
	<title>Security · settings · mellon</title>
</svelte:head>

<div class="flex flex-col gap-4">
	<PageHeader title="Security" subtitle="Your password and the passkeys that can sign you in.">
		{#snippet actions()}
			<StatusBadge
				label="{data.passkeys.length} {data.passkeys.length === 1 ? 'passkey' : 'passkeys'}"
				tone="neutral"
			/>
		{/snippet}
	</PageHeader>

	<!-- Frame split 620:456 at 1440 (57.6/42.4); proportional at 1024. -->
	<div
		data-slot="settings-columns"
		class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)] lg:items-start"
	>
		<SectionCard
			title="Password"
			description="changing it signs out every device (lumen revokes on write). You stay signed in here."
		>
			<form
				method="POST"
				action="?/password"
				class="flex flex-col gap-3"
				use:enhance={() => {
					return ({ update }) => update();
				}}
			>
				<input type="hidden" name="username" value={data.account?.username ?? ''} />
				<label class="flex flex-col gap-1.5">
					<span class={fieldLabel}>Current password</span>
					<Input type="password" name="current" required autocomplete="current-password" />
				</label>
				<label class="flex flex-col gap-1.5">
					<span class={fieldLabel}>New password</span>
					<Input type="password" name="next" required minlength={10} autocomplete="new-password" />
				</label>
				<label class="flex flex-col gap-1.5">
					<span class={fieldLabel}>Confirm</span>
					<Input
						type="password"
						name="confirm"
						required
						minlength={10}
						autocomplete="new-password"
					/>
				</label>
				{#if form?.pw && !form.pw.ok}
					<p class="text-xs leading-relaxed text-danger" role="alert">{form.pw.message}</p>
				{:else if form?.pw?.ok}
					<p class="text-xs leading-relaxed text-brand" role="status">
						{form.pw.loginAgain
							? 'Password updated — sign in again to continue.'
							: 'Password updated.'}
					</p>
				{/if}
				<Button type="submit" variant="primary" class="w-fit active:scale-[0.98]">
					Update password
				</Button>
			</form>
		</SectionCard>

		<!-- the PASSKEYS card (the auth-method seam, C1): the roster, the
		     add ceremony (begin in a form action -> the BROWSER's WebAuthn ->
		     finish), and delete. Registering never signs anything out. -->
		<SectionCard
			title="Passkeys"
			description="stored in your authenticator (Bitwarden, iCloud, a key). Signing in needs no password; deleting one never locks you out (the password remains)."
		>
			{#if data.passkeys.length === 0}
				<p class="text-xs text-muted-foreground">no passkeys registered yet</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each data.passkeys as pk (pk.id)}
						<form
							method="POST"
							action="?/passkeyDelete"
							class="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
							use:enhance={() => {
								return async ({ update }) => update();
							}}
						>
							<input type="hidden" name="id" value={pk.id} />
							<span class="flex min-w-0 flex-col">
								<span class="truncate text-sm">{pk.label}</span>
								<span class="font-mono text-[10px] text-muted-foreground/70">
									added {pk.createdAt}
									{pk.lastUsedAt ? `· last used ${pk.lastUsedAt}` : '· never used'}
								</span>
							</span>
							<Button
								type="submit"
								variant="ghost"
								class="size-8 shrink-0 rounded-full p-0 text-muted-foreground hover:text-danger"
								aria-label="Delete {pk.label}"
							>
								<Trash2 class="size-4" aria-hidden="true" />
							</Button>
						</form>
					{/each}
				</ul>
			{/if}
			<div class="mt-3 flex items-end gap-2">
				<label class="flex min-w-0 flex-1 flex-col gap-1.5">
					<span class={fieldLabel}>Add a passkey — name it</span>
					<Input type="text" bind:value={pkLabel} placeholder="Bitwarden" maxlength={40} />
				</label>
				<Button
					type="button"
					variant="outline"
					disabled={registering}
					onclick={() => void addPasskey()}
				>
					{#if registering}
						<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
					{:else}
						<KeyRound class="size-4" aria-hidden="true" />
						Add
					{/if}
				</Button>
			</div>
			{#if pkMessage}
				<p class="text-xs leading-relaxed text-danger" role="alert">{pkMessage}</p>
			{:else if pkOk}
				<p class="text-xs leading-relaxed text-brand" role="status">
					"{pkOk}" is ready — use it on the login screen
				</p>
			{:else if form?.pk && 'message' in form.pk}
				<p class="text-xs leading-relaxed text-danger" role="alert">{form.pk.message}</p>
			{:else if form?.pkDelete && 'message' in form.pkDelete}
				<p class="text-xs leading-relaxed text-danger" role="alert">{form.pkDelete.message}</p>
			{:else if form?.pkDelete && 'id' in form.pkDelete}
				<p class="text-xs leading-relaxed text-brand" role="status">passkey removed</p>
			{/if}
		</SectionCard>
	</div>
</div>
