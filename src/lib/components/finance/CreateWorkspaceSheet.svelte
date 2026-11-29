<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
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

<Sheet.Root bind:open onOpenChange={(next) => !next && onClose?.()}>
	<Sheet.Content
		side="bottom"
		class="max-h-[80dvh] gap-0 border-border bg-card pb-[calc(1rem+env(safe-area-inset-bottom))]"
	>
		<Sheet.Header class="px-5 pt-3 pb-2">
			<Sheet.Title class="font-sans text-lg font-semibold tracking-tight">New workspace</Sheet.Title
			>
			<Sheet.Description class="font-sans text-xs leading-relaxed text-muted-foreground">
				A workspace is the privacy boundary: its members share plans, budgets and expenses.
			</Sheet.Description>
		</Sheet.Header>

		<form
			class="flex flex-col gap-3 px-5 pb-4"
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
			{#if error}
				<p
					class="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs leading-relaxed break-words text-danger"
					role="alert"
				>
					{error}
				</p>
			{/if}
			<div class="flex items-center justify-end gap-2">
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
		</form>
	</Sheet.Content>
</Sheet.Root>
