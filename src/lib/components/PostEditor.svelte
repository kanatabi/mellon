<script lang="ts">
	import { goto, beforeNavigate } from '$app/navigation';
	import {
		ArrowLeft,
		ClipboardCopy,
		Download,
		EllipsisVertical,
		FileCog,
		FileText,
		ImagePlus,
		PanelRightClose,
		PanelRightOpen,
		Printer,
		WrapText,
		ArrowLeftRight
	} from 'lucide-svelte';
	import { onMount, tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import SectionCard from '#lib/components/SectionCard.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import { postSections } from '#lib/sections.svelte.ts';
	import { reorderable } from '#lib/drag-reorder.ts';
	import {
		AlignLeft,
		CalendarDays,
		Link as LinkIcon,
		Tags as TagsIcon,
		Image,
		History,
		Send
	} from 'lucide-svelte';
	import MarkdownEditor from '#lib/editor/MarkdownEditor.svelte';
	import { createBlockDragExtension } from '#lib/editor/block-drag.ts';
	import { createImageUploadExtension } from '#lib/editor/image-upload.ts';
	import { editorWidgetsExtensions } from '#lib/editor/widgets/index.ts';
	import type { TemplateEdit } from '#lib/editor/types.ts';
	import { uploadPhoto } from '#lib/photo-upload.ts';
	import Combobox from '#lib/components/Combobox.svelte';
	import Confirm from '#lib/components/Confirm.svelte';
	import Skeleton from '#lib/components/ui/skeleton/skeleton.svelte';
	import DatePicker from '#lib/components/DatePicker.svelte';
	import DeleteDialog from '#lib/components/DeleteDialog.svelte';
	import ImagePicker from '#lib/components/ImagePicker.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import { editorRail } from '#lib/rails.svelte.ts';
	import { renderMermaid } from '#lib/mermaid-preview.ts';
	import { patchPreview } from '#lib/preview/preview-diff.ts';
	import { flash } from '#lib/flash.svelte.ts';
	import { themeState } from '#lib/theme-state.svelte.ts';
	import { ApiError, client, preview } from '#lib/api/client.ts';
	import {
		NEW_POST_BUFFER,
		createEditScheduler,
		localStoragePostEditStore,
		sameDraft,
		type PendingEdit
	} from '#lib/pending-edit.ts';
	import { CONFIRM_FIELDS, changedConfirmFields, toDraft } from '#lib/post-diff.ts';
	import SaveConfirmDialog from '#lib/components/SaveConfirmDialog.svelte';
	import RecoveredBanner from '#lib/components/compose/RecoveredBanner.svelte';
	import FormattingToolbar, {
		type ToolbarAction
	} from '#lib/components/compose/FormattingToolbar.svelte';
	import LinkSheet from '#lib/components/compose/LinkSheet.svelte';
	import {
		boldEdit,
		heading2Edit,
		italicEdit,
		linkEdit,
		listEdit,
		quoteEdit
	} from '#lib/compose/markdown-templates.ts';
	import { trackKeyboardInset } from '#lib/compose/keyboard-inset.ts';
	import { setPageCommands, setPhotoTask } from '#lib/page-commands.svelte.ts';
	import { editField, stateToggle, vocabSubmenu } from '#lib/command-kit.ts';
	import type { Command } from '#lib/commands.ts';
	import type {
		AdminPhoto,
		PostDraft,
		PostStatus,
		PostDetailAdmin,
		TagCount
	} from '#lib/api/types.ts';
	import { slugify } from '#lib/slug.ts';
	import { bumpRecent } from '#lib/recent.ts';
	import { buildLineMap, lineForOffset, offsetForLine, type LineMap } from '#lib/preview-sync.ts';

	interface Props {
		/** Absent ⇒ create mode: the first save POSTs, then the URL adopts the slug. */
		post?: PostDetailAdmin;
		tags: TagCount[];
		photos: AdminPhoto[];
		vim: boolean;
		/** Autosave staleness bound in seconds (EDITOR_AUTOSAVE_SECONDS via page data). */
		autosaveSeconds?: number;
		editorMode?: 'source' | 'live';
		editorCenter?: boolean;
	}

	let {
		post,
		tags,
		photos,
		vim,
		autosaveSeconds = 60,
		editorMode = 'source',
		editorCenter = true
	}: Props = $props();

	const editorExtensions = $derived(
		editorMode === 'live'
			? [
					createBlockDragExtension(),
					...editorWidgetsExtensions(),
					createImageUploadExtension({
						upload: (file) => uploadPhoto(file),
						onNotice: (notice) => flash({ kind: notice.kind, title: notice.message })
					})
				]
			: []
	);

	const STARTER = `# Untitled

One paragraph that earns its keep.

\`\`\`mermaid
flowchart LR
    idea --> draft --> publish
\`\`\`
`;

	// seed-once: the editor OWNS its copy after mount (server data is the
	// initial doc; save/publish update the local mirrors below).
	// svelte-ignore state_referenced_locally
	const seed = post;
	let draft = $state<PostDraft>(
		seed
			? {
					slug: seed.slug,
					title: seed.title,
					subtitle: seed.subtitle,
					preview: seed.preview,
					date: seed.date,
					tags: seed.tags,
					content: seed.content,
					thumbnail: seed.thumbnail
				}
			: {
					slug: '',
					title: '',
					subtitle: '',
					preview: '',
					date: new Date().toISOString().slice(0, 10),
					tags: [],
					content: STARTER,
					thumbnail: null
				}
	);
	let isNew = $derived(seed === undefined);
	let rev = $state(seed?.rev ?? 0);
	// The confirm's comparison baseline: the LAST SAVED draft (rev `rev`).
	// It starts at mount and advances on every successful save, so the gate
	// lists only unsaved changes ("since rev 8" must not also list a field
	// saved in rev 8). Create mode has no head until the first save.
	let head = $state<PostDraft | null>(seed ? toDraft(seed) : null);
	let status = $state<PostStatus>(seed?.status ?? 'draft');
	let updatedAt = $state(seed?.updatedAt ?? null);
	let publishedAt = $state(seed?.publishedAt ?? null);
	let dirty = $state(false);
	let slugTouched = $state(false);
	// The desktop pane mode (DESIGN-PORTAL §6.2 segmented Write/Split/Preview).
	// Below 43rem the same document is read through the compose bar's tabs;
	// this state only decides the wide layout, so the mobile tabs keep both
	// panes mounted and the switch instant.
	let paneMode = $state<'write' | 'split' | 'preview'>('split');
	const showPreview = $derived(paneMode !== 'write');
	const previewOnly = $derived(paneMode === 'preview');
	let html = $state('');
	let saving = $state(false);

	// ── Local autosave (the pending-edit port) ──
	// The buffer never touches the network — explicit save stays the ONLY
	// server path (the §7 parity doctrine). The port keeps the swap to a
	// future lumen working-copy a constructor argument, not a rewrite.
	const editStore = localStoragePostEditStore();
	// the autosave indicator's stamp: the last LANDED buffer write (not the
	// last keystroke — the idle window is honestly "unsaved" until it fires)
	let lastLocalSave = $state<number | null>(null);
	// the knob is static per mount — the page seeds it once;
	// svelte-ignore state_referenced_locally
	const scheduler = createEditScheduler({
		seconds: autosaveSeconds,
		current: () =>
			dirty
				? {
						slug: isNew ? NEW_POST_BUFFER : draft.slug,
						baseRev: rev,
						at: Date.now(),
						draft: $state.snapshot(draft)
					}
				: null,
		store: editStore,
		onWrite: (edit) => (lastLocalSave = edit.at)
	});
	// Every draft mutation (re)arms the idle timer while dirty; going clean
	// (save/publish succeeded) cancels any pending write. Dependency reads
	// WITHOUT $state.snapshot — the snapshot deep-cloned the WHOLE draft on
	// every keystroke purely for tracking; the fire-time current() clones
	// lazily, which is the only place the copy is needed.
	$effect(() => {
		void draft.title;
		void draft.subtitle;
		void draft.preview;
		void draft.date;
		void draft.tags;
		void draft.content;
		void draft.thumbnail;
		if (!dirty) {
			scheduler.stop();
			return;
		}
		scheduler.schedule();
	});
	// Crash/close flush: localStorage writes are synchronous, so a pagehide
	// flush catches the tab that closes before the idle timer can fire.
	$effect(() => {
		const onHide = () => scheduler.flush();
		window.addEventListener('pagehide', onHide);
		return () => window.removeEventListener('pagehide', onHide);
	});
	onMount(() => () => scheduler.stop());

	// Restore-on-mount: a buffer that differs from the clean editor is
	// recovered work — banner it. One that MATCHES (a save raced the unload)
	// is noise, dropped silently.
	let restorable = $state<PendingEdit | null>(null);
	let restorableStale = $state(false);
	onMount(() => {
		void (async () => {
			const slug = isNew ? NEW_POST_BUFFER : (seed?.slug ?? '');
			const stored = await editStore.read(slug);
			if (!stored) return;
			if (!dirty && sameDraft(stored.draft, draft)) {
				await editStore.clear(slug);
				return;
			}
			restorable = stored;
			restorableStale = stored.baseRev !== rev;
		})();
	});
	async function restoreBuffer() {
		if (!restorable) return;
		draft = { ...restorable.draft, tags: [...restorable.draft.tags] };
		restorable = null;
		restorableStale = false;
		dirty = true; // the buffer IS unsaved work — restore lands dirty
	}
	async function discardBuffer() {
		await editStore.clear(bufferSlug);
		restorable = null;
		restorableStale = false;
	}
	const bufferSlug = $derived(isNew ? NEW_POST_BUFFER : draft.slug);

	$effect(() => editorRail.init());
	$effect(() => postSections.init());

	// item #2: slug auto-derives from the title until the author edits it by
	// hand. Only meaningful pre-create — a shipped slug never changes (URL
	// stability; lumen §8 has no rename verb by design).
	let lastAuto = $state('');
	$effect(() => {
		if (slugTouched || !isNew) return;
		const s = slugify(draft.title);
		if (!draft.slug || draft.slug === lastAuto) {
			draft.slug = s;
			lastAuto = s;
		}
	});

	// ── Synced scrolling (owner round 2026-11-21): the editor's viewport and
	// the preview track each other through SOURCE-LINE anchors (the pipeline's
	// data-source-lines), never percentages — fences/diagrams break ratio
	// mapping. Two-way with a suppression latch; direction follows the pane
	// being scrolled. A taste, persisted (`mellon.syncscroll`), toggled in
	// the meta bar — meaningful only when both panes are VISIBLE (the lg+
	// split; below it the panes are tabs). The map is plain (non-reactive) —
	// rebuilt after each preview swap; handlers read it fresh. ──
	let syncScroll = $state(true);
	let lineMap: LineMap | null = null;
	let syncing: 'editor' | 'preview' | null = null;
	let settleTimer: ReturnType<typeof setTimeout>;
	let rafPending = false;

	function setSyncScroll(next: boolean) {
		syncScroll = next;
		localStorage.setItem('mellon.syncscroll', next ? '1' : '0');
	}
	function settle() {
		clearTimeout(settleTimer);
		settleTimer = setTimeout(() => (syncing = null), 150);
	}
	function rebuildLineMap() {
		if (!previewEl || !html) {
			lineMap = null;
			return;
		}
		lineMap = buildLineMap(previewEl);
	}
	function syncFromEditor() {
		if (!syncScroll || !previewLive || !lineMap || !editorApi || syncing === 'preview') return;
		syncing = 'editor';
		if (rafPending) return;
		rafPending = true;
		requestAnimationFrame(() => {
			rafPending = false;
			if (lineMap && editorApi && previewEl) {
				// The fractional line is the contract in BOTH modes: rounding it
				// made the chase visibly steppy without making it faster (owner
				// report 2026-12-01). Widget heights are the line map's job, not
				// the scroll handler's.
				previewEl.scrollTop = offsetForLine(lineMap, editorApi.topLine());
			}
		});
		settle();
	}
	function syncFromPreview() {
		if (!syncScroll || !previewLive || !lineMap || !editorApi || syncing === 'editor') return;
		syncing = 'preview';
		// the frame coalescing (the editor direction's twin): the preview's
		// scroll events coalesce to ONE editor assignment per frame
		if (rafPending) return;
		rafPending = true;
		requestAnimationFrame(() => {
			rafPending = false;
			if (lineMap && editorApi && previewEl) {
				// Fractional in both modes — the editor's twin of the rule above.
				editorApi.scrollToLine(lineForOffset(lineMap, previewEl.scrollTop));
			}
		});
		settle();
	}

	// ── Mobile pane tabs (owner call 2026-11-08): below lg, editor and preview
	// swap as tabs instead of stacking — a long post must never force a scroll
	// to read the render. Both panes stay MOUNTED (instant switch, selection
	// and diagrams survive); `max-lg:` classes hide the inactive one so the
	// state is viewport-independent and hydration-safe (no media-query JS), and
	// visibility:hidden removes it from tab order and the a11y tree.
	let editorTab = $state<'write' | 'preview'>('write');
	let writeTabBtn = $state<HTMLButtonElement | undefined>();
	let previewTabBtn = $state<HTMLButtonElement | undefined>();
	function setTab(t: 'write' | 'preview', refocus = true) {
		editorTab = t;
		localStorage.setItem('mellon.tab.editor', t);
		if (refocus) (t === 'write' ? writeTabBtn : previewTabBtn)?.focus();
	}
	/** The wide-layout switch. Preview mode still leaves the editor mounted
	 *  (the return trip keeps selection and history); the pane is hidden from
	 *  layout and from the a11y tree via the container classes, never unmounted. */
	function setPaneMode(mode: 'write' | 'split' | 'preview') {
		paneMode = mode;
		if (mode === 'write') setTab('write', false);
		else if (mode === 'preview') setTab('preview', false);
	}
	onMount(() => {
		// open-recent: the cookie write moved here from the page load (a
		// streamed shell cannot set cookies) — same one-behind semantics
		if (!isNew) bumpRecent(draft.slug, draft.title);
		const stored = localStorage.getItem('mellon.tab.editor');
		if (stored === 'preview') editorTab = 'preview'; // adopt AFTER hydration
		if (localStorage.getItem('mellon.wrap') === '0') wrapped = false;
		// synced scroll: the taste + the preview-side listener (the editor
		// side attaches through onReady's scroll handle; both nodes die with
		// the component)
		if (localStorage.getItem('mellon.syncscroll') === '0') syncScroll = false;
		previewEl?.addEventListener('scroll', syncFromPreview);
	});

	// Line wrap: a plain toggle in the meta bar (all viewports), state owned
	// here, applied by the editor through the `wrap` prop.
	let wrapped = $state(true);
	function toggleWrap() {
		wrapped = !wrapped;
		localStorage.setItem('mellon.wrap', wrapped ? '1' : '0');
	}

	// Bottom-sheet rail (phones & tablets): the trigger is a chip in the
	// pane-controls row — NOT a floating FAB, which occluded the status bar
	// (owner screenshot 2026-11-08). Triggers occupy layout, never hover it.
	let railSheet = $state(false);
	let railSheetTrigger = $state<HTMLElement | null>(null);
	/** The phone bar and the tablet header are two doors to one sheet; the
	 *  clicked control becomes the focus-return target, so the hidden twin
	 *  never steals focus when the sheet closes. */
	function openRailSheet(el: HTMLElement) {
		railSheetTrigger = el;
		railSheet = true;
	}

	// Media picker: ONE dialog for cover + body embeds (owner call), opened
	// from the editor bands or the rail media section. `insert` mode writes
	// through the CodeMirror handle — the docChanged listener does the rest
	// (value, dirty, preview — all for free).
	// the cover that has ACTUALLY decoded — until then the preview box shimmers,
	// and the sweep STOPS once it paints (the ::after overlays the img: leaving
	// the class on meant a permanent gloss — owner screenshot, right it did).
	let coverDecoded: string | null = $state(null);
	let coverImgEl: HTMLImageElement | undefined = $state();
	$effect(() => {
		// cached reloads never fire onload — complete+decoded is caught here
		if (coverImgEl && coverImgEl.complete && coverImgEl.naturalWidth > 0) {
			coverDecoded = draft.thumbnail;
		}
	});
	let coverReady = $derived(coverDecoded != null && coverDecoded === draft.thumbnail);
	let pickerMode = $state<'thumbnail' | 'insert' | 'upload' | 'upload-cover' | null>(null);
	let editorApi:
		| {
				insertAtCursor: (text: string) => void;
				topLine: () => number;
				scrollToLine: (line: number) => void;
				getScrollDom: () => HTMLElement | null;
				readSelection: () => { from: number; to: number; text: string };
				restoreSelection: (sel: { from: number; to: number }) => void;
				getValue: () => string;
				applyTemplate: (edit: TemplateEdit) => void;
		  }
		| undefined;
	// Preview stays live while visible on desktop or when the phone's preview
	// tab is armed (the hidden tab keeps rendering ahead of the switch — that
	// is what makes it instant).
	const previewLive = $derived(showPreview || editorTab === 'preview');

	// ── The compose typing state (DESIGN-PORTAL §5.4) ──
	// The body editor holds focus ⇒ the formatting toolbar replaces the
	// compose bar (the OS keyboard owns everything below it; the app never
	// draws one). focusin/focusout ride the write pane: CodeMirror's content
	// is the only focusable inside, and the toolbar's buttons swallow
	// mousedown so a template tap never blurs the editor.
	let editorFocused = $state(false);
	// The OS keyboard's overlap with the compose column — the column pads by
	// exactly its OWN overlap (its bottom is 36px above the layout viewport
	// bottom inside the shell's margin/padding), so the bottom band's edge
	// lands ON the keyboard, not 48–70px above it. Zero on desktop.
	let keyboardInset = $state(0);
	let composeCol = $state<HTMLElement>();
	$effect(() => {
		const anchor = () => composeCol?.getBoundingClientRect().bottom ?? null;
		return trackKeyboardInset((px) => (keyboardInset = px), anchor);
	});

	// The link sheet's frozen context: the selection captured at OPEN time.
	// The sheet is modal, so the editor's selection cannot move while it is
	// up; applying at insert uses the captured offsets, never a re-read.
	let linkSheet = $state(false);
	let linkSelection = $state<{ from: number; to: number; text: string }>({
		from: 0,
		to: 0,
		text: ''
	});

	function applyTemplate(edit: TemplateEdit) {
		editorApi?.applyTemplate(edit);
		// the docChanged listener does the rest: value, dirty, preview — all
		// for free, exactly like the image picker's insertions
	}

	// THE TAP SNAPSHOT (owner QA, 2026-12-03): a phone tap on the toolbar
	// blurs the editor on the way to `click`, and some mobile browsers collapse
	// the contenteditable selection to offset 0 in that handoff — the template
	// then landed at the document's FIRST line ("inserts at first line, not
	// caret"). Capture on the first contact (pointer/touch/mouse down, before
	// the blur) and answer from that snapshot, restoring it on the editor
	// before the template is applied.
	let toolbarSelection: { from: number; to: number; text: string } | null = null;
	function captureToolbarSelection() {
		toolbarSelection = editorApi?.readSelection() ?? null;
	}
	/** The template brain wants the WHOLE document plus offsets
	 *  (markdown-templates.ts), while the read door answers the selection's
	 *  text for the link prefill — bridge the two here, once. */
	function docSelection(sel: { from: number; to: number }) {
		return { text: editorApi?.getValue() ?? draft.content, from: sel.from, to: sel.to };
	}
	function applyToolbar(action: ToolbarAction) {
		const sel = toolbarSelection ?? editorApi?.readSelection();
		toolbarSelection = null;
		if (!sel) return;
		// the editor may have lost the selection during the tap — put it back
		// so image/link flows (which read the live cursor) land at the caret
		editorApi?.restoreSelection(sel);
		const doc = docSelection(sel);
		switch (action) {
			case 'bold':
				return applyTemplate(boldEdit(doc));
			case 'italic':
				return applyTemplate(italicEdit(doc));
			case 'heading':
				return applyTemplate(heading2Edit(doc));
			case 'list':
				return applyTemplate(listEdit(doc));
			case 'quote':
				return applyTemplate(quoteEdit(doc));
			case 'image':
				// the existing picker door — the toolbar only points at it
				return (pickerMode = 'insert');
			case 'link':
				linkSelection = sel;
				linkSheet = true;
				return;
		}
	}

	// The compose bar's word count, debounced like the editor's own status
	// bar: counting materializes the whole document, so it lands on the
	// 300ms trailing edge of a burst, never per keystroke.
	let words = $state(0);
	let wordsTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		void draft.content;
		clearTimeout(wordsTimer);
		wordsTimer = setTimeout(() => {
			const text = draft.content.trim();
			words = text ? text.split(/\s+/).length : 0;
		}, 300);
		return () => clearTimeout(wordsTimer);
	});

	// Debounced near-real-time preview (server endpoint = the vendored pipeline).
	// 120ms: reads as "while typing" but batches a burst of keystrokes into one
	// render round-trip — the pipeline runs Shiki, not a regex.
	// PREVIEW SKELETON (owner ruling 2026-11-21): `previewPending` covers the
	// FIRST render (the blank canvas read as broken); during live typing the
	// STALE render stays visible until the new one lands — never a skeleton
	// over content. Declarative + cleared in `finally` (the fetch always
	// settles) — NOT the removed 2026-11-08 fence-level JS shimmer, which
	// depended on the very async chain that produced the end state and stuck.
	// The seq guard: only the LATEST request may paint (a slow stale response
	// must never overwrite a fresh one).
	let previewTimer: ReturnType<typeof setTimeout>;
	let previewSeq = 0;
	let previewPending = $state(false);
	let previewEl: HTMLDivElement | undefined = $state();
	let proseEl: HTMLDivElement | undefined = $state();
	// THE INCREMENTAL PAINT (the long-doc round): instead of the {@html}
	// swap (the browser re-parsed the ENTIRE preview per keystroke — the
	// long-doc tail), the patcher diffs at the block level and touches only
	// the changed node. The line-map rebuild below rides the tick after.
	$effect(() => {
		if (!proseEl || !html) return;
		patchPreview(proseEl, html);
	});
	$effect(() => {
		const md = draft.content;
		if (!previewLive) return;
		clearTimeout(previewTimer);
		previewTimer = setTimeout(async () => {
			const seq = ++previewSeq;
			previewPending = true;
			try {
				const next = (await preview(md)).html;
				if (seq === previewSeq) html = next;
			} catch {
				if (seq === previewSeq) html = '<p class="text-xs text-danger">preview failed</p>';
			} finally {
				if (seq === previewSeq) previewPending = false;
				// the map rebuilds AFTER the DOM swap settles (Svelte patches the
				// preview subtree post-effect) — one querySelectorAll per swap
				void tick().then(rebuildLineMap);
			}
		}, 120);
		return () => clearTimeout(previewTimer);
	});

	// Mermaid lifecycle: render fences 450ms after the keystroke burst settles.
	// There is NO pending/shimmer state by design (mermaid-preview.ts): while
	// typing, the dashed source block IS the honest waiting state — it can never
	// get stuck, because leaving it only requires a SUCCESSFUL render.
	let mermaidTimer: ReturnType<typeof setTimeout>;
	$effect(() => {
		if (!previewEl || !previewLive || !html) return;
		const el = previewEl;
		clearTimeout(mermaidTimer);
		mermaidTimer = setTimeout(() => void renderMermaid(el), 450);
	});
	$effect(() => {
		// the palette flip (mode, and the theme id once themes multiply) is
		// what re-colors mermaid's output — re-diagram from the surviving sources
		void themeState.mode;
		void themeState.resolvedMode;
		void themeState.theme;
		if (!previewEl || !previewLive || !html) return;
		const el = previewEl;
		void tick().then(() => renderMermaid(el, true));
	});

	function touch() {
		dirty = true;
	}

	// Unsaved-changes guards (M4b): the browser prompt on reload/close, and a
	// confirm on SPA navigation (beforeunload does not fire there).
	$effect(() => {
		if (!dirty) return;
		const block = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener('beforeunload', block);
		return () => window.removeEventListener('beforeunload', block);
	});
	// D15: the native confirm → the house confirm (the unthemeable OS dialog
	// is the same leak class as the native <select> ban). Cancel the
	// navigation, ask in the estate's voice, re-navigate past the latch.
	let guardOff = $state(false);
	let leaveTo = $state('');
	let leaveOpen = $state(false);
	beforeNavigate((e) => {
		// FLUSH-BEFORE-NAVIGATE (owner ruling): EVERY navigation first writes
		// the live draft to the store — the diff page's contract is HEAD vs
		// what you were ACTUALLY editing, never the last autosave. The flush
		// also resets the scheduler's window (a flushed buffer does not fire
		// again until new edits); cancelling the leave keeps buffer = draft —
		// the invariant, not a side effect.
		scheduler.flush();
		if (dirty && !guardOff) {
			e.cancel();
			const t = e.to?.url;
			leaveTo = t ? t.pathname + t.search : '';
			leaveOpen = true;
		}
	});
	function leave() {
		guardOff = true;
		leaveOpen = false;
		void editStore.clear(bufferSlug); // leaving = dropping the pending work
		restorable = null;
		void goto(leaveTo);
	}

	// ── The save-confirm gate (owner call 2026-11-21): every save/publish
	// verb with pending changes first asks WHAT changed — the changed
	// metadata by NAME (Title/Subtitle/Tags/Cover plus the date and the
	// preview excerpt), the body as a pointer to the diff page. Clean saves
	// skip the ceremony (nothing to review); the palette routes through the
	// same gate (confirmation theater, §7). Unpublish takes no content — it
	// never asks. The comparison head advances with every save (above), so
	// "since rev N" only ever names the unsaved changes.
	let saveAsk = $state<null | 'save' | 'publish'>(null);
	let confirmChanged = $state<string[]>([]);
	let confirmBody = $state(false);
	function armConfirm() {
		if (!head) {
			// first save: everything is new
			confirmChanged = CONFIRM_FIELDS.map((f) => f.label);
			confirmBody = true;
			return;
		}
		const shape = changedConfirmFields(draft, head);
		confirmChanged = shape.metadata;
		confirmBody = shape.body;
	}
	function requestSave() {
		if (!dirty) {
			void save();
			return;
		}
		armConfirm();
		saveAsk = 'save';
	}
	function requestPublish() {
		if (!dirty) {
			void publish();
			return;
		}
		armConfirm();
		saveAsk = 'publish';
	}
	function confirmAsk() {
		const intent = saveAsk;
		saveAsk = null;
		if (intent === 'publish') void publish();
		else void save();
	}
	function askDiff() {
		// the diff page holds the authoritative head-vs-pending view; the
		// buffer rides along, so leaving the editor loses nothing — the guard
		// stands down for exactly this navigation
		guardOff = true;
		saveAsk = null;
		void goto(`/posts/${draft.slug}/diff`);
	}

	async function save(): Promise<boolean> {
		saving = true;
		try {
			if (isNew) {
				if (!draft.slug) draft.slug = slugify(draft.title) || 'untitled';
				const created = await client.createPost({ ...draft, title: draft.title || 'Untitled' });
				dirty = false;
				await editStore.clear(NEW_POST_BUFFER); // saved = clean — the create buffer retires
				flash({ kind: 'ok', title: 'Created', description: `revision ${created.rev}` });
				await goto(`/posts/${created.slug}`, {
					replace: true,
					reset: false
				});
				return true;
			}
			const res = await client.updatePost(draft.slug, draft, rev);
			rev = res.rev;
			updatedAt = res.updatedAt;
			// the save succeeded ⇒ the confirm's baseline is what just
			// landed: the next gate lists only edits made after this rev.
			head = toDraft(draft);
			dirty = false;
			await editStore.clear(draft.slug); // saved = clean — the buffer retires
			restorable = null;
			restorableStale = false;
			flash({ kind: 'ok', title: 'Saved', description: `revision ${rev}` });
			return true;
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				flash({
					kind: 'warn',
					title: 'Save conflict',
					description: 'someone saved first — reload to take theirs',
					sticky: true,
					action: { label: 'Review diff', run: askDiff }
				});
			} else {
				flash({
					kind: 'danger',
					title: 'Save failed',
					description: e instanceof Error ? e.message : 'unknown error',
					sticky: true
				});
			}
			return false;
		} finally {
			saving = false;
		}
	}

	/* §4 state machine — the only legal verbs per state:
	   draft → publish · published → unpublish · unpublished → publish. */
	async function publish() {
		if (isNew) {
			// create + publish as ONE intent before adopting the URL, so the
			// remounted page never lands on a half-published draft
			saving = true;
			try {
				if (!draft.slug) draft.slug = slugify(draft.title) || 'untitled';
				const created = await client.createPost({ ...draft, title: draft.title || 'Untitled' });
				const res = await client.publishPost(created.slug);
				dirty = false;
				await editStore.clear(NEW_POST_BUFFER);
				flash({ kind: 'ok', title: 'Published', description: 'the post is live on the blog' });
				await goto(`/posts/${res.slug}`, { replace: true, reset: false });
			} catch (e) {
				flash({
					kind: 'danger',
					title: 'Publish failed',
					description: e instanceof Error ? e.message : 'unknown error',
					sticky: true
				});
				saving = false;
			}
			return;
		}
		if (!(await save())) return;
		const res = await client.publishPost(draft.slug);
		status = res.status;
		rev = res.rev;
		updatedAt = res.updatedAt;
		publishedAt = res.publishedAt;
		flash({ kind: 'ok', title: 'Published', description: 'the post is live on the blog' });
	}

	async function unpublish() {
		const res = await client.unpublishPost(draft.slug);
		status = res.status;
		rev = res.rev;
		updatedAt = res.updatedAt;
		flash({ kind: 'ok', title: 'Unpublished', description: 'off the shelf, back to draft' });
	}

	// Deletion is intentional (item #5): GitHub's name-retype pattern via a real
	// dialog — native confirm() trusted a single click for permanent loss.
	let confirmDelete = $state(false);
	/** Tag toggle shared by the rail combobox and the palette submenu — one
	 *  draft mutation path (the parity rule: commands close over the SAME
	 *  setters the inputs use, never a second implementation). */
	// Eager vocabulary the palette submenu can't wait for a reload for: a
	// just-created tag rides here until the next server load folds it in —
	// same "locally created entries survive" contract as the Combobox.
	let createdTags = $state<TagCount[]>([]);
	const tagVocab = $derived([
		...tags,
		...createdTags.filter((c) => !tags.some((t) => t.name === c.name))
	]);

	function toggleTag(name: string) {
		draft.tags = draft.tags.includes(name)
			? draft.tags.filter((t) => t !== name)
			: [...draft.tags, name];
		touch();
	}

	async function remove() {
		await client.deletePost(draft.slug);
		dirty = false; // deliberate exit — skip the SPA guard
		await editStore.clear(bufferSlug); // and the pending work is gone with the post
		await goto('/posts');
	}

	// ── Export (item #3) — portable author artifacts, not the storage contract:
	// YAML front-matter + the raw Route B body. PDF prints the live preview DOM
	// (rendered diagrams included) through the browser's own Save-as-PDF.
	// the export's confirmations ride the PORTAL'S SNACKBAR (the flash
	// round, 2026-11-22) — the same surface as the photos' saves
	function flashExport(msg: string) {
		flash({ kind: 'ok', title: msg });
	}

	function markdownDoc(): string {
		const fm = [
			'---',
			`title: ${JSON.stringify(draft.title || 'Untitled')}`,
			draft.subtitle ? `subtitle: ${JSON.stringify(draft.subtitle)}` : '',
			`slug: ${draft.slug || slugify(draft.title)}`,
			`date: ${draft.date}`,
			draft.tags.length ? `tags: [${draft.tags.map((t) => JSON.stringify(t)).join(', ')}]` : '',
			draft.thumbnail ? `thumbnail: ${draft.thumbnail}` : '',
			'---'
		].filter(Boolean);
		return `${fm.join('\n')}\n\n${draft.content}\n`;
	}

	function exportMd() {
		const blob = new Blob([markdownDoc()], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${draft.slug || slugify(draft.title) || 'post'}.md`;
		a.click();
		URL.revokeObjectURL(url);
		flashExport('markdown downloaded');
	}

	async function copyMd() {
		try {
			await navigator.clipboard.writeText(markdownDoc());
			flashExport('markdown copied');
		} catch {
			flashExport('clipboard blocked by the browser');
		}
	}

	async function exportPdf() {
		// The artifact is the ARTICLE BODY, never the pane's shell: the live
		// pane is cloned and its preview header (eyebrow, headline, dek, tags)
		// is removed, so the markdown body's own H1 is the only title. The
		// fallback renders the same body from the wire, so Write-only and
		// Preview-only exports print identically (mermaid SVGs are the only
		// difference the live clone buys).
		const liveBody = (() => {
			if (!previewLive || !html || !previewEl) return null;
			const clone = previewEl.cloneNode(true) as HTMLElement;
			clone.querySelector('[data-region="preview-article"]')?.remove();
			return clone.innerHTML;
		})();
		const body = liveBody ?? (await preview(draft.content)).html;
		const safeTitle = (draft.title || 'Untitled').replace(
			/[&<>"]/g,
			(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string
		);
		const w = window.open('', 'mellon-export', 'width=880,height=1000');
		if (!w) {
			flashExport('popup blocked — allow popups to export PDF');
			return;
		}
		w.document.write(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${safeTitle}</title>
<style>
	body{font:15px/1.65 system-ui,-apple-system,'Segoe UI',Inter,sans-serif;color:#18181b;
		max-width:44rem;margin:0 auto;padding:2.5rem 1.5rem}
	h1,h2,h3{font-family:Georgia,'Times New Roman',serif;letter-spacing:-0.015em;line-height:1.25}
	h1{font-size:2rem}h2{font-size:1.4rem;margin-top:2rem}h3{font-size:1.15rem}
	p{margin:0.9rem 0}a{color:#6d28d9;text-decoration:none}
	pre{border:1px solid #e4e4e7;border-radius:8px;padding:.75rem 1rem;overflow-x:auto;
		font-size:.78rem;background:#fafafa;white-space:pre-wrap}
	code{font-family:ui-monospace,'JetBrains Mono',monospace}
	code:not([class]){background:#f4f4f5;border-radius:4px;padding:.1rem .35rem;font-size:.85em}
	.shiki,.shiki span{color:var(--shiki-light);background:var(--shiki-light-bg)}
	table{border-collapse:collapse;margin:1rem 0}th,td{border-bottom:1px solid #e4e4e7;
		padding:.4rem .9rem;text-align:left}th{font-weight:600}
	blockquote{border-left:2px solid #e4e4e7;margin:.9rem 0;padding-left:1rem;color:#52525b}
	img{max-width:100%;border-radius:8px}
	ul,ol{padding-left:1.4rem}
	.mermaid-box{display:flex;justify-content:center;margin:1.2rem 0}
	.mermaid-box svg{max-width:100%;height:auto}
	.mermaid-src,.mermaid-error{border:1px dashed #e4e4e7;border-radius:8px;padding:.75rem 1rem;
		font-size:.72rem;background:#fafafa}
	[hidden]{display:none}
	input[type='checkbox']{accent-color:#7c3aed}
	@page{margin:2cm}
</style></head><body class="prose">${body}</body></html>`);
		w.document.close();
		w.focus();
		setTimeout(() => w.print(), 350);
		flashExport('print dialog opened');
	}

	function onKey(e: KeyboardEvent) {
		if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
			e.preventDefault();
			requestSave();
		} else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
			// save must stay reachable with the actions rail collapsed
			e.preventDefault();
			requestSave();
		}
	}

	// Page-context commands (DESIGN §7 made real): while the editor is mounted,
	// the palette gains its verbs — scoped by the component's life, re-derived
	// as state changes (create vs save, publish vs unpublish). Delete opens the
	// confirm dialog; it never deletes directly. On unmount the registry is
	// cleared, so the dashboard's palette has no stale editor rows.
	$effect(() => {
		const cmds: Command[] = [
			{
				id: 'editor.save',
				// "Save Post" once published, "Save draft" before (owner call
				// 2026-11-21 — supersedes the both-modes ruling): the label names
				// WHAT the save does to the reader, and a published post's save
				// is not a draft's.
				title: status === 'published' ? 'Save Post' : 'Save draft',
				group: 'actions',
				shortcut: '⌘↵',
				run: () => requestSave()
			},
			status === 'published'
				? {
						id: 'editor.unpublish',
						title: 'Unpublish',
						group: 'actions',
						run: () => void unpublish()
					}
				: { id: 'editor.publish', title: 'Publish', group: 'actions', run: () => requestPublish() }
		];
		if (!isNew)
			cmds.push({
				id: 'editor.delete',
				title: 'Delete post…',
				group: 'actions',
				run: () => (confirmDelete = true)
			});
		cmds.push({
			id: 'editor.image',
			title: 'Import image into post',
			group: 'actions',
			// submenu doctrine (§7): the task has TWO doors, both ending at
			// the cursor — upload THEN apply (dialog owns bytes), or search
			// the library (palette owns finding). The toolbar/rail buttons
			// keep opening the full picker for mouse users — one door each.
			children: [
				{
					id: 'editor.image.upload',
					title: 'Upload new image…',
					group: 'actions',
					shortcut: 'dialog',
					run: () => (pickerMode = 'upload')
				},
				{
					id: 'editor.image.library',
					title: 'Search library',
					group: 'actions',
					shortcut: 'inserts at cursor',
					arm: 'insert'
				}
			]
		});
		/* ── The rail, palette-reachable (owner doctrine 2026-11-08: the
		   command palette is the control center — nothing the rail lets you
		   change may live beyond ⌘K's reach). Every commit below closes over
		   the SAME setters the inputs use: no second implementation to rot. ── */
		cmds.push(
			editField({
				id: 'editor.field.title',
				title: 'Set title',
				pill: 'title',
				seed: draft.title,
				commit: (v) => {
					draft.title = v;
					touch();
				}
			}),
			editField({
				id: 'editor.field.subtitle',
				title: 'Set subtitle',
				pill: 'subtitle',
				seed: draft.subtitle,
				commit: (v) => {
					draft.subtitle = v;
					touch();
				}
			}),
			// slug exists only pre-creation; a shipped slug never moves
			// (URLs never move) — the palette honors the same freeze
			...(isNew
				? [
						editField({
							id: 'editor.field.slug',
							title: 'Set slug',
							pill: 'slug',
							seed: draft.slug,
							commit: (v) => {
								const sl = slugify(v);
								if (!sl) return false; // empty after slugify: reject, keep buffer
								draft.slug = sl;
								slugTouched = true; // freezes auto-derivation, like typing it
								touch();
							}
						})
					]
				: []),
			editField({
				id: 'editor.field.date',
				title: 'Set date',
				pill: 'date',
				date: true,
				seed: draft.date,
				commit: (v) => {
					draft.date = v;
					touch();
				}
			})
		);
		cmds.push(
			vocabSubmenu({
				id: 'editor.tags',
				title: 'Edit tags',
				vocab: tagVocab.map((t) => ({
					name: t.name,
					hint: `${t.posts} ${t.posts === 1 ? 'post' : 'posts'}`
				})),
				isOn: (n) => draft.tags.includes(n),
				pick: toggleTag,
				create: (raw) => {
					const q = raw.trim().toLowerCase();
					if (!q || tagVocab.some((t) => t.name === slugify(q))) return null;
					return { name: slugify(q), start: () => client.createTag(slugify(q)) };
				},
				onCreated: (name) => {
					// eager vocabulary: the tag exists from creation, used or not —
					// ride it locally so the submenu row flips ✓ without a reload
					// (the stamp is the local mirror of what createTag just minted)
					const iso = new Date().toISOString();
					createdTags = [
						...createdTags,
						{ name, posts: 0, featured: false, createdAt: iso, updatedAt: iso }
					];
					toggleTag(name);
				}
			})
		);
		cmds.push({
			id: 'editor.cover',
			title: 'Cover image',
			group: 'actions',
			children: [
				{
					id: 'editor.cover.upload',
					title: 'Upload new cover…',
					group: 'actions',
					shortcut: 'dialog',
					run: () => (pickerMode = 'upload-cover')
				},
				{
					id: 'editor.cover.library',
					title: 'Search library',
					group: 'actions',
					shortcut: 'sets cover',
					arm: 'insert',
					task: 'cover',
					pillLabel: 'cover'
				}
			]
		});
		// the export trio — same handlers as the rail's buttons
		cmds.push(
			{
				id: 'editor.export.download',
				title: 'Download markdown',
				group: 'actions',
				run: () => exportMd()
			},
			{
				id: 'editor.export.pdf',
				title: 'Save as PDF',
				group: 'actions',
				run: () => void exportPdf()
			},
			{
				id: 'editor.export.copy',
				title: 'Copy markdown',
				group: 'actions',
				run: () => void copyMd()
			}
		);
		// reads `wrapped` for the state hint — re-registers on every flip
		cmds.push(
			stateToggle({
				id: 'editor.wrap',
				title: 'Toggle word wrap',
				on: wrapped,
				run: () => toggleWrap()
			})
		);
		// the insertion door for the palette's INSERT mode — same lifecycle
		// contract as the commands themselves: mounted editor owns the cursor,
		// leaving it must never leave a stale door behind
		setPageCommands(cmds);
		setPhotoTask('insert', (p) => editorApi?.insertAtCursor(`![${p.alt}](${p.src})\n`));
		// the cover door: same picker engine, different destination
		setPhotoTask('cover', (p) => {
			draft.thumbnail = p.src;
			touch();
		});
		return () => {
			setPageCommands([]);
			setPhotoTask('insert', null);
			setPhotoTask('cover', null);
		};
	});

	const fmtDate = new Intl.DateTimeFormat('en-GB', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
	const fmtDay = (iso: string | null) => (iso ? fmtDate.format(new Date(iso)) : '—');
	// The editorial date is a CALENDAR date (`yyyy-mm-dd`), not an instant:
	// `new Date('2026-12-01')` is UTC midnight and slips to 30 Nov west of
	// UTC. Build the local date explicitly, the same reading DatePicker uses,
	// so SSR and the hydrated client agree at every offset.
	const fmtCalendarDate = (iso: string) => {
		const [y, m, d] = iso.split('-').map(Number);
		return y && m && d ? fmtDate.format(new Date(y, m - 1, d, 12)) : '—';
	};
	const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

	// Page-shell readouts (DESIGN-PORTAL §5.4 compose head and pane bars).
	// Read time comes from lumen for a shipped post; a new draft gets the same
	// arithmetic at reading speed rather than an invented value.
	const readMinutes = $derived(seed?.readTime ?? Math.max(1, Math.round(words / 200)));
	const statusLabel = $derived(
		status === 'published' ? 'Published' : status === 'unpublished' ? 'Unpublished' : 'Draft'
	);
	const statusTone = $derived(
		status === 'published' ? 'published' : status === 'unpublished' ? 'unpublished' : 'draft'
	);
</script>

<svelte:head>
	<title>{draft.title || 'new post'} · mellon</title>
</svelte:head>

<!-- ⌘/Ctrl+Enter saves — window-scoped (an element handler on a plain
     <section> would trip the a11y non-interactive rule and miss editor keys
     anyway, since CodeMirror stops keydown propagation). -->
<svelte:window onkeydown={onKey} />

<section class="@container/editor flex h-full min-h-0 flex-1 flex-col gap-5">
	<!-- The compose head (DESIGN-PORTAL §4.3/§5.4): the in-page back door,
	     the title and dek edit IN PLACE, the state and its readouts beside
	     them, and the wide-layout action band on the right. It spans the
	     content box (the 1440 frame puts the band above the rail); the panes
	     and the rail share the row below it. No modal and no rail detour:
	     one door per field. -->
	<div data-region="compose-header" class="flex flex-wrap items-start justify-between gap-3">
		<div class="flex min-w-0 flex-1 items-start gap-2">
			<a
				href="/posts"
				aria-label="Back to posts"
				title="Back to posts"
				class="touch-target grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:flex lg:h-9 lg:w-auto lg:gap-1.5 lg:rounded-lg lg:border lg:border-border lg:bg-card lg:px-3 lg:text-xs lg:text-foreground"
			>
				<ArrowLeft class="size-[19px] lg:size-3.5" aria-hidden="true" />
				<span class="hidden lg:inline">Back</span>
			</a>
			<div class="flex min-w-0 flex-1 flex-col">
				<!-- the page's one heading, invisible: the visible title is an
					     input, and the document outline still needs its h1 -->
				<h1 class="sr-only">{draft.title || (isNew ? 'New post' : 'Untitled')}</h1>
				<div class="flex min-w-0 flex-nowrap items-center gap-1.5 sm:gap-2.5">
					<input
						aria-label="Title"
						placeholder={isNew ? 'New post' : 'Untitled'}
						class="min-w-0 flex-1 rounded-none border-0 border-b border-transparent bg-transparent px-0 pt-0 pb-0.5 font-brand text-[20px] leading-6 font-semibold tracking-tight outline-none hover:border-border/60 focus-visible:border-brand sm:text-2xl sm:leading-8 lg:text-[28px] lg:leading-9"
						bind:value={draft.title}
						oninput={touch}
					/>
					<StatusBadge label={statusLabel} tone={statusTone} class="shrink-0" />
					{#if dirty}
						<span
							transition:fade={{ duration: 140 }}
							class="flex shrink-0 items-center gap-1.5 font-mono text-[10px] {lastLocalSave
								? 'text-accent-amber'
								: 'text-brand'}"
							role="status"
							title={lastLocalSave
								? 'autosave lives in THIS BROWSER only (localStorage) — the server never sees it; Save sends your changes to lumen'
								: undefined}
						>
							<span class="size-1.5 rounded-full {lastLocalSave ? 'bg-accent-amber' : 'bg-brand'}"
							></span>
							{#if lastLocalSave}
								<span class="hidden sm:inline">Autosaved locally ·</span>
								<span>{fmtTime.format(lastLocalSave)}</span>
							{:else}
								Unsaved
							{/if}
						</span>
					{/if}
				</div>
				<p
					class="hidden px-1 pt-1 font-mono text-[10px] text-muted-foreground @min-[43rem]/editor:block"
				>
					{draft.slug || 'untitled'} · {readMinutes} min · {isNew ? 'unsaved' : `rev ${rev}`}
				</p>
			</div>
		</div>

		<!-- Wide layouts: review taste controls, the pane switch and the
			     primary verb. Below 43rem the compose bar carries the verb and
			     the kebab/settings door; the tablet keeps this band. -->
		<div
			data-region="compose-actions"
			class="flex flex-wrap items-center justify-end gap-2 @max-[42.99rem]/editor:hidden"
		>
			{@render syncToggle('hidden @min-[43rem]/editor:flex')}
			{@render wrapToggle('hidden @min-[43rem]/editor:flex')}
			{@render imageTrigger('hidden @min-[43rem]/editor:flex')}
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div
				class="hidden w-fit rounded-lg border border-border bg-muted p-0.5 lg:flex"
				role="toolbar"
				aria-label="Editor layout"
				onkeydown={(e) => {
					if (e.key === 'ArrowRight' || e.key === 'End') {
						e.preventDefault();
						setPaneMode(paneMode === 'write' ? 'split' : 'preview');
					} else if (e.key === 'ArrowLeft' || e.key === 'Home') {
						e.preventDefault();
						setPaneMode(paneMode === 'preview' ? 'split' : 'write');
					}
				}}
			>
				{#each [{ id: 'write', label: 'Write' }, { id: 'split', label: 'Split' }, { id: 'preview', label: 'Preview' }] as item (item.id)}
					<button
						type="button"
						aria-pressed={paneMode === item.id}
						onclick={() => setPaneMode(item.id as 'write' | 'split' | 'preview')}
						class="touch-target flex h-8 items-center rounded-md px-3 text-xs transition-colors {paneMode ===
						item.id
							? 'bg-card font-medium text-foreground ring-1 ring-border'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						{item.label}
					</button>
				{/each}
			</div>
			<button
				type="button"
				disabled={saving}
				onclick={() => (status === 'published' ? requestSave() : requestPublish())}
				class="touch-target flex h-9 items-center rounded-lg bg-brand px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-brand/90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 lg:hidden"
			>
				{status === 'published' ? 'Save Post' : 'Publish'}
			</button>
			<button
				type="button"
				onclick={(e) => openRailSheet(e.currentTarget)}
				aria-haspopup="dialog"
				aria-expanded={railSheet}
				aria-label="Open post settings"
				title="Post settings"
				class="touch-target flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
			>
				<EllipsisVertical class="size-[18px]" strokeWidth={1.75} />
			</button>
		</div>
	</div>

	{#if restorable}
		<!-- Autosave restore: the buffer survived a crash/close that the idle
			     timer (or an earlier tab) did not outlive. One row, equal 40px
			     verbs (§5.4) — copy and actions spec'd. -->
		<RecoveredBanner
			stamp={fmtTime.format(restorable.at)}
			stale={restorableStale}
			onreview={askDiff}
			onrestore={() => void restoreBuffer()}
			ondiscard={() => void discardBuffer()}
		/>
	{/if}

	<!-- The panes and the rail share the row below the full-width head.
		     The OS keyboard rider: while typing, the column yields exactly ITS
		     overlap with the keyboard (measured from the column's own bottom,
		     not the layout viewport) so the active bottom band (toolbar, or the
		     compose bar) lands ON the keys — never behind them, never drawn. -->
	<div class="flex min-h-0 flex-1 gap-5">
		<div
			bind:this={composeCol}
			class="flex min-h-0 min-w-0 grow flex-col gap-4"
			style:padding-bottom={keyboardInset ? `${keyboardInset}px` : undefined}
		>
			<!-- Pane area. The container is the layout oracle: the phone column
				     (below 43rem) layers the panes and the compose bar's tabs decide
				     which is visible; from 43rem the panes sit side by side (the 768
				     tablet reference), and the wide layout's Write/Split/Preview switch
				     collapses a pane to 0fr instead of unmounting it, so selection,
				     scroll and history survive the round trip. -->
			<div
				data-region="compose-panes"
				data-pane-mode={paneMode}
				class="relative min-h-0 flex-1 transition-[grid-template-columns,gap] duration-200 ease-out @min-[43rem]/editor:grid {previewOnly
					? '@min-[43rem]/editor:grid-cols-[minmax(0,0fr)_minmax(0,1fr)] @min-[43rem]/editor:gap-0'
					: paneMode === 'split'
						? '@min-[43rem]/editor:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @min-[43rem]/editor:gap-5'
						: '@min-[43rem]/editor:grid-cols-[minmax(0,1fr)_minmax(0,0fr)] @min-[43rem]/editor:gap-0'}"
			>
				<div
					id="pane-write"
					role="tabpanel"
					aria-labelledby="tab-write"
					data-collapsed={previewOnly}
					onfocusin={() => (editorFocused = true)}
					onfocusout={() => (editorFocused = false)}
					class="absolute inset-0 flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card transition-opacity duration-150 @max-[42.99rem]/editor:border-transparent @max-[42.99rem]/editor:bg-transparent @min-[43rem]/editor:static @min-[43rem]/editor:min-h-0 {editorTab ===
					'preview'
						? '@max-[42.99rem]/editor:invisible @max-[42.99rem]/editor:opacity-0'
						: ''}"
				>
					<!-- The pane bars are the reference's file grammar (§5.4). On the
				     phone the writing surface itself is the page — no inner card,
				     no chrome above the words. -->
					<div
						data-region="editor-bar"
						class="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3 @max-[42.99rem]/editor:hidden"
					>
						<FileText class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span class="min-w-0 truncate font-mono text-[11px] text-foreground">
							{draft.slug || 'untitled'}.md
						</span>
						<span class="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
							Markdown · {words} words
						</span>
					</div>
					<MarkdownEditor
						bind:value={draft.content}
						onchange={touch}
						mode={editorMode}
						extensions={editorExtensions}
						{vim}
						wrap={wrapped}
						onReady={(api) => {
							editorApi = api;
							// the editor-side scroll door (the preview side listens in onMount)
							api.getScrollDom()?.addEventListener('scroll', syncFromEditor);
						}}
						class={showPreview || !editorCenter
							? 'min-h-0 flex-1'
							: 'mx-auto min-h-0 w-full max-w-[52rem] flex-1'}
					/>
				</div>

				<div
					id="pane-preview"
					role="tabpanel"
					aria-labelledby="tab-preview"
					data-collapsed={paneMode === 'write'}
					class="absolute inset-0 flex min-h-0 min-w-0 flex-col overflow-hidden transition-opacity duration-150 @min-[43rem]/editor:static @min-[43rem]/editor:rounded-lg @min-[43rem]/editor:border @min-[43rem]/editor:border-border @min-[43rem]/editor:bg-card {editorTab ===
					'write'
						? '@max-[42.99rem]/editor:invisible @max-[42.99rem]/editor:opacity-0'
						: ''}"
				>
					<div
						data-region="preview-bar"
						class="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-card px-3 @max-[42.99rem]/editor:hidden"
					>
						<span class="size-1.5 shrink-0 rounded-full bg-diff-add" aria-hidden="true"></span>
						<span class="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
							preview · gofar.id
						</span>
						<span class="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
							{readMinutes} min read
						</span>
					</div>
					<div
						bind:this={previewEl}
						class="preview min-h-0 min-w-0 flex-1 overflow-y-auto bg-card px-5 py-5"
						aria-label="Rendered preview"
					>
						<!-- The preview reads the compiled post, not just the body:
					     the date/read-time eyebrow, headline, dek and tags match the
					     published article frame (§5.4 preview). -->
						<header data-region="preview-article" class="mb-5 border-b border-border pb-4">
							<p class="font-mono text-[9px] tracking-[0.12em] text-muted-foreground uppercase">
								{fmtCalendarDate(draft.date)} · {readMinutes} min read
							</p>
							<p class="mt-2 font-brand text-[28px] leading-9 font-semibold tracking-tight">
								{draft.title || 'Untitled'}
							</p>
							{#if draft.subtitle}
								<p class="mt-1 text-sm text-muted-foreground">{draft.subtitle}</p>
							{/if}
							{#if draft.tags.length}
								<div class="mt-3 flex flex-wrap gap-1.5">
									{#each draft.tags as tag (tag)}
										<span
											class="rounded-md border border-border bg-accent-subtle px-2 py-0.5 font-mono text-[10px] text-foreground"
										>
											{tag}
										</span>
									{/each}
								</div>
							{/if}
						</header>
						{#if previewPending && !html}
							<!-- FIRST render only: an article-shaped skeleton (the vendored
						     cast's Skeleton). Live edits never see this — the stale
						     render stays until the new one lands. -->
							<div class="prose max-w-none" aria-hidden="true">
								<Skeleton class="mb-6 h-8 w-1/3" />
								<Skeleton class="mb-3 h-3.5 w-full" />
								<Skeleton class="mb-3 h-3.5 w-11/12" />
								<Skeleton class="mb-3 h-3.5 w-4/5" />
								<Skeleton class="mb-6 h-16 w-full rounded-md" />
								<Skeleton class="mb-3 h-3.5 w-full" />
								<Skeleton class="mb-3 h-3.5 w-5/6" />
								<Skeleton class="h-3.5 w-2/3" />
							</div>
						{:else}
							<!-- the paint = preview-diff.ts (the block-level patch —
						     the {@html} swap re-parsed the whole preview per
						     keystroke; the patch touches the changed block only).
						     Server-rendered, DOMPurify-sanitized in the pipeline. -->
							<div class="prose max-w-none" bind:this={proseEl}></div>
						{/if}
					</div>
				</div>
			</div>

			<!-- Bottom band (phones, below the 43rem split): the 56px compose bar —
		     Write/Preview tabs, word count, settings and the primary action
		     (§6.6) — or, in the typing state, the formatting toolbar above the
		     OS keyboard (§5.4). The keyboard itself is the OS's; the column
		     pads by its own overlap, and the band drops its safe-area padding
		     while the keys own the bottom. Roving tabindex on the tabs: Tab
		     lands on the selected one, arrows walk. -->
			<div
				data-region="compose-bar"
				class="@min-[43rem]/editor:hidden {keyboardInset
					? ''
					: 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'}"
			>
				{#if editorFocused || linkSheet}
					<FormattingToolbar onapply={applyToolbar} oncapture={captureToolbarSelection} />
				{:else}
					<div
						class="-mx-4 flex h-14 items-center justify-between gap-2 border-t border-border bg-card px-3 sm:-mx-6 sm:px-5"
					>
						<!-- svelte-ignore a11y_interactive_supports_focus -->
						<div
							class="flex w-fit rounded-lg bg-muted p-0.5"
							role="tablist"
							aria-label="Editor pane"
							onkeydown={(e) => {
								if (e.key === 'ArrowRight' || e.key === 'End') {
									e.preventDefault();
									setTab('preview');
								} else if (e.key === 'ArrowLeft' || e.key === 'Home') {
									e.preventDefault();
									setTab('write');
								}
							}}
						>
							<button
								type="button"
								id="tab-write"
								role="tab"
								aria-selected={editorTab === 'write'}
								aria-controls="pane-write"
								tabindex={editorTab === 'write' ? 0 : -1}
								bind:this={writeTabBtn}
								onclick={() => setTab('write', false)}
								class="touch-target flex h-10 items-center rounded-md px-3 text-xs transition-colors {editorTab ===
								'write'
									? 'bg-card font-medium text-foreground ring-1 ring-border'
									: 'text-muted-foreground hover:text-foreground'}"
							>
								Write
							</button>
							<button
								type="button"
								id="tab-preview"
								role="tab"
								aria-selected={editorTab === 'preview'}
								aria-controls="pane-preview"
								tabindex={editorTab === 'preview' ? 0 : -1}
								bind:this={previewTabBtn}
								onclick={() => setTab('preview', false)}
								class="touch-target flex h-10 items-center rounded-md px-3 text-xs transition-colors {editorTab ===
								'preview'
									? 'bg-card font-medium text-foreground ring-1 ring-border'
									: 'text-muted-foreground hover:text-foreground'}"
							>
								Preview
							</button>
						</div>
						<div class="flex items-center gap-1.5">
							<span
								class="font-mono text-[10px] text-muted-foreground/70 tabular-nums @max-[20rem]/editor:hidden"
								aria-label="{words} words"
							>
								{words} words
							</span>
							<button
								type="button"
								onclick={(e) => openRailSheet(e.currentTarget)}
								aria-haspopup="dialog"
								aria-expanded={railSheet}
								aria-label="Open post settings"
								title="Post settings"
								class="touch-target flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-[0.98]"
							>
								<FileCog class="size-[18px]" strokeWidth={1.75} />
							</button>
							<button
								type="button"
								disabled={saving}
								onclick={() => (status === 'published' ? requestSave() : requestPublish())}
								class="touch-target flex h-10 items-center rounded-lg bg-brand px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-brand/90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
							>
								{status === 'published' ? 'Save Post' : 'Publish'}
							</button>
						</div>
					</div>
				{/if}
			</div>
		</div>

		<!-- Post rail — actions + slug/date/tags/thumbnail + export + timeline.
	     The header names the whole rail; sections label themselves. The
	     container animates its width; the content curtains inside it (item #6).
	     From lg the rail is the settings door; below it the header's settings
	     control opens the same body as the bottom sheet. -->
		<div
			class="hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block {editorRail.collapsed
				? 'w-9'
				: 'w-84'}"
		>
			{#if editorRail.collapsed}
				<button
					type="button"
					onclick={editorRail.toggle}
					aria-label="Open post rail"
					class="flex h-full w-9 flex-col items-center gap-3 rounded-lg border border-border bg-card py-3 text-muted-foreground transition-colors hover:text-foreground"
				>
					<PanelRightOpen class="size-4" />
					<span class="font-mono text-[10px] tracking-widest uppercase [writing-mode:vertical-rl]"
						>post</span
					>
				</button>
			{:else}
				<aside
					transition:fade={{ duration: 120 }}
					use:reorderable={{ store: postSections }}
					class="rail-scroll flex h-full w-84 flex-col gap-0 overflow-y-auto overscroll-contain rounded-lg border border-border bg-card px-4 py-4"
					aria-label="Post actions and settings"
				>
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- dblclick is a progressive enhancement: keyboard users move panes per-card -->
					<div
						style="order:-1"
						class="flex items-center justify-between"
						title="Double-click resets pane order"
						ondblclick={postSections.reset}
					>
						<p class="text-xs font-medium tracking-widest text-muted-foreground uppercase">post</p>
						<button
							type="button"
							onclick={editorRail.toggle}
							aria-label="Collapse post rail"
							class="rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
						>
							<PanelRightClose class="size-4" />
						</button>
					</div>

					{@render railBody(true)}
				</aside>
			{/if}
		</div>
	</div>

	{#snippet imageTrigger(cls: string)}
		<button
			type="button"
			onclick={() => (pickerMode = 'insert')}
			class="{cls} touch-target flex h-8 items-center gap-2 rounded-md border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
			aria-label="Insert image into the post"
		>
			<ImagePlus class="size-3.5" />
			<span class="hidden @min-[55rem]/editor:inline">Image</span>
		</button>
	{/snippet}

	{#snippet syncToggle(cls: string)}
		<!-- SYNCED SCROLL (owner round 2026-11-21): a taste, persisted; the
		     vault's reveal-button anatomy (aria-pressed + amber active).
		     Hidden below the split (the panes are tabs there — nothing to
		     sync); the source-line anchors make the mapping honest. -->
		<button
			type="button"
			onclick={() => setSyncScroll(!syncScroll)}
			aria-pressed={syncScroll}
			aria-label="Sync"
			title="synced scrolling — the preview follows the editor and back"
			class="{cls} touch-target flex h-8 items-center gap-2 rounded-md border px-3 text-xs transition-colors {syncScroll
				? 'border-accent-amber bg-accent-amber/10 text-accent-amber'
				: 'border-border text-muted-foreground hover:text-foreground'}"
		>
			<ArrowLeftRight class="size-3.5" />
			<span class="hidden @min-[55rem]/editor:inline">Sync</span>
		</button>
	{/snippet}

	{#snippet wrapToggle(cls: string)}
		<button
			type="button"
			onclick={toggleWrap}
			aria-pressed={wrapped}
			aria-label="Wrap"
			class="{cls} touch-target flex h-8 items-center gap-2 rounded-md border border-border px-3 text-xs transition-colors {wrapped
				? 'border-brand bg-accent text-foreground'
				: 'text-muted-foreground hover:text-foreground'}"
		>
			<WrapText class="size-3.5" />
			<span class="hidden @min-[55rem]/editor:inline">Wrap</span>
		</button>
	{/snippet}

	{#snippet railBody(movable: boolean)}
		<!-- Actions block (owner call): save/publish/delete live at the
				     top of the rail under their own label — the CMS "publish
				     box" position, never under "settings". -->
		<SectionCard
			id="actions"
			variant="plain"
			reorderable={movable}
			label="actions"
			icon={Send}
			open={postSections.isOpen('actions')}
			pinned
			{dirty}
			ontoggle={() => postSections.toggle('actions')}
			order={movable ? postSections.pos('actions') : undefined}
		>
			<div class="flex items-center justify-between gap-3 pb-0.5">
				<span class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
					>Status</span
				>
				<StatusBadge label={statusLabel} tone={statusTone} />
			</div>
			<div class="grid grid-cols-2 gap-1.5">
				<button
					type="button"
					disabled={saving}
					onclick={() => requestSave()}
					class="rounded-lg border border-border px-3 py-2 text-sm transition-all hover:border-muted-foreground active:scale-[0.98] disabled:opacity-40"
				>
					{status === 'published' ? 'Save Post' : 'Save draft'}
				</button>
				{#if status === 'published'}
					<button
						type="button"
						disabled={saving}
						onclick={() => void unpublish()}
						class="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground transition-all hover:text-foreground active:scale-[0.98] disabled:opacity-40"
					>
						Unpublish
					</button>
				{:else}
					<button
						type="button"
						disabled={saving}
						onclick={() => requestPublish()}
						class="rounded-lg bg-brand px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand/90 active:scale-[0.98] disabled:opacity-40"
					>
						Publish
					</button>
				{/if}
			</div>
			{#if !isNew}
				<button
					type="button"
					onclick={() => (confirmDelete = true)}
					class="w-full rounded-lg px-4 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger"
				>
					Delete
				</button>
			{/if}
		</SectionCard>

		<!-- Subtitle lives in the rail (owner call 2026-12-04): the head keeps
		     the title only, so the rail owns the dek like the compose frame. -->
		<div data-slot="rail-subtitle" class="flex flex-col gap-1 border-b border-border pb-3">
			<label
				for="post-subtitle"
				class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
			>
				Subtitle
			</label>
			<input
				id="post-subtitle"
				aria-label="Subtitle"
				placeholder="the dek — one line under the headline"
				class="w-full rounded-md border border-transparent bg-muted/40 px-2.5 py-1.5 text-sm leading-snug transition-colors outline-none hover:border-border focus-visible:border-brand"
				bind:value={draft.subtitle}
				oninput={touch}
			/>
			<span class="text-[10px] text-muted-foreground/60">One line under the headline</span>
		</div>

		<SectionCard
			id="preview"
			variant="plain"
			reorderable={movable}
			hint="The excerpt the homepage card and the search results read."
			label="preview"
			icon={AlignLeft}
			open={postSections.isOpen('preview')}
			ontoggle={() => postSections.toggle('preview')}
			onmove={(d) => postSections.move('preview', d)}
			order={movable ? postSections.pos('preview') : undefined}
		>
			<textarea
				aria-label="Preview"
				rows="2"
				placeholder="defaults to the first paragraph at publish"
				class="w-full resize-none rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm leading-snug outline-none hover:border-border focus-visible:border-brand"
				bind:value={draft.preview}
				oninput={touch}></textarea>
		</SectionCard>
		<SectionCard
			id="slug"
			variant="plain"
			reorderable={movable}
			hint="The URL's tail — immutable after creation."
			label="slug"
			icon={LinkIcon}
			open={postSections.isOpen('slug')}
			ontoggle={() => postSections.toggle('slug')}
			onmove={(d) => postSections.move('slug', d)}
			order={movable ? postSections.pos('slug') : undefined}
		>
			{#if isNew}
				<input
					aria-label="Slug"
					class="h-9 w-full rounded-md border border-transparent bg-transparent px-2.5 font-mono text-xs outline-none hover:border-border focus-visible:border-brand"
					placeholder="auto from title"
					bind:value={draft.slug}
					oninput={() => {
						slugTouched = true;
						touch();
					}}
				/>
				<span class="text-[10px] text-muted-foreground/60">Fixed at creation</span>
			{:else}
				<input
					class="h-9 w-full rounded-md border border-border bg-muted/40 px-2.5 font-mono text-xs text-muted-foreground outline-none"
					value={draft.slug}
					disabled
					aria-label="Slug (immutable after creation)"
				/>
				<span class="text-[10px] text-muted-foreground/60">URLs never move</span>
			{/if}
		</SectionCard>

		<SectionCard
			id="date"
			variant="plain"
			reorderable={movable}
			hint="The date the blog displays on the article — editorial, independent of created/edited. Backdate freely."
			label="date"
			icon={CalendarDays}
			open={postSections.isOpen('date')}
			ontoggle={() => postSections.toggle('date')}
			onmove={(d) => postSections.move('date', d)}
			order={movable ? postSections.pos('date') : undefined}
		>
			<!-- earendil's calendar popover, single-pick shape (item #6): the
					     native date input is stock, not ours. -->
			<DatePicker
				value={draft.date}
				display="long"
				onchange={(iso) => {
					draft.date = iso;
					touch();
				}}
			/>
		</SectionCard>

		<SectionCard
			id="tags"
			variant="plain"
			reorderable={movable}
			label="tags"
			icon={TagsIcon}
			open={postSections.isOpen('tags')}
			ontoggle={() => postSections.toggle('tags')}
			onmove={(d) => postSections.move('tags', d)}
			order={movable ? postSections.pos('tags') : undefined}
		>
			<Combobox
				items={tags.map((t) => ({ name: t.name, count: t.posts }))}
				multiple
				selected={draft.tags}
				emptyLabel="choose tags"
				create={(n) => client.createTag(n)}
				onchange={(t) => {
					draft.tags = t;
					touch();
				}}
			/>
		</SectionCard>

		<!-- Media section (owner call): cover + body-insert entries live here;
		     the stock <select> became a real preview + dialog (one ImagePicker
		     for both jobs — the library grid and the upload queue are shared
		     with the photos page). -->
		<SectionCard
			id="media"
			variant="plain"
			reorderable={movable}
			label="media"
			icon={Image}
			open={postSections.isOpen('media')}
			ontoggle={() => postSections.toggle('media')}
			onmove={(d) => postSections.move('media', d)}
			order={movable ? postSections.pos('media') : undefined}
		>
			{#if draft.thumbnail}
				<div
					class="relative min-h-24 w-full overflow-hidden rounded-md border border-border {coverReady
						? ''
						: 'thumb-shimmer'}"
				>
					<img
						bind:this={coverImgEl}
						src={draft.thumbnail}
						alt="Cover preview"
						class="block h-auto w-full transition-opacity duration-200 {coverReady
							? 'opacity-100'
							: 'opacity-0'}"
						onload={() => (coverDecoded = draft.thumbnail)}
					/>
				</div>
				<div class="flex flex-wrap gap-1.5">
					<button
						type="button"
						onclick={() => (pickerMode = 'thumbnail')}
						class="rounded-md border border-border px-3 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
					>
						change cover
					</button>
					<button
						type="button"
						onclick={() => {
							draft.thumbnail = null;
							touch();
						}}
						class="rounded-md border border-border px-3 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:text-danger"
					>
						Clear
					</button>
				</div>
			{:else}
				<button
					type="button"
					onclick={() => (pickerMode = 'thumbnail')}
					class="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/40 font-mono text-[11px] text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
				>
					<Image class="size-4" aria-hidden="true" />
					Choose cover
				</button>
			{/if}
			<button
				type="button"
				onclick={() => (pickerMode = 'insert')}
				class="flex items-center gap-2 self-start rounded-md border border-border px-3 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
			>
				<ImagePlus class="size-3" />
				insert image…
			</button>
		</SectionCard>

		<SectionCard
			id="export"
			variant="plain"
			reorderable={movable}
			hint="Portable author artifacts — the markdown file, the PDF print, the clipboard copy. lumen still holds the post; this exports it."
			label="export"
			icon={Download}
			open={postSections.isOpen('export')}
			ontoggle={() => postSections.toggle('export')}
			onmove={(d) => postSections.move('export', d)}
			order={movable ? postSections.pos('export') : undefined}
		>
			<div class="flex flex-col gap-1.5">
				<button
					type="button"
					onclick={exportMd}
					class="flex items-center gap-2.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground active:scale-[0.99]"
				>
					<Download class="size-3.5" /> Download markdown
				</button>
				<button
					type="button"
					onclick={exportPdf}
					class="flex items-center gap-2.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground active:scale-[0.99]"
				>
					<Printer class="size-3.5" />Save as PDF
				</button>
				<button
					type="button"
					onclick={copyMd}
					class="flex items-center gap-2.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground active:scale-[0.99]"
				>
					<ClipboardCopy class="size-3.5" /> Copy markdown
				</button>
			</div>
		</SectionCard>

		{#if !isNew && seed}
			<SectionCard
				id="timeline"
				variant="plain"
				reorderable={movable}
				label="timeline"
				icon={History}
				open={postSections.isOpen('timeline')}
				ontoggle={() => postSections.toggle('timeline')}
				onmove={(d) => postSections.move('timeline', d)}
				order={movable ? postSections.pos('timeline') : undefined}
			>
				<div class="flex flex-col gap-1 font-mono text-[11px] text-muted-foreground">
					<span>created · {fmtDay(seed.createdAt)}</span>
					<span>published · {fmtDay(publishedAt)}</span>
					<span>updated · {updatedAt ? fmtDay(updatedAt) : '—'}</span>
					<span>rev {rev}</span>
				</div>
			</SectionCard>
		{/if}
	{/snippet}

	<!-- Phones: the same rail arrives as a bottom sheet, summoned by the
	     `post` chip in the controls row (RailDrawer is sheet-only now). -->
	<RailDrawer
		label="Post actions and settings"
		heading="Post settings"
		bind:open={railSheet}
		bind:trigger={railSheetTrigger}
	>
		{@render railBody(false)}
	</RailDrawer>

	{#if saveAsk}
		<SaveConfirmDialog
			heading={saveAsk === 'publish' ? 'Publish changes?' : 'Save changes?'}
			changed={confirmChanged}
			bodyChanged={confirmBody}
			rev={isNew ? null : rev}
			confirmLabel={saveAsk === 'publish'
				? 'Publish'
				: status === 'published'
					? 'Save Post'
					: 'Save draft'}
			canDiff={!isNew}
			onConfirm={confirmAsk}
			onCheckDiff={askDiff}
			onClose={() => (saveAsk = null)}
		/>
	{/if}

	<!-- The link door (§5.4): a small sheet above the OS keyboard. The
	     selection was captured at open; Insert answers through the same
	     template pipeline the toolbar uses. -->
	<LinkSheet
		bind:open={linkSheet}
		prefill={linkSelection.text}
		oninsert={(text, url) => applyTemplate(linkEdit(docSelection(linkSelection), text, url))}
	/>
	{#if leaveOpen}
		<Confirm
			heading="Discard unsaved changes?"
			description="the draft's edits in progress are not saved anywhere — leaving now drops them"
			confirmLabel="Discard"
			onConfirm={leave}
			onClose={() => (leaveOpen = false)}
		/>
	{/if}
	{#if confirmDelete}
		<DeleteDialog
			heading={`Delete “${draft.title || 'Untitled'}”?`}
			description="This removes the post for good — drafts and published pages alike. To confirm, type the complete slug below."
			confirmText={draft.slug}
			submitText="Delete this post"
			onConfirm={remove}
			onClose={() => (confirmDelete = false)}
		/>
	{/if}

	{#if pickerMode}
		<ImagePicker
			mode={pickerMode}
			{photos}
			onClose={() => (pickerMode = null)}
			onPick={(p) => {
				if (pickerMode === 'thumbnail') {
					draft.thumbnail = p.src;
					touch();
				} else if (pickerMode === 'upload-cover') {
					draft.thumbnail = p.src;
					touch();
				} else if (pickerMode === 'insert' || pickerMode === 'upload') {
					// upload mode's "library (now)" rows are pickable too —
					// choosing one mid-flow obviously means "use this one"
					editorApi?.insertAtCursor(`![${p.alt}](${p.src})\n`);
				}
				pickerMode = null;
			}}
			// 'upload' is the palette child-command's door: upload THEN apply —
			// every finished upload lands at the cursor, dialog stays open
			// (multi-upload sessions are normal), close is the user's call
			onUploaded={(p) => {
				if (pickerMode === 'upload') editorApi?.insertAtCursor(`![${p.alt}](${p.src})\n`);
				// a cover is singular: the first finished upload IS the job — set and close
				else if (pickerMode === 'upload-cover') {
					draft.thumbnail = p.src;
					touch();
					pickerMode = null;
				}
			}}
		/>
	{/if}
</section>

<style>
	/* The preview pane's own headline (the article header above the prose)
	   owns the title; the markdown body's leading H1 would print it twice.
	   Only a FIRST-BLOCK h1 is hidden: a post that opens with prose keeps
	   every heading it wrote. */
	:global(#pane-preview .prose > h1:first-child) {
		display: none;
	}

	/* The phone frame's bottom band is the compose bar alone; the editor's
	   cursor readout stays on the tablet and desktop where the pane bars
	   carry the same instrument grammar. */
	@media (max-width: 42.99rem) {
		:global(#pane-write [aria-label='Editor status']) {
			display: none;
		}
	}
</style>
