<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { FinanceWorkspace } from '#lib/api/types.ts';

	/**
	 * The mobile creation door behind WorkspaceSheet. It owns the write so the
	 * dock's flow never routes through Settings: create, refresh the page data,
	 * and hand the new workspace back for selection.
	 */
	interface Props {
		open?: boolean; // $bindable
		onCreated: (workspace: FinanceWorkspace) => void;
		onClose?: () => void;
	}

	let { open = $bindable(false), onCreated, onClose }: Props = $props();

	let name = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let nameInput = $state<HTMLInputElement | null>(null);

	$effect(() => {
		if (!open) return;
		name = '';
		error = null;
		void tick().then(() => nameInput?.focus());
	});

	async function create() {
		const trimmed = name.trim();
		if (!trimmed || busy) return;
		busy = true;
		error = null;
		try {
			const workspace = await client.financeWorkspaceCreate({ name: trimmed });
			await invalidateAll();
			open = false;
			onCreated(workspace);
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}

	function close() {
		if (busy) return;
		open = false;
	}
</script>

<Dialog.Root bind:open onOpenChange={(next) => !next && onClose?.()}>
	<Dialog.Content class="gap-0 rounded-lg p-0 sm:max-w-md">
		<div class="flex flex-col gap-1 border-b border-border px-5 py-4">
			<Dialog.Title class="font-sans text-xl font-semibold tracking-tight">
				New workspace
			</Dialog.Title>
			<Dialog.Description class="font-sans text-xs leading-relaxed text-muted-foreground">
				Plans, budgets, and members live inside.
			</Dialog.Description>
		</div>

		<form
			class="flex flex-col gap-3 px-5 py-4"
			onsubmit={(e) => {
				e.preventDefault();
				void create();
			}}
		>
			<label class="flex flex-col gap-1.5">
				<span class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
					>Workspace name</span
				>
				<Input
					bind:ref={nameInput}
					bind:value={name}
					placeholder="Family, Personal, …"
					maxlength={80}
					autocomplete="off"
					disabled={busy}
				/>
			</label>
			<p class="text-[10px] leading-relaxed text-muted-foreground">
				You become the admin; invite people after the workspace exists. The base currency is
				inherited from the portal.
			</p>
			{#if error}
				<p
					class="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs leading-relaxed break-words text-danger"
					role="alert"
				>
					{error}
				</p>
			{/if}
			<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
				<span class="text-[10px] text-muted-foreground">no members yet</span>
				<div class="flex items-center gap-2">
					<Button type="button" variant="quiet" class="h-9 rounded-lg px-4" onclick={close}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						class="h-9 rounded-lg px-4"
						disabled={busy || !name.trim()}
					>
						{busy ? 'Creating…' : 'Create workspace'}
					</Button>
				</div>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
