<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import { focusOnMount } from '#lib/actions.ts';
	import { client, errorText } from '#lib/api/client.ts';

	/**
	 * Onboard an app namespace (DESIGN-PORTAL §4.4: the + App verb lives on
	 * the Vault frames). The copy is page-authored, the validation rules are
	 * lumen's; the dialog only affords the slug. `ondone` hands the created
	 * app and its seeded envs back so the caller can travel to the new path.
	 */
	interface Props {
		onclose: () => void;
		ondone: (app: string, envs: string[]) => void;
	}

	let { onclose, ondone }: Props = $props();

	// regex QUANTIFIERS must be EXPRESSIONS in attributes: a raw {1,31} in a
	// static attr is eaten as a Svelte template interpolation.
	const APP_PATTERN = '^[a-z][a-z0-9\\-]{1,31}$';
	let name = $state('');
	let busy = $state(false);
	let error = $state('');

	async function submit() {
		const app = name.trim();
		if (!app) return;
		busy = true;
		error = '';
		try {
			const res = await client.onboardApp(app);
			ondone(res.app, res.envs);
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}
</script>

<div
	class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
	role="dialog"
	tabindex="-1"
	aria-modal="true"
	aria-label="Onboard app namespace"
	onclick={(e) => e.target === e.currentTarget && onclose()}
	onkeydown={(e) => e.key === 'Escape' && onclose()}
>
	<form
		class="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-2xl"
		onsubmit={(e) => {
			e.preventDefault();
			void submit();
		}}
	>
		<h2 class="text-lg font-semibold">Onboard an app</h2>
		<p class="text-xs leading-relaxed text-muted-foreground">
			creates <code class="text-foreground"
				>kv/{name || '<app>'}/{'{dev, staging, production}'}</code
			>
			as empty bundles. The trio is a default, not a schema, and onboarding never overwrites.
		</p>
		<label class="flex flex-col gap-1">
			<span class="text-xs font-medium tracking-widest text-muted-foreground uppercase"
				>app name</span
			>
			<input
				bind:value={name}
				use:focusOnMount
				required
				pattern={APP_PATTERN}
				title={APP_PATTERN + ' — apps are data: validated slugs, underscores banned'}
				class="rounded-md border border-border bg-transparent px-3 py-2 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
				placeholder="credit"
			/>
		</label>
		{#if error}
			<p class="text-xs text-danger" role="alert">{error}</p>
		{/if}
		<div class="mt-2 flex justify-end gap-2">
			<Button
				type="button"
				variant="quiet"
				class="border-transparent bg-transparent px-3 py-1.5"
				onclick={onclose}
			>
				Cancel
			</Button>
			<Button type="submit" variant="primary" class="px-4 py-1.5" disabled={busy || !name.trim()}>
				{busy ? 'seeding…' : 'onboard'}
			</Button>
		</div>
	</form>
</div>
