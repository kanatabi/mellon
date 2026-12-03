<script lang="ts">
	import { cn } from '#lib/utils.js';

	/**
	 * A money field, not a number stepper.
	 *
	 * On focus the raw value is selected for quick replacement. Enter/blur
	 * commits only when the parsed value actually changed; Escape reverts
	 * without committing. `nullable` lets an empty field mean "unset" instead
	 * of zero (the plan-target distinction on the wire).
	 *
	 * `class` lands on the wrapper (an inline-flex box), so callers can size
	 * the control with e.g. `w-32`; it stays inline-level and honors a
	 * right-aligned cell.
	 */
	interface Props {
		value?: number | null;
		currency?: string;
		placeholder?: string;
		disabled?: boolean;
		class?: string;
		variant?: 'default' | 'ghost' | 'cell';
		autoWidth?: boolean;
		minWidth?: number;
		ariaLabel?: string;
		id?: string;
		name?: string;
		nullable?: boolean;
		onCommit?: (value: number | null) => void;
	}

	let {
		value = $bindable(0),
		currency = 'IDR',
		placeholder = '0',
		disabled = false,
		class: className = '',
		variant = 'default',
		autoWidth = false,
		minWidth = 72,
		ariaLabel,
		id,
		name,
		nullable = false,
		onCommit
	}: Props = $props();

	const formatter = new Intl.NumberFormat('id-ID', {
		maximumFractionDigits: 0
	});

	function asNumber(next: number | null | undefined): number {
		return typeof next === 'number' && Number.isFinite(next) ? Math.trunc(next) : 0;
	}

	function format(next: number | null | undefined): string {
		if (next == null || !Number.isFinite(next)) return '';
		return formatter.format(Math.trunc(next));
	}

	function raw(next: number | null | undefined): string {
		if (next == null || !Number.isFinite(next)) return '';
		return String(Math.trunc(next));
	}

	function parse(text: string): number {
		const trimmed = text.trim();
		if (!trimmed) return 0;
		const negative = trimmed.startsWith('-');
		const digits = trimmed.replace(/[^\d]/g, '');
		if (!digits) return 0;
		const parsed = Number(digits);
		if (!Number.isFinite(parsed)) return 0;
		return negative ? -parsed : parsed;
	}

	let text = $state(format(value));
	let focused = $state(false);
	let escaped = $state(false);
	let inputEl = $state<HTMLInputElement | null>(null);
	let measureEl = $state<HTMLSpanElement | null>(null);
	let measured = $state(0);

	$effect(() => {
		const el = inputEl;
		if (!el) return;
		const blur = () => handleBlur();
		el.addEventListener('blur', blur);
		return () => el.removeEventListener('blur', blur);
	});

	$effect(() => {
		if (!focused) text = format(value);
	});

	$effect(() => {
		if (!autoWidth) return;
		const current = text;
		const el = measureEl;
		if (!el) return;
		// The measure span has no currency prefix and no input padding. Reserve
		// the real chrome so a value is never clipped (e.g. 100.000.000).
		const reserve = currency ? 56 : 16;
		measured = Math.max(minWidth, Math.ceil(el.getBoundingClientRect().width) + reserve);
		void current;
	});

	const inputClass = $derived(
		cn(
			'h-9 text-right font-mono text-sm transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50',
			variant === 'ghost'
				? 'rounded-none border-0 border-b border-transparent bg-transparent px-1 focus-visible:border-brand'
				: variant === 'cell'
					? 'h-7 rounded-md border border-border bg-card px-2 text-xs focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/30'
					: 'rounded-lg border border-border bg-card px-2.5 focus-visible:ring-2 focus-visible:ring-brand/40',
			currency ? 'pl-10' : '',
			autoWidth ? '' : 'w-full'
		)
	);

	function handleFocus(event: FocusEvent) {
		focused = true;
		escaped = false;
		const input = event.currentTarget as HTMLInputElement;
		text = raw(value);
		queueMicrotask(() => input.select());
	}

	function handleInput(event: Event) {
		text = (event.currentTarget as HTMLInputElement).value;
	}

	function commit() {
		focused = false;
		if (escaped) {
			escaped = false;
			text = format(value);
			return;
		}
		if (nullable && text.trim() === '') {
			if (value !== null) {
				value = null;
				onCommit?.(null);
			}
			text = '';
			return;
		}
		const parsed = parse(text);
		text = format(parsed);
		const current = nullable && value === null ? null : asNumber(value);
		if (parsed === current) return;
		value = parsed;
		onCommit?.(parsed);
	}

	function handleBlur() {
		commit();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			(event.currentTarget as HTMLInputElement).blur();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			escaped = true;
			text = format(value);
			(event.currentTarget as HTMLInputElement).blur();
		}
	}
</script>

<div class={cn('relative inline-flex items-center', className)}>
	{#if currency}
		<span
			class="pointer-events-none absolute left-2.5 font-mono text-[10px] text-muted-foreground"
			aria-hidden="true">{currency}</span
		>
	{/if}
	<span
		bind:this={measureEl}
		aria-hidden="true"
		class="pointer-events-none invisible absolute px-1 font-mono text-sm whitespace-pre"
		>{text || placeholder}</span
	>
	<input
		{id}
		{name}
		bind:this={inputEl}
		type="text"
		inputmode="numeric"
		autocomplete="off"
		value={text}
		{disabled}
		{placeholder}
		aria-label={ariaLabel}
		class={inputClass}
		style:width={autoWidth ? `${measured}px` : undefined}
		onfocus={handleFocus}
		oninput={handleInput}
		onchange={commit}
		onkeydown={handleKeydown}
	/>
</div>
