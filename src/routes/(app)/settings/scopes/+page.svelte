<script lang="ts">
	import { Plus, Trash2 } from 'lucide-svelte';
	import { enhance } from '$app/forms';
	import { fade } from 'svelte/transition';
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

	// The SCOPE CATALOG section (the RBAC round's third cut): the
	// PORTAL-MANAGED vocabulary — onboarding a scope is a portal action,
	// never manual SQL. Delete REFUSES while any user holds the scope
	// (409 with the counts) — lumen's copy renders VERBATIM (ghost-field).
	const label = 'text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase';
</script>

<svelte:head>
	<title>Scopes · settings · mellon</title>
</svelte:head>

<div class="flex flex-col gap-4">
	<PageHeader
		title="Scopes"
		subtitle="the assignable vocabulary — every scope here appears in the users page's grant pickers; deleting one that users still hold is refused, never cascaded."
	>
		{#snippet actions()}
			<StatusBadge label="{data.catalog.length} scopes" tone="neutral" />
		{/snippet}
	</PageHeader>

	{#if form?.scopeError}
		<p class="text-xs leading-relaxed text-danger" role="alert">{form.scopeError}</p>
	{/if}
	{#if form?.scopeAdded}
		<p class="text-xs leading-relaxed text-brand" role="status" transition:fade={{ duration: 150 }}>
			{form.scopeAdded.scope} onboarded — it appears in the users page's grant pickers.
		</p>
	{/if}
	{#if form?.scopeDeleted}
		<p class="text-xs leading-relaxed text-brand" role="status" transition:fade={{ duration: 150 }}>
			{form.scopeDeleted} deleted.
		</p>
	{/if}

	<!-- Frame split 720:360 at 1440 (2:1); proportional at 1024. -->
	<div
		data-slot="settings-columns"
		class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start"
	>
		<SectionCard class="overflow-hidden">
			<div
				class="-mx-4 -mt-4 mb-0 flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-2"
			>
				<p class={label}>Catalog · {data.catalog.length} scopes</p>
				<p class="text-[10px] leading-4 text-muted-foreground">held scopes refuse deletion</p>
			</div>
			<ul class="-mx-4 -mb-4 flex flex-col" aria-label="Scope catalog">
				{#each data.catalog as c (c.scope)}
					<li
						class="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 transition-colors last:border-b-0 hover:bg-muted/40"
					>
						<span class="min-w-0">
							<span class="block font-mono text-xs text-foreground">{c.scope}</span>
							<span class="block truncate text-[11px] leading-4 text-muted-foreground">
								{c.description}
							</span>
						</span>
						<form method="POST" action="?/scopeDelete" use:enhance class="shrink-0">
							<input type="hidden" name="scope" value={c.scope} />
							<Button
								type="submit"
								variant="danger"
								class="size-8 rounded-full p-0"
								aria-label="Delete the {c.scope} scope"
								title="Delete (refused while any user holds it)"
							>
								<Trash2 class="size-3.5" />
							</Button>
						</form>
					</li>
				{/each}
			</ul>
		</SectionCard>

		<SectionCard
			title="Add a scope"
			description="Onboard a new vocabulary word. It appears in the users page's grant pickers immediately."
			class="xl:sticky xl:top-4"
		>
			<form method="POST" action="?/scopeAdd" class="flex flex-col gap-3" use:enhance>
				<label class="flex flex-col gap-1.5">
					<span class={label}>Scope</span>
					<Input
						name="scope"
						required
						pattern="^[a-z]+:[a-z]+$"
						title="<domain>:<verb>, lowercase"
						placeholder="domain:verb"
					/>
				</label>
				<label class="flex flex-col gap-1.5">
					<span class={label}>Description</span>
					<Input name="description" required placeholder="what this scope opens" />
				</label>
				<p class="font-mono text-[10px] leading-4 text-muted-foreground/70">
					lowercase · one colon · domain:verb
				</p>
				<Button type="submit" variant="primary" class="w-full">
					<Plus class="size-4" aria-hidden="true" />
					Add scope
				</Button>
			</form>
		</SectionCard>
	</div>
</div>
