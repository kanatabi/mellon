<script lang="ts" module>
	import { type VariantProps, tv } from 'tailwind-variants';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	// The registry default, reused as the desktop half of every mobile size:
	// a call site can apply `size="mobile*"` unconditionally and the 1024+
	// shell keeps exactly the box it had before (the portal spec puts the
	// 1024 layout on desktop controls).
	const defaultSizeClass =
		'h-8 gap-1.5 rounded-lg px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2';
	const defaultIconClass = 'size-8 rounded-full';

	export const buttonVariants = tv({
		base: "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 border border-transparent bg-clip-padding text-sm font-medium focus-visible:ring-3 aria-invalid:ring-3 active:not-aria-[haspopup]:translate-y-px [&_svg:not([class*='size-'])]:size-4 group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			// size BEFORE variant: tv emits in definition order, and the cast's
			// pill paddings + h-auto must override the registry's h-8/px-2.5 when
			// a cast variant rides the default size (proven in the eval probe).
			// RADIUS LIVES ON THE SIZE, never the base: Tailwind's radius
			// utilities are ordered by scale, so a base `rounded-lg` would beat
			// a variant's `rounded-md` regardless of class order. One radius
			// class per button PER BREAKPOINT keeps the shape deterministic;
			// the mobile sizes' `max-lg` pair is the second breakpoint.
			size: {
				default: defaultSizeClass,
				xs: "h-6 gap-1 rounded-md px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
				lg: 'h-9 gap-1.5 rounded-lg px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
				icon: defaultIconClass,
				'icon-xs': "size-6 rounded-full [&_svg:not([class*='size-'])]:size-3",
				'icon-sm': 'size-7 rounded-full',
				'icon-lg': 'size-9 rounded-full',
				// Mobile targets (portal spec §5.5/§6.1): opt-in per call site,
				// never a global restyle. Each value starts with the desktop box
				// and adds a `max-lg` pair, so it can be applied unconditionally:
				// below 1024 the mobile box wins, at 1024+ the desktop box holds.
				// Visible heights only — 40 primary/secondary/tab, 36 filter/env
				// chip, 44 icon. Each mobile box also carries `max-lg:touch-target`
				// (layout.css): the 44px hit frame and 48dp coarse-pointer slop are
				// an INVISIBLE overlay, so the visible size never grows. All mobile
				// radii are the house 8px except the primary action's 6px, which is
				// a compound below.
				mobile: `${defaultSizeClass} max-lg:h-10 max-lg:touch-target`,
				'mobile-chip': `${defaultSizeClass} max-lg:h-9 max-lg:touch-target`,
				'mobile-icon': `${defaultIconClass} max-lg:size-11 max-lg:touch-target`
			},
			variant: {
				// ── mellon's cast (the 2026-11-27 Linear round): the pill was
				// retired. Text buttons are 8px rectangles (rounded-lg);
				// icon-only controls are circles; tags are 4px (rounded-sm);
				// full circles also mark avatars, count badges and search
				// fields. Colors remain SEMANTIC tokens — `text-primary-
				// foreground` (not text-white) keeps contrast correct on the
				// light-brand dark themes.
				primary:
					'h-auto bg-brand px-4 py-2 text-primary-foreground transition-colors hover:bg-brand/90 active:translate-y-0 disabled:opacity-70',
				quiet:
					// D14 (2026-11-21, owner: "I don't like this kind of button"): the
					// transparent text-chip read as bare text on any surface. The
					// quiet chip gains the PICKER SURFACE — bg-card + the border,
					// the select-trigger's anatomy — so a secondary action reads
					// as a control everywhere it sits.
					'h-auto border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground',
				danger:
					'h-auto border-danger/40 px-3 py-1.5 text-xs text-danger transition-colors hover:bg-danger/10',
				soft: 'h-auto rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground',
				default: 'bg-primary text-primary-foreground hover:bg-primary/80',
				outline:
					'border-border bg-background hover:bg-muted hover:text-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 aria-expanded:bg-muted aria-expanded:text-foreground',
				secondary:
					'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
				ghost:
					'hover:bg-muted hover:text-foreground dark:hover:bg-muted/50 aria-expanded:bg-muted aria-expanded:text-foreground',
				destructive:
					'bg-destructive/10 hover:bg-destructive/20 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/20 text-destructive focus-visible:border-destructive/40 dark:hover:bg-destructive/30',
				link: 'text-primary underline-offset-4 hover:underline'
			}
		},
		// Compound variants emit AFTER the variant block, which is where the
		// mobile box has to live: the cast's padding-sized variants set
		// `h-auto`/`py-2` (primary, quiet, danger, soft) and `soft` sets its
		// own 6px radius. A class on the size alone would lose to those. The
		// `max-lg` prefix is also load-bearing on the primary: a plain
		// `rounded-md` would rewrite the desktop primary to 6px, because
		// tailwind-merge keeps one radius class per element.
		compoundVariants: [
			{ size: 'mobile', class: 'max-lg:h-10' },
			{ size: 'mobile-chip', class: 'max-lg:h-9' },
			{ size: 'mobile-icon', class: 'max-lg:size-11 max-lg:rounded-lg max-lg:p-0' },
			// `soft` is the only construct with its own radius; every other
			// variant inherits the size's 8px, so the primary's 6px stays the
			// sole `max-lg` radius on that pair (no radius-vs-radius order).
			{ variant: 'soft', size: 'mobile', class: 'max-lg:rounded-lg' },
			{ variant: 'soft', size: 'mobile-chip', class: 'max-lg:rounded-lg' },
			{ variant: 'primary', size: 'mobile', class: 'max-lg:rounded-md' }
		],
		defaultVariants: {
			variant: 'default',
			size: 'default'
		}
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
	export type ButtonSize = VariantProps<typeof buttonVariants>['size'];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
		};
</script>

<script lang="ts">
	let {
		class: className,
		variant = 'default',
		size = 'default',
		ref = $bindable(null),
		href = undefined,
		type = 'button',
		disabled,
		children,
		...restProps
	}: ButtonProps = $props();
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? 'link' : undefined}
		tabindex={disabled ? -1 : undefined}
		{...restProps}
	>
		{@render children?.()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		{type}
		{disabled}
		{...restProps}
	>
		{@render children?.()}
	</button>
{/if}
