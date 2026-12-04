<!--
ErrorState: what failed, what to do next, one retry (DESIGN-PORTAL §6.4).
The component invents nothing: the description and the detail line are the
page's words, with relayed lumen copy rendered verbatim. The detail strip
carries real wire facts (status, request id, timestamp) or is omitted.

Props
  title        what failed, 16px semibold.
  description  the honest story: what failed and what to do next.
  retryLabel   retry button label, default "Try again".
  onRetry      retry action; no button renders when omitted.
  detail       verbatim wire facts, shown in the quiet mono strip.
  action       page-owned quiet actions before the retry
               (e.g. Copy details).
-->
<script lang="ts">
	import { Unplug } from 'lucide-svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		description: string;
		retryLabel?: string;
		onRetry?: () => void;
		detail?: string;
		action?: Snippet;
	}

	let { title, description, retryLabel = 'Try again', onRetry, detail, action }: Props = $props();
</script>

<div
	data-slot="error-state"
	role="alert"
	class="flex flex-col items-center justify-center gap-2.5 px-4 py-5 text-center"
>
	<div class="flex flex-col items-center gap-1">
		<!-- Negative is the failure hue; attention stays a warning marker. -->
		<Unplug size={22} aria-hidden="true" class="text-danger" />
		<p class="text-base font-semibold text-foreground">{title}</p>
	</div>
	<p class="max-w-[360px] text-[13px] leading-[18px] text-muted-foreground">{description}</p>
	<div class="flex items-center gap-2 pt-1">
		{#if action}
			{@render action()}
		{/if}
		{#if onRetry}
			<Button variant="primary" size="mobile" onclick={onRetry}>{retryLabel}</Button>
		{/if}
	</div>
	{#if detail}
		<p class="w-full rounded-md bg-muted p-3 text-left font-mono text-[11px] text-muted-foreground">
			{detail}
		</p>
	{/if}
</div>
