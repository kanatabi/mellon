<script lang="ts">
	import { Info } from 'lucide-svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import { client, errorText } from '#lib/api/client.ts';
	import type { TaskProject } from '#lib/api/types.ts';

	/**
	 * The create-a-project door (the "new project" frame): one name field, an
	 * honest note about what comes next, and the two actions. The caller owns
	 * the flash and the selection; this dialog owns only the write.
	 */
	interface Props {
		onClose: () => void;
		onCreated: (project: TaskProject) => void;
	}

	let { onClose, onCreated }: Props = $props();

	let open = $state(true);
	let name = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let nameInput = $state<HTMLElement | null>(null);

	$effect(() => {
		nameInput?.focus();
	});

	async function submit() {
		const next = name.trim();
		if (!next || busy) return;
		busy = true;
		error = null;
		try {
			const created = await client.taskProjectCreate(next);
			onCreated(created);
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) onClose();
	}}
>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title class="text-xl font-semibold tracking-tight">Create a project</Dialog.Title>
			<Dialog.Description class="text-[13px] leading-relaxed text-muted-foreground">
				A project is its own task set and its own privacy boundary.
			</Dialog.Description>
		</Dialog.Header>

		<form
			class="flex flex-col gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			<label class="flex flex-col gap-1">
				<span class="text-[10px] tracking-widest text-muted-foreground uppercase">
					project name
				</span>
				<Input
					bind:value={name}
					bind:ref={nameInput}
					aria-label="Project name"
					placeholder="e.g. Weekend house"
					autocomplete="off"
					class="text-sm"
				/>
			</label>

			<p
				class="flex items-start gap-2 rounded-md bg-muted/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground"
			>
				<Info class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
				You can invite members, assign roles and add tasks after creating it.
			</p>

			{#if error}
				<p class="text-xs leading-relaxed break-words text-danger" role="alert">{error}</p>
			{/if}

			<Dialog.Footer>
				<Button type="button" variant="quiet" onclick={onClose}>Cancel</Button>
				<Button
					type="submit"
					variant="primary"
					disabled={!name.trim() || busy}
					class="bg-foreground px-4 text-background hover:bg-foreground/90 disabled:opacity-40"
				>
					{busy ? 'Creating…' : 'Create project'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
