<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { Check, UserRound } from 'lucide-svelte';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import type { ActionData, PageData } from './$types';

	interface Props {
		data: PageData;
		form: ActionData;
	}

	let { data, form }: Props = $props();

	let saving = $state(false);

	const initial = $derived((data.profile.name || data.profile.username).slice(0, 1).toUpperCase());
	const admin = $derived(data.profile.scopes.includes('users:manage'));
	const descriptions = $derived(
		new Map((data.catalog ?? []).map((entry) => [entry.scope, entry.description]))
	);
	const fieldLabel =
		'text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase';
	const hint = 'text-xs leading-relaxed text-muted-foreground/70';
</script>

<svelte:head>
	<title>Profile · settings · mellon</title>
</svelte:head>

<div class="flex flex-col gap-4">
	<PageHeader
		title="Profile"
		subtitle="How you appear in the estate, and on your posts once authoring lands."
	>
		{#snippet actions()}
			{#if admin}
				<StatusBadge label="Administrator" tone="neutral" />
			{/if}
		{/snippet}
	</PageHeader>

	<!-- Frame split 700:380 at 1440 (64.8/35.2), held proportionally at 1024. -->
	<div
		data-slot="settings-columns"
		class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.84fr)_minmax(0,1fr)] lg:items-start"
	>
		<div class="flex min-w-0 flex-col gap-4">
			<!-- Identity: the same avatar/name grammar as the account menu. -->
			<SectionCard>
				<div class="flex items-center gap-4">
					<span
						aria-hidden="true"
						class="grid size-12 shrink-0 place-items-center rounded-full bg-brand/15 font-mono text-lg font-bold text-brand uppercase"
					>
						{initial}
					</span>
					<span class="min-w-0">
						<span class="block truncate text-sm font-semibold text-foreground">
							{data.profile.name || data.profile.username}
						</span>
						<span class="block truncate text-xs text-muted-foreground"
							>@{data.profile.username}</span
						>
					</span>
					<span
						class="ml-auto hidden shrink-0 font-mono text-[10px] text-muted-foreground/60 sm:block"
					>
						since {data.profile.createdAt}
					</span>
				</div>
			</SectionCard>

			<SectionCard>
				<form
					method="POST"
					action="?/profile"
					class="flex flex-col gap-4"
					use:enhance={() => {
						saving = true;
						return async ({ result, update }) => {
							saving = false;
							await update();
							if (result.type === 'success') await invalidateAll();
						};
					}}
				>
					<label class="flex flex-col gap-1.5">
						<span class={fieldLabel}>Display name</span>
						<Input
							type="text"
							name="name"
							value={data.profile.name}
							required
							maxlength={80}
							class="w-full"
						/>
						<span class={hint}
							>Shown in the console. Once authoring lands, this becomes your byline.</span
						>
					</label>

					<label class="flex flex-col gap-1.5">
						<span class={fieldLabel}>Email</span>
						<Input
							type="email"
							name="email"
							value={data.profile.email}
							autocomplete="email"
							placeholder="you@example.com"
							class="w-full"
						/>
						<span class={hint}>
							Private account contact — never shown on the blog. Leave it empty to unset it.
						</span>
					</label>

					<label class="flex flex-col gap-1.5">
						<span class={fieldLabel}>Username</span>
						<Input type="text" value={data.profile.username} disabled class="w-full" />
						<span class={hint}>Your login handle. It cannot be changed here.</span>
					</label>

					{#if form?.message}
						<p class="text-xs leading-relaxed text-danger" role="alert">{form.message}</p>
					{:else if form?.ok}
						<p class="text-xs leading-relaxed text-brand" role="status">Profile saved.</p>
					{/if}

					<div class="flex items-center justify-between gap-3 border-t border-border pt-4">
						<span
							class="hidden items-center gap-1.5 font-mono text-[10px] text-muted-foreground/60 sm:flex"
						>
							<UserRound class="size-3.5" aria-hidden="true" />
							your identity travels with the session
						</span>
						<Button type="submit" variant="primary" disabled={saving} class="ml-auto">
							{saving ? 'Saving…' : 'Save profile'}
						</Button>
					</div>
				</form>
			</SectionCard>
		</div>

		<aside class="flex min-w-0 flex-col gap-4">
			<SectionCard title="Access">
				{#snippet actions()}
					<StatusBadge label="{data.profile.scopes.length} scopes" tone="neutral" />
				{/snippet}
				<ul class="flex flex-col gap-2.5" aria-label="Access">
					{#each data.profile.scopes as scope (scope)}
						<li class="flex items-start gap-2">
							<Check class="mt-0.5 size-3.5 shrink-0 text-diff-add" aria-hidden="true" />
							<span class="min-w-0">
								<span class="block font-mono text-xs text-foreground">{scope}</span>
								{#if descriptions.get(scope)}
									<span class="block text-[11px] leading-4 text-muted-foreground">
										{descriptions.get(scope)}
									</span>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			</SectionCard>

			<SectionCard title="Session">
				{#snippet actions()}
					<StatusBadge label="12h TTL" tone="neutral" />
				{/snippet}
				<dl class="flex flex-col gap-1 text-xs">
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Re-minted</dt>
						<dd class="text-right text-foreground">every login</dd>
					</div>
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Owned by</dt>
						<dd class="text-right text-foreground">lumen</dd>
					</div>
				</dl>
				<p class="mt-3 text-[11px] leading-4 text-muted-foreground">
					Changing your password signs out every other device; this session stays.
				</p>
			</SectionCard>
		</aside>
	</div>
</div>
