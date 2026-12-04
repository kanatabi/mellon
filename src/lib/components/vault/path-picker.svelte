<script lang="ts">
	import { Pin } from 'lucide-svelte';
	import * as Select from '#lib/components/ui/select/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * The Vault path crumb (DESIGN-PORTAL §4.4, the Values/Compare frames):
	 * `app / env` as two quiet selects, then the pin state. Apps are data, so
	 * both lists come from the load's path table; an app switch is the page's
	 * call (Values picks the first env, Compare resets the version pair).
	 * The pin chip is the write-lock story only: pinned at vN, head still
	 * serves reads.
	 */
	interface AppEntry {
		app: string;
		envs: string[];
	}

	interface Props {
		apps: AppEntry[];
		app: string;
		env: string;
		envs?: string[];
		pinnedVersion?: number | null;
		cas?: number;
		onApp: (app: string) => void;
		onEnv: (env: string) => void;
		class?: string;
	}

	let {
		apps,
		app,
		env,
		envs,
		pinnedVersion = null,
		cas = 0,
		onApp,
		onEnv,
		class: className
	}: Props = $props();

	const envList = $derived(envs ?? apps.find((a) => a.app === app)?.envs ?? []);
</script>

<div
	data-slot="vault-path"
	class={cn('flex min-w-0 flex-wrap items-center gap-1 font-mono text-xs', className)}
>
	<Select.Root
		type="single"
		items={apps.map((a) => ({ value: a.app, label: a.app }))}
		value={app}
		onValueChange={(next) => onApp(String(next))}
	>
		<Select.Trigger
			size="sm"
			aria-label="App namespace"
			class="h-8 gap-1 rounded-md border-transparent bg-transparent px-1.5 font-mono text-xs text-foreground hover:bg-accent focus-visible:border-border"
		>
			<Select.Value />
		</Select.Trigger>
		<Select.Content class="min-w-[220px]">
			{#each apps as a (a.app)}
				<Select.Item value={a.app} label={a.app} />
			{/each}
		</Select.Content>
	</Select.Root>

	<span class="text-muted-foreground/50" aria-hidden="true">/</span>

	<Select.Root
		type="single"
		items={envList.map((e) => ({ value: e, label: e }))}
		value={env}
		onValueChange={(next) => onEnv(String(next))}
	>
		<Select.Trigger
			size="sm"
			aria-label="Environment"
			class="h-8 gap-1 rounded-md border-transparent bg-transparent px-1.5 font-mono text-xs text-foreground hover:bg-accent focus-visible:border-border"
		>
			<Select.Value />
		</Select.Trigger>
		<Select.Content>
			{#each envList as e (e)}
				<Select.Item value={e} label={e} />
			{/each}
		</Select.Content>
	</Select.Root>

	{#if pinnedVersion !== null}
		<span
			class="ml-1 inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] {pinnedVersion ===
			cas
				? 'border-brand/30 bg-brand/10 text-brand'
				: 'border-accent-amber/40 bg-accent-amber/10 text-accent-amber'}"
			title="pin is a lock: writes to this path are refused until unpin, reads still serve head"
		>
			<Pin class="size-3" aria-hidden="true" />pinned v{pinnedVersion}
		</span>
	{/if}
</div>
