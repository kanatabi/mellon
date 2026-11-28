<script lang="ts">
	import { Wallet } from 'lucide-svelte';
	import type { PageData } from './$types';

	// M0 shell: the mount + scope + relay are live; the workspace UI lands
	// with M1. The card is intentionally a status surface, not a fake
	// workspace list — an empty list would claim "no workspaces" before the
	// API can answer that question.
	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
</script>

<svelte:head>
	<title>Finance · mellon</title>
</svelte:head>

<section class="flex flex-col gap-5">
	<div class="flex flex-col gap-1">
		<h1 class="text-3xl font-semibold tracking-tight">Finance</h1>
		<p class="text-xs leading-relaxed text-muted-foreground">
			Plan spending, track baskets, and keep savings and debt in one place.
		</p>
	</div>

	<div class="flex flex-col gap-5 rounded-lg border border-border bg-card p-5">
		<div class="flex items-start gap-3">
			<div
				class="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--accent)]"
				style="color: var(--accent-teal)"
			>
				<Wallet size={20} strokeWidth={1.75} />
			</div>
			<div class="flex flex-col gap-1">
				<h2 class="text-base font-semibold">Connected to this environment</h2>
				<p class="max-w-prose text-xs leading-relaxed text-muted-foreground">
					The finance API is mounted on the content plane and answers through the portal relay.
					Workspaces, plans and budgets arrive with the next milestone.
				</p>
			</div>
		</div>

		<dl class="grid gap-3 sm:grid-cols-3">
			<div class="rounded-lg border border-border bg-background p-3">
				<dt class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">API</dt>
				<dd class="mt-1 font-mono text-sm">{data.meta.apiVersion}</dd>
			</div>
			<div class="rounded-lg border border-border bg-background p-3">
				<dt class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
					Currency
				</dt>
				<dd class="mt-1 font-mono text-sm">{data.meta.defaultCurrency}</dd>
			</div>
			<div class="rounded-lg border border-border bg-background p-3">
				<dt class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
					Status
				</dt>
				<dd class="mt-1 flex items-center gap-1.5 text-sm">
					<span class="size-1.5 rounded-full" style="background: var(--accent-teal)"></span>
					Ready
				</dd>
			</div>
		</dl>
	</div>
</section>
