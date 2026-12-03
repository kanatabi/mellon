<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { Unplug } from 'lucide-svelte';

	const isDev = import.meta.env.DEV;

	/** Calm, keyboard-first error state shared by both boundaries
	 *  (DESIGN-PORTAL §6.4 state grammar): the status numeral is the brand
	 *  face, the title says what happened, the line says what to do next and
	 *  the primary action is the honest way forward. Red is the failure hue
	 *  for the backend state, matching the list-state error. */
	let {
		status,
		message = '',
		stack = '',
		onSearch
	}: {
		status: number;
		message?: string;
		stack?: string;
		/** Opens the shell's command palette; only the in-shell boundary can
		 *  provide it (the unshelled one has no palette behind it). */
		onSearch?: () => void;
	} = $props();

	// A fetch failure surfaces as 500 with "lumen unreachable" — say the
	// honest thing instead of pretending the server had a bad day.
	const unreachable = $derived(/\bunreachable\b/i.test(message));

	const copy = $derived(
		status === 401
			? {
					title: 'Session ended',
					body: 'The portal no longer trusts this session. It expired, or was revoked from elsewhere.'
				}
			: status === 404
				? {
						title: 'This path is not in the estate.',
						body: 'The route may have moved, or your scopes may not grant it.'
					}
				: status === 409
					? {
							title: 'Write conflict',
							body: 'Someone saved first. The server refused to clobber it. Reload to work from the current state.'
						}
					: status === 429 || unreachable || status === 503
						? {
								title: 'lumen is not answering',
								body: 'The console reads and writes through lumen. Nothing works until it is reachable again.'
							}
						: {
								title: 'Something went sideways',
								body: 'The console hit an unexpected error. The desk and palette still work; retry this page first.'
							}
	);

	const warn = $derived(status >= 429 || unreachable);
	const primary = $derived(
		status === 401
			? { label: 'Sign in again', run: () => goto('/login') }
			: warn
				? { label: 'Retry', run: () => invalidateAll() }
				: { label: 'Back to Home', run: () => goto('/') }
	);
</script>

<div
	class="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-6 py-16 text-center"
>
	{#if warn}
		<Unplug class="mb-3 size-5 text-danger" aria-hidden="true" />
	{/if}

	<p class="font-brand text-6xl leading-none font-semibold tracking-tight tabular-nums">
		{status}
	</p>

	<h1 class="mt-3 text-base font-semibold tracking-tight">{copy.title}</h1>
	<p class="mt-1.5 max-w-sm text-[13px] leading-[18px] text-muted-foreground">{copy.body}</p>

	<div class="mt-6 flex items-center gap-2">
		<!-- svelte-ignore a11y_autofocus -->
		<button
			class="h-8 rounded-md bg-foreground px-3 text-xs font-medium text-background transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
			autofocus
			onclick={primary.run}
		>
			{primary.label}
		</button>
		{#if primary.label !== 'Back to Home'}
			<button
				class="h-8 rounded-md border border-border px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
				onclick={() => goto('/')}
			>
				Back to Home
			</button>
		{:else if onSearch}
			<button
				class="h-8 rounded-md border border-border bg-card px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
				onclick={onSearch}
			>
				Open search
			</button>
		{/if}
	</div>

	{#if warn && isDev}
		<p class="mt-1 font-mono text-[11px] text-muted-foreground/80">
			dev loop: <span class="select-all">cd ../lumen && make dev</span>
		</p>
	{/if}

	{#if isDev && (message || stack)}
		<details class="mt-4 w-full text-left">
			<summary class="cursor-pointer font-mono text-[11px] text-muted-foreground/70">
				diagnostics (dev only)
			</summary>
			<pre
				class="mt-2 max-h-40 overflow-y-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap text-muted-foreground">{message}{#if stack}\n\n{stack}{/if}</pre>
		</details>
	{/if}
</div>
