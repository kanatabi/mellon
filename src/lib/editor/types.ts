/**
 * The editor's public vocabulary — shared by MarkdownEditor.svelte, the
 * live-inline decoration layer and the slash-menu helpers.
 *
 * Kept deliberately small: a MODE, a COMMAND shape and the READY API a host
 * receives. Nothing here imports a route, an API client or post state — the
 * editor is a generic writing surface (lumen/mellon doctrine: UI only).
 */
import type { ChangeSpec, EditorState } from '@codemirror/state';

/** `source` = the plain CodeMirror editor; `live` = source + inline preview. */
export type EditorMode = 'source' | 'live';

/**
 * One slash-menu command.
 *
 * Core commands use either `prefix` (a block marker inserted at the start of
 * the line, after indentation — `# `, `- `, `> `…) or `insert` (literal
 * markdown placed at the trigger, with `|` marking the final cursor). Host
 * commands may supply `apply` for anything else and receive the live editor
 * state plus the detected slash range.
 */
export interface EditorCommand {
	id: string;
	title: string;
	/** Right-aligned hint in the menu row (`#`, `- [ ]`, …). */
	hint?: string;
	/** Extra filter words (`h1`, `heading`, `todo`, …). */
	keywords?: string[];
	/** Block prefix inserted at line start (after indentation). */
	prefix?: string;
	/** Literal markdown inserted at the trigger; `|` = cursor marker. */
	insert?: string;
	/** Host escape hatch: compute the edit from the live state. */
	apply?: (state: EditorState, trigger: SlashTrigger) => SlashEdit | null;
}

/** The live slash context: where `/` was typed and what follows it. */
export interface SlashTrigger {
	/** Start offset of the line holding the slash. */
	lineFrom: number;
	/** Offset of the `/` itself (the replacement starts here). */
	from: number;
	/** The cursor — end of the replacement range. */
	to: number;
	/** Text between `/` and the cursor (no whitespace). */
	query: string;
	/** True when only indentation precedes the slash. */
	atBlockStart: boolean;
	/** The line's leading whitespace (preserved by block commands). */
	indent: string;
}

/** A computed edit — a pure description; the caller dispatches it. */
export interface SlashEdit {
	changes: ChangeSpec;
	selection?: { anchor: number; head?: number };
}

/**
 * A markdown template edit, computed OFF the editor (the formatting
 * toolbar's pure brain, `compose/markdown-templates.ts`): replace
 * `[from, to)` with `insert`, then set the selection. Plain offsets over
 * the whole document — no CodeMirror types, so the module stays
 * offline-testable and the editor just dispatches the result.
 */
export interface TemplateEdit {
	from: number;
	to: number;
	insert: string;
	/** Post-edit selection; `head` omitted ⇒ a caret at `anchor`. */
	selection: { anchor: number; head?: number };
}

/**
 * The handle passed to `onReady`. The first six methods are the ones
 * CodeMirrorEditor already exposes (scroll-sync + completion doors); the
 * last three are MarkdownEditor-level conveniences.
 */
export interface EditorReadyApi {
	insertAtCursor: (text: string) => void;
	/** The typing-flavored dispatch — arms the completion sources. */
	type: (text: string) => void;
	openCompletions: () => void;
	topLine: () => number;
	scrollToLine: (line: number) => void;
	getScrollDom: () => HTMLElement | null;
	/** The current main selection: offsets into the whole document plus the
	 *  selected text — the toolbar's read door for computing templates. */
	readSelection: () => { from: number; to: number; text: string };
	/** Re-seat a captured selection (the toolbar's tap snapshot), clamped. */
	restoreSelection: (sel: { from: number; to: number }) => void;
	/** Dispatch a template edit (markdown-templates.ts) and refocus. */
	applyTemplate: (edit: TemplateEdit) => void;
	/** Focus the CodeMirror content. */
	focus: () => void;
	/** The current document (a fresh string). */
	getValue: () => string;
	/** Apply one command at the current slash context; false when none. */
	applyCommand: (command: EditorCommand) => boolean;
}
