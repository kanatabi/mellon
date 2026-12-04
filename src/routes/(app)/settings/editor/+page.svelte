<script lang="ts">
	import { enhance } from '$app/forms';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import SectionCard from '#lib/components/content/section-card.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// The EDITOR section: both writes are autosave (the frame's contract —
	// there is no Save button). `reset:false` still matters: SvelteKit resets
	// form elements after a successful action by default, and that reset
	// (not the cookie) is what made the vim toggle snap back unchecked.
	let saved = $state(true);

	const label = 'text-[10px] leading-4 font-medium tracking-widest text-muted-foreground uppercase';

	function settle() {
		saved = true;
	}

	function autosave(form: HTMLFormElement) {
		saved = false;
		form.requestSubmit();
	}

	const modeLabel = $derived(data.editorMode === 'live' ? 'Live preview' : 'Markdown source');
</script>

<svelte:head>
	<title>Editor · settings · mellon</title>
</svelte:head>

<div class="flex flex-col gap-4">
	<PageHeader title="Editor" subtitle="Changes save automatically. There is no Save button.">
		{#snippet actions()}
			{#if saved}
				<StatusBadge label="All changes saved" tone="positive" />
			{:else}
				<StatusBadge label="Saving…" tone="attention" />
			{/if}
		{/snippet}
	</PageHeader>

	<!-- Frame split 760:320 at 1440 (70.4/29.6); proportional at 1024. -->
	<div
		data-slot="settings-columns"
		class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2.375fr)_minmax(0,1fr)] lg:items-start"
	>
		<div class="flex min-w-0 flex-col gap-4">
			<form
				method="POST"
				action="?/mode"
				class="flex flex-col gap-4"
				use:enhance={() => {
					return async ({ result, update }) => {
						await update({ reset: false });
						if (result.type !== 'failure') settle();
					};
				}}
			>
				<p class={label}>Writing mode</p>
				<div class="grid gap-3 sm:grid-cols-2">
					<label
						class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4 transition-colors has-checked:border-brand has-checked:bg-accent/40"
					>
						<input
							type="radio"
							name="mode"
							value="source"
							checked={data.editorMode !== 'live'}
							class="mt-1 size-4 shrink-0 accent-brand"
							onchange={(e) => autosave(e.currentTarget.form!)}
						/>
						<span class="flex flex-col gap-1">
							<span class="text-sm font-medium">Markdown source</span>
							<span class="text-xs leading-relaxed text-muted-foreground">
								exact markdown, Vim, line numbers and the preview pane
							</span>
						</span>
					</label>
					<label
						class="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4 transition-colors has-checked:border-brand has-checked:bg-accent/40"
					>
						<input
							type="radio"
							name="mode"
							value="live"
							checked={data.editorMode === 'live'}
							class="mt-1 size-4 shrink-0 accent-brand"
							onchange={(e) => autosave(e.currentTarget.form!)}
						/>
						<span class="flex flex-col gap-1">
							<span class="text-sm font-medium">Live preview</span>
							<span class="text-xs leading-relaxed text-muted-foreground">
								Obsidian-style inline rendering; markdown source appears around the cursor
							</span>
						</span>
					</label>
				</div>
				<label
					class="flex items-start justify-between gap-4 rounded-lg border border-border bg-card p-4"
				>
					<span class="flex flex-col gap-1">
						<span class="text-sm font-medium">Center editor when preview is hidden</span>
						<span class="text-xs leading-relaxed text-muted-foreground">
							keep the writing column centered instead of stretching it across the full width
						</span>
					</span>
					<input
						type="checkbox"
						name="center"
						value="1"
						checked={data.editorCenter}
						class="mt-1 size-4 shrink-0 accent-brand"
						onchange={(e) => autosave(e.currentTarget.form!)}
					/>
				</label>
			</form>

			<form
				method="POST"
				action="?/vim"
				class="flex flex-col gap-4"
				use:enhance={() => {
					return async ({ result, update }) => {
						await update({ reset: false });
						if (result.type !== 'failure') settle();
					};
				}}
			>
				<p class={label}>Keybindings</p>
				<label
					class="flex items-start justify-between gap-4 rounded-lg border border-border bg-card p-4"
				>
					<span class="flex flex-col gap-1">
						<span class="text-sm font-medium">Vim keybindings</span>
						<span class="text-xs leading-relaxed text-muted-foreground">
							modal editing in the post editor (normal/insert), desktop viewports only — auto-off
							below lg, where touch editing gets plain mode. IME note: pause vim if you type with an
							input method
						</span>
					</span>
					<input
						type="checkbox"
						name="vim"
						value="1"
						checked={data.vim}
						class="mt-1 size-4 shrink-0 accent-brand"
						onchange={(e) => autosave(e.currentTarget.form!)}
					/>
				</label>
			</form>
		</div>

		<aside class="min-w-0">
			<SectionCard title="Editor at a glance">
				<dl class="flex flex-col gap-2 text-xs">
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Writing mode</dt>
						<dd class="text-right text-foreground">{modeLabel}</dd>
					</div>
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Center editor</dt>
						<dd class="text-right text-foreground">{data.editorCenter ? 'On' : 'Off'}</dd>
					</div>
					<div class="flex items-baseline justify-between gap-3">
						<dt class="text-muted-foreground">Vim</dt>
						<dd class="text-right text-foreground">{data.vim ? 'On' : 'Off'}</dd>
					</div>
				</dl>
				<p class="mt-3 text-[11px] leading-4 text-muted-foreground">
					Wrap and sync live in the editor itself; writing mode, centering and Vim are saved here.
				</p>
			</SectionCard>
		</aside>
	</div>
</div>
