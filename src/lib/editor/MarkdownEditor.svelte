<script lang="ts">
	/**
	 * MarkdownEditor — the generic writing surface.
	 *
	 * `source`: the plain CodeMirrorEditor (exact current behavior — no live
	 * extensions, no slash menu).
	 * `live`: the same editor plus `liveInlineExtension()` and any host
	 * extensions, with the Obsidian-style slash menu overlaid in the wrapper.
	 *
	 * The component imports no post/API code; it only composes the editor and
	 * reports changes/readiness upward.
	 */
	import { EditorView } from '@codemirror/view';
	import type { EditorState, Extension } from '@codemirror/state';
	import { tick } from 'svelte';
	import CodeMirrorEditor from '#lib/components/CodeMirrorEditor.svelte';
	import { liveInlineExtension } from './live-inline.ts';
	import {
		CORE_COMMANDS,
		createSlashWatcher,
		filterCommands,
		findSlashTrigger,
		slashCommandChanges
	} from './slash.ts';
	import type { EditorCommand, EditorMode, EditorReadyApi, SlashTrigger } from './types.ts';

	interface Props {
		/** Markdown source, bindable. */
		value?: string;
		/** `source` (default) or `live`. */
		mode?: EditorMode;
		/** Extra LIVE extensions composed after the inline-preview layer. */
		extensions?: Extension[];
		/** Host commands appended to the core slash-menu set. */
		commands?: EditorCommand[];
		readonly?: boolean;
		/** The user preference (viewport-gated inside CodeMirrorEditor). */
		vim?: boolean;
		wrap?: boolean;
		onchange?: (value: string) => void;
		onReady?: (api: EditorReadyApi) => void;
		class?: string;
	}

	let {
		value = $bindable(''),
		mode = 'source',
		extensions = [],
		commands = [],
		readonly = false,
		vim = false,
		wrap = false,
		onchange = () => {},
		onReady,
		class: cls = ''
	}: Props = $props();

	let wrapperEl: HTMLDivElement | undefined = $state();
	let cmView: EditorView | undefined;

	// ── slash menu state ────────────────────────────────────────────────────
	let slashOpen = $state(false);
	let slashQuery = $state('');
	let slashIndex = $state(0);
	let caretTop = $state(8);
	let caretLeft = $state(8);
	// non-reactive: the signature the user dismissed (Escape/empty backspace)
	let dismissed = '';
	let activeTrigger: SlashTrigger | null = null;

	const allCommands = $derived([...CORE_COMMANDS, ...commands]);
	const filtered = $derived(filterCommands(allCommands, slashQuery));

	$effect(() => {
		if (slashIndex >= filtered.length) slashIndex = Math.max(0, filtered.length - 1);
	});

	$effect(() => {
		if (mode !== 'live' && slashOpen) closeMenu();
	});

	function signature(trigger: SlashTrigger): string {
		return `${trigger.from}:${trigger.query}`;
	}

	function closeMenu(dismiss = false) {
		if (dismiss && activeTrigger) dismissed = signature(activeTrigger);
		slashOpen = false;
		slashQuery = '';
		slashIndex = 0;
		activeTrigger = null;
	}

	function placeCaret(view: EditorView, pos: number) {
		try {
			const coords = view.coordsAtPos(pos);
			const rect = wrapperEl?.getBoundingClientRect();
			if (coords && rect) {
				caretTop = Math.max(4, coords.bottom - rect.top + 4);
				caretLeft = Math.max(4, coords.left - rect.left);
				return;
			}
		} catch {
			// happy-dom / offscreen: fall through to the static corner
		}
		caretTop = 8;
		caretLeft = 8;
	}

	function handleEditorUpdate(state: EditorState, view: EditorView, docChanged: boolean) {
		cmView = view;
		const trigger = findSlashTrigger(state);
		if (!trigger) {
			if (slashOpen) closeMenu();
			return;
		}
		// Moving the caret while closed must not pop the menu open.
		if (!docChanged && !slashOpen) return;
		const sig = signature(trigger);
		if (dismissed === sig) return;
		if (docChanged) dismissed = '';

		const wasOpen = slashOpen;
		activeTrigger = trigger;
		slashOpen = true;
		slashQuery = trigger.query;
		if (!wasOpen) slashIndex = 0;
		placeCaret(view, trigger.to);
	}

	const slashWatcher = createSlashWatcher((state, view, docChanged) =>
		handleEditorUpdate(state, view, docChanged)
	);

	// Stable extension array: source mode ships NONE of the live layers.
	const editorExtensions = $derived(
		mode === 'live' ? [...extensions, liveInlineExtension(), slashWatcher] : extensions
	);

	function applyCommand(command: EditorCommand): boolean {
		const view = cmView;
		if (!view) return false;
		const trigger = findSlashTrigger(view.state);
		if (!trigger) return false;
		const edit = slashCommandChanges(view.state, command, trigger);
		if (!edit) return false;
		view.dispatch({ changes: edit.changes, selection: edit.selection });
		closeMenu();
		view.focus();
		return true;
	}

	function applyActive() {
		const command = filtered[slashIndex];
		if (command) applyCommand(command);
	}

	function moveActive(delta: number) {
		const count = filtered.length;
		if (!count) return;
		slashIndex = (slashIndex + delta + count) % count;
	}

	function onKeydown(event: KeyboardEvent) {
		if (!slashOpen) return;
		switch (event.key) {
			case 'Escape':
				event.preventDefault();
				event.stopPropagation();
				closeMenu(true);
				return;
			case 'ArrowDown':
				event.preventDefault();
				event.stopPropagation();
				moveActive(1);
				return;
			case 'ArrowUp':
				event.preventDefault();
				event.stopPropagation();
				moveActive(-1);
				return;
			case 'Enter':
				event.preventDefault();
				event.stopPropagation();
				applyActive();
				return;
			case 'Backspace': {
				const trigger = cmView ? findSlashTrigger(cmView.state) : null;
				if (!trigger || trigger.query === '') {
					// cancel the menu and remove the typed slash in one go
					event.preventDefault();
					event.stopPropagation();
					if (cmView && trigger) {
						cmView.dispatch({ changes: { from: trigger.from, to: trigger.to, insert: '' } });
					}
					closeMenu(true);
				}
			}
		}
	}

	type CoreReadyApi = Omit<EditorReadyApi, 'focus' | 'getValue' | 'applyCommand'>;

	async function handleReady(api: CoreReadyApi) {
		await tick();
		cmView = wrapperEl ? (EditorView.findFromDOM(wrapperEl) ?? undefined) : undefined;
		onReady?.({
			...api,
			focus: () => cmView?.focus(),
			getValue: () => cmView?.state.doc.toString() ?? value,
			applyCommand
		});
	}
</script>

<div
	bind:this={wrapperEl}
	class="relative flex h-full min-h-0 flex-col {cls}"
	onkeydowncapture={onKeydown}
>
	<div class="min-h-0 grow">
		<CodeMirrorEditor
			bind:value
			onchange={(next) => onchange(next)}
			{vim}
			{wrap}
			{readonly}
			extraExtensions={editorExtensions}
			onReady={handleReady}
			class="h-full"
		/>
	</div>

	{#if slashOpen && filtered.length > 0}
		<!-- The slash palette: a popover overlay anchored to the caret when the
		     browser can measure one, static in the corner otherwise. -->
		<div
			class="absolute z-50 max-h-64 w-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
			style:top={`${caretTop}px`}
			style:left={`min(${caretLeft}px, calc(100% - 16rem))`}
			role="listbox"
			aria-label="Insert block"
		>
			<div
				class="px-2 py-1 text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
			>
				Insert
			</div>
			{#each filtered as command, index (command.id)}
				<button
					type="button"
					role="option"
					aria-selected={index === slashIndex}
					class="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors {index ===
					slashIndex
						? 'bg-accent text-foreground'
						: 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'}"
					onmousedown={(event) => event.preventDefault()}
					onclick={() => {
						slashIndex = index;
						applyActive();
					}}
				>
					<span class="min-w-0 truncate">{command.title}</span>
					{#if command.hint}
						<span class="shrink-0 font-mono text-[11px] text-muted-foreground">{command.hint}</span>
					{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* Live-preview typography. The classes are created by decorations inside
	   CodeMirror, so they must be :global. Colors stay on the token layer. */
	:global(.cm-live-h1) {
		font-size: 1.6em;
		font-weight: 700;
		line-height: 1.3;
	}
	:global(.cm-live-h2) {
		font-size: 1.35em;
		font-weight: 700;
		line-height: 1.35;
	}
	:global(.cm-live-h3) {
		font-size: 1.15em;
		font-weight: 700;
		line-height: 1.4;
	}
	:global(.cm-live-strong) {
		font-weight: 700;
	}
	:global(.cm-live-em) {
		font-style: italic;
	}
	:global(.cm-live-strike) {
		text-decoration: line-through;
		opacity: 0.75;
	}
	:global(.cm-live-code) {
		border-radius: 3px;
		background: color-mix(in oklab, var(--cue-code) 14%, transparent);
		padding: 0 0.15em;
	}
	:global(.cm-live-link) {
		color: var(--cue-link);
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	:global(.cm-live-image) {
		color: var(--cue-link);
	}
	:global(.cm-live-list) {
		padding-left: 0.25em;
	}
	:global(.cm-live-list-mark) {
		color: var(--cue-list);
		font-weight: 700;
	}
	:global(.cm-live-bullet) {
		color: var(--cue-list);
		font-weight: 700;
	}
	:global(.cm-live-task) {
		color: var(--cue-list);
		font-weight: 700;
	}
	:global(.cm-live-task-checked) {
		color: var(--muted-foreground);
	}
	:global(.cm-live-quote) {
		border-left: 2px solid var(--cue-quote);
		background: color-mix(in oklab, var(--cue-quote) 7%, transparent);
		padding-left: 0.75em;
		color: var(--muted-foreground);
		font-style: italic;
	}
	:global(.cm-live-codeblock) {
		background: color-mix(in oklab, var(--cue-code) 7%, transparent);
	}
	:global(.cm-live-hr) {
		border-bottom: 1px solid var(--border);
	}
</style>
