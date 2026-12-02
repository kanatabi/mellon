<script lang="ts">
	import { cn } from '#lib/utils.js';

	/**
	 * The status label (DESIGN-PORTAL §3.3/§6.3): a compact filled badge, not
	 * a control. The surface is `bg/muted` (the bg/subtle mapping), the label
	 * is 11px Inter, and a 6px dot carries the state so colour is never the
	 * only signal. Tones follow the redesign reference (posts/users frames):
	 * published + positive = the shipped success green, draft + attention =
	 * amber, unpublished + neutral = the quiet ink. The status names are the
	 * post lifecycle; the generic names let other surfaces speak the same
	 * tones. Radius is the documented 4px badge radius (`rounded-sm`): the
	 * 8px radius belongs to interactive chips, and a badge is a label.
	 */
	type Tone = 'published' | 'draft' | 'unpublished' | 'positive' | 'attention' | 'neutral';

	interface Props {
		label: string;
		tone: Tone;
		class?: string;
	}

	let { label, tone, class: className }: Props = $props();

	const DOT: Record<Tone, string> = {
		published: 'bg-diff-add',
		positive: 'bg-diff-add',
		draft: 'bg-accent-amber',
		attention: 'bg-accent-amber',
		unpublished: 'bg-muted-foreground/50',
		neutral: 'bg-muted-foreground/50'
	};
	const LABEL: Record<Tone, string> = {
		published: 'text-foreground',
		positive: 'text-foreground',
		draft: 'text-foreground',
		attention: 'text-foreground',
		unpublished: 'text-muted-foreground',
		neutral: 'text-muted-foreground'
	};
</script>

<span
	data-slot="status-badge"
	data-tone={tone}
	class={cn(
		'inline-flex h-5 w-fit items-center gap-1.5 rounded-sm bg-muted px-2 text-[11px] leading-4 font-medium whitespace-nowrap',
		LABEL[tone],
		className
	)}
>
	<span aria-hidden="true" class={cn('size-1.5 shrink-0 rounded-full', DOT[tone])}></span>
	{label}
</span>
