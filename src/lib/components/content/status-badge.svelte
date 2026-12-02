<script lang="ts">
	import { cn } from '#lib/utils.js';

	/**
	 * The status label (DESIGN-PORTAL §3.3/§6.3): a compact badge, not a
	 * control. The 6px dot carries the state, so colour is never the only
	 * signal; the label stays readable ink.
	 *
	 * Tones follow the redesign reference. Shipped tokens are the nearest
	 * shipped hues, NOT the design cores: published/positive dot =
	 * `--diff-add` (#15803d) and draft/attention = `--accent-amber` (#d97706);
	 * the design's `positive #166534` and `attention #AD4E08` are not shipped
	 * CSS variables (delta recorded in DESIGN-PORTAL §3.1). Quiet tones use
	 * the muted ink.
	 *
	 * Variants: `pill` (the default status chip: 20px, 4px badge radius,
	 * neutral surface on desktop) and `plain` (the users-table dot+label
	 * read, no surface). Below `lg` the pill takes the phone reference's
	 * tone-tinted surface while the label stays ink; desktop keeps the
	 * neutral surface. The 8px radius belongs to interactive chips; this is
	 * a label.
	 */
	type Tone = 'published' | 'draft' | 'unpublished' | 'positive' | 'attention' | 'neutral';

	interface Props {
		label: string;
		tone: Tone;
		/** `pill` is the status chip; `plain` is the dot+label table read. */
		variant?: 'pill' | 'plain';
		class?: string;
	}

	let { label, tone, variant = 'pill', class: className }: Props = $props();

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
	// Phone reference only (below lg): the pill surface carries the tone.
	// The label stays ink above, unlike the ref's tone-coloured label, until
	// a compliant tone-text token ships (amber text is known contrast debt).
	const TINT: Record<Tone, string> = {
		published: 'max-lg:bg-diff-add/10',
		positive: 'max-lg:bg-diff-add/10',
		draft: 'max-lg:bg-accent-amber/10',
		attention: 'max-lg:bg-accent-amber/10',
		unpublished: '',
		neutral: ''
	};
</script>

<span
	data-slot="status-badge"
	data-tone={tone}
	data-variant={variant}
	class={cn(
		'inline-flex w-fit items-center gap-1.5 font-medium whitespace-nowrap',
		variant === 'pill'
			? ['h-5 rounded-sm bg-muted px-2 text-[11px] leading-4', TINT[tone]]
			: 'text-[13px] leading-[18px]',
		LABEL[tone],
		className
	)}
>
	<span aria-hidden="true" class={cn('size-1.5 shrink-0 rounded-full', DOT[tone])}></span>
	{label}
</span>
