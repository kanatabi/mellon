<!--
EmptyState: the "why is this empty and what now" block (DESIGN-PORTAL
§6.4: empty says why and what to do). Centered inside the table card or
any pane; the action row is page-owned buttons.

Props
  icon         optional lucide icon component naming the state
               (search-x for a filtered empty, an inbox for a fresh one).
  title        the state's name, 16px semibold.
  description  the why-and-what-next line, 13px secondary ink.
  action       page-owned action row (buttons), rendered right of center.
-->
<script lang="ts">
	import { SearchX } from 'lucide-svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		icon?: typeof SearchX;
		title: string;
		description?: string;
		action?: Snippet;
	}

	let { icon: Icon, title, description, action }: Props = $props();
</script>

<div
	data-slot="empty-state"
	class="flex flex-col items-center justify-center gap-2.5 px-4 py-5 text-center"
>
	<div class="flex flex-col items-center gap-1">
		{#if Icon}
			<!-- Decorative marker, ink/3 tier: never reading text. -->
			<Icon size={22} aria-hidden="true" class="text-muted-foreground/60" />
		{/if}
		<p class="text-base font-semibold text-foreground">{title}</p>
	</div>
	{#if description}
		<p class="max-w-[360px] text-[13px] leading-[18px] text-muted-foreground">{description}</p>
	{/if}
	{#if action}
		<div class="flex items-center gap-2 pt-1">
			{@render action()}
		</div>
	{/if}
</div>
