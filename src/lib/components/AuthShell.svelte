<script lang="ts">
	import type { Snippet } from 'svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import { toggleMode, themeState } from '#lib/theme-state.svelte.ts';

	/**
	 * The auth gate's shared shell (2026-11-28; full-matrix frame 2026-12-03):
	 * login and setup are one door. Desktop insets the card 32px and splits it
	 * VISUAL LEFT, FORM RIGHT; the phone carries the visual as a band and the
	 * form as a sheet with a 16px top radius.
	 *
	 * The visual is decorative (aria-hidden): token-driven blooms, a grain +
	 * ASCII texture and a floating "console" postcard of INVENTED rows. No API,
	 * no real values. It flips with the theme (light lavender, dark purple).
	 *
	 * Motion is Level 3 (owner call): aurora drift + glass bob + glyph drift +
	 * desktop pointer parallax. Everything animates transform/opacity only;
	 * prefers-reduced-motion freezes a composed static frame.
	 */
	interface Props {
		title: string;
		subtitle: string;
		children: Snippet;
	}

	let { title, subtitle, children }: Props = $props();

	let visualEl: HTMLElement | null = $state(null);
	let raf = 0;

	function onVisualMove(e: PointerEvent) {
		if (e.pointerType !== 'mouse' || !visualEl) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
		const { clientX, clientY } = e;
		if (raf) return;
		raf = requestAnimationFrame(() => {
			raf = 0;
			if (!visualEl) return;
			const r = visualEl.getBoundingClientRect();
			const x = ((clientX - r.left) / r.width - 0.5) * 2;
			const y = ((clientY - r.top) / r.height - 0.5) * 2;
			visualEl.style.setProperty('--mx', x.toFixed(3));
			visualEl.style.setProperty('--my', y.toFixed(3));
		});
	}

	function resetVisual() {
		visualEl?.style.setProperty('--mx', '0');
		visualEl?.style.setProperty('--my', '0');
	}

	$effect(() => {
		return () => {
			if (raf) cancelAnimationFrame(raf);
		};
	});
</script>

<section
	class="relative flex min-h-svh flex-1 flex-col overflow-hidden bg-background lg:justify-center lg:bg-chrome lg:p-8"
>
	<div
		class="relative flex w-full flex-1 flex-col overflow-hidden bg-card lg:grid lg:min-h-0 lg:grid-cols-[1.08fr_1fr] lg:rounded-2xl lg:border lg:border-border"
	>
		<!-- VISUAL. Decorative from top to bottom: the phone band, the desktop
		     left panel. Text color comes from the auth theme vars (ink on the
		     light blooms, white on the dark ones). -->
		<div
			bind:this={visualEl}
			onpointermove={onVisualMove}
			onpointerleave={resetVisual}
			class="auth-visual relative flex shrink-0 flex-col justify-between overflow-hidden px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 lg:min-h-0 lg:p-10"
			aria-hidden="true"
		>
			<div class="auth-parallax"></div>
			<div class="auth-glyphs"></div>
			<div class="auth-grain"></div>

			<div class="relative z-10 flex items-center justify-between gap-3">
				<span
					class="auth-ink font-brand text-[22px] leading-none font-semibold tracking-tight lg:hidden"
				>
					m;
				</span>
				<span class="flex items-center gap-2 lg:gap-2.5">
					<span class="auth-dot size-1.5 rounded-full"></span>
					<span class="auth-muted font-mono text-[9px] tracking-[0.18em] uppercase lg:text-[10px]">
						the estate · one door
					</span>
				</span>
			</div>

			<div class="auth-float relative z-10 mx-auto w-full max-w-[336px] pt-2 lg:py-0">
				<div class="auth-glass">
					<div class="auth-hairline flex items-center justify-between gap-3 border-b pb-2.5">
						<span class="auth-faint font-mono text-[10px] tracking-widest uppercase">workspace</span
						>
						<span class="auth-muted font-mono text-[10px]">production</span>
					</div>
					<div
						class="auth-muted mt-2.5 flex items-center justify-between gap-3 font-mono text-[10px] lg:text-[11px]"
					>
						<span class="auth-faint">api_key</span>
						<span class="tracking-[0.2em]">••••••••</span>
					</div>
					<div
						class="auth-muted mt-1.5 flex items-center justify-between gap-3 font-mono text-[10px] lg:text-[11px]"
					>
						<span class="auth-faint">session_secret</span>
						<span class="tracking-[0.2em]">••••••••</span>
					</div>
					<div
						class="auth-hairline mt-3 flex items-center justify-between gap-3 border-t pt-2.5 font-mono text-[10px] lg:text-[11px]"
					>
						<span class="flex min-w-0 items-center gap-2">
							<span
								class="auth-hairline auth-muted grid size-3.5 shrink-0 place-items-center rounded-sm border text-[8px]"
								>✓</span
							>
							<span class="auth-ink truncate">Review the release</span>
						</span>
						<span
							class="auth-hairline auth-muted shrink-0 rounded-sm border px-1.5 py-0.5 text-[9px] tracking-widest uppercase"
							>high</span
						>
					</div>
					<div
						class="auth-muted mt-1.5 flex items-center justify-between gap-3 font-mono text-[10px] lg:text-[11px]"
					>
						<span class="truncate">Imported draft</span>
						<span class="auth-faint shrink-0">rev 5</span>
					</div>
				</div>
			</div>

			<div class="relative z-10">
				<p
					class="auth-ink font-brand text-[26px] leading-[1.06] font-semibold tracking-tight lg:text-5xl"
				>
					Speak, friend,<br />and enter.
				</p>
				<p
					class="auth-muted mt-1 max-w-[19rem] text-[11px] leading-snug lg:mt-2 lg:max-w-[26rem] lg:text-[13px] lg:leading-relaxed"
				>
					The blog, the vault, and the work<span class="hidden lg:inline">
						· one console for the whole estate</span
					>.
				</p>
				<p
					class="auth-faint mt-1 font-mono text-[9px] tracking-[0.14em] uppercase lg:mt-4 lg:text-[10px]"
				>
					BY J. R. R. TOLKIEN
				</p>
			</div>
		</div>

		<!-- FORM. The only interactive side; theming stays token-native. The
		     phone sheet overlaps the visual band by 16px and rounds its top
		     corners; desktop drops both. -->
		<div
			class="relative z-10 -mt-4 flex flex-1 flex-col rounded-t-2xl bg-card px-4 pt-8 pb-8 sm:px-10 lg:mt-0 lg:rounded-none lg:p-12"
		>
			<header class="hidden items-center justify-between gap-4 lg:flex">
				<span class="font-brand text-2xl leading-none font-semibold tracking-tight"> m; </span>
				<ThemeToggle mode={themeState.resolvedMode} onToggle={toggleMode} />
			</header>

			<div class="flex flex-1 flex-col lg:justify-center">
				<div class="mx-auto w-full max-w-[360px]">
					<h1
						class="font-brand text-[26px] leading-[1.1] font-semibold tracking-tight lg:text-[32px]"
					>
						{title}
					</h1>
					<p class="mt-1.5 text-[13px] leading-relaxed text-muted-foreground lg:text-sm">
						{subtitle}
					</p>
					<div class="mt-6 lg:mt-7">{@render children()}</div>
					<div class="mt-6 flex justify-center lg:hidden">
						<ThemeToggle variant="pill" mode={themeState.resolvedMode} onToggle={toggleMode} />
					</div>
				</div>
			</div>
		</div>
	</div>
</section>
