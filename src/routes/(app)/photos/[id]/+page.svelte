<script lang="ts">
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		ExternalLink,
		Info,
		Link,
		Minus,
		PanelRightClose,
		PanelRightOpen,
		Plus,
		Trash2
	} from 'lucide-svelte';
	import { beforeNavigate, goto, refreshAll } from '$app/navigation';
	import Confirm from '#lib/components/Confirm.svelte';
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import Combobox from '#lib/components/Combobox.svelte';
	import Textarea from '#lib/components/ui/textarea/textarea.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import DeleteDialog from '#lib/components/DeleteDialog.svelte';
	import RailDrawer from '#lib/components/RailDrawer.svelte';
	import PageHeader from '#lib/components/content/page-header.svelte';
	import { flash } from '#lib/flash.svelte.ts';
	import { client } from '#lib/api/client.ts';
	import type { CollectionCount } from '#lib/api/types.ts';
	import { photoRail } from '#lib/rails.svelte.ts';
	import { editField, stateToggle, vocabSubmenu } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	$effect(() => photoRail.init());

	/* ── Dirty-state form (owner call): metadata is a FORM with explicit save,
	   not auto-patched fields. Draft starts from the server copy; the baseline
	   re-arms on each successful PATCH. Both live HERE, not in the sheet/rail —
	   hiding the pane never hides the edits. */
	// svelte-ignore state_referenced_locally
	let draft = $state({
		alt: data.photo.alt,
		collection: data.photo.collection,
		gallery: data.photo.gallery
	});
	// svelte-ignore state_referenced_locally
	let baseline = $state({ ...draft });
	// palette photo→photo navigation reuses this component: re-baseline when
	// the server photo identity changes (never clobber mid-edit on revalidation
	// of the SAME photo)
	// The initial capture is the point: only later identity changes re-baseline.
	// svelte-ignore state_referenced_locally
	let lastId = $state(data.photo.id);
	$effect(() => {
		const p = data.photo;
		if (p.id === lastId) return;
		lastId = p.id;
		draft = { alt: p.alt, collection: p.collection, gallery: p.gallery };
		baseline = { ...draft };
	});

	const dirtyAlt = $derived(draft.alt !== baseline.alt);
	const dirtyCollection = $derived(draft.collection !== baseline.collection);
	const dirtyGallery = $derived(draft.gallery !== baseline.gallery);
	const dirty = $derived(dirtyAlt || dirtyCollection || dirtyGallery);

	let saving = $state(false);
	let failed = $state('');
	let message = $state('');

	// Unsaved-changes guards, lifted from PostEditor: the browser prompt on
	// close/reload, and a confirm on SPA navigation (beforeunload doesn't fire
	// there). guardOff is the deliberate-exit latch (delete → goto).
	let guardOff = $state(false);
	$effect(() => {
		if (!dirty) return;
		const block = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener('beforeunload', block);
		return () => window.removeEventListener('beforeunload', block);
	});
	// D15: the native confirm → the house confirm — cancel the navigation,
	// ask in the estate's voice, re-navigate past the latch on Leave.
	let leaveTo = $state('');
	let leaveOpen = $state(false);
	beforeNavigate((e) => {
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
		void goto(leaveTo);
	}

	async function save() {
		if (!dirty || saving) return;
		saving = true;
		failed = '';
		try {
			await client.updatePhoto(data.photo.id, {
				alt: draft.alt,
				collection: draft.collection,
				gallery: draft.gallery
			});
			baseline = { ...draft };
			flash({ kind: 'ok', title: 'Metadata saved' });
			// server facts (and the collections' counts) refresh underneath the
			// now-clean form; the draft/baseline survive because re-baselining
			// is gated on photo IDENTITY above. refreshAll, not the predicate
			// invalidate: the predicate only re-runs loads that called
			// depends() — which this load never did (a silent no-op until
			// 2026-11-23; refreshAll re-runs every load of the active page).
			void refreshAll();
		} catch (e) {
			// keep the edits — a failed save never silently reverts the form
			failed = e instanceof Error ? e.message : 'save failed';
			flash({ kind: 'danger', title: 'Save failed', description: failed, sticky: true });
		}
		saving = false;
	}

	// ⌘S like the editor — one keystroke grammar for "commit this form"
	$effect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
				e.preventDefault();
				void save();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	/* ── Page-context palette commands (control-center round 2): the whole
	   metadata pane is ⌘K-reachable. Every commit writes the DRAFT — the
	   palette reaches the form, never around it: persistence stays the
	   explicit Save-changes (⌘S), dirty marks light up exactly as typing
	   does. Built with the command kit: the same shapes as the editor, the
	   same behavior on every page. ──────────────────────────────────────── */
	// Eager vocabulary ride (the Combobox contract, palette edition): a just-
	// created collection lists its own row before any reload.
	let createdCollections = $state<CollectionCount[]>([]);
	$effect(() => {
		const vocab = [
			...data.collections,
			...createdCollections.filter((c) => !data.collections.some((d) => d.name === c.name))
		];
		const cmds: Command[] = [
			{
				id: 'photo.save',
				title: 'Save image metadata',
				group: 'actions',
				shortcut: dirty ? '⌘S' : 'saved',
				run: () => void save()
			},
			editField({
				id: 'photo.alt',
				title: 'Set alt text',
				pill: 'alt',
				seed: draft.alt,
				commit: (v) => {
					draft.alt = v;
				}
			}),
			vocabSubmenu({
				id: 'photo.collection',
				title: 'Set collection',
				// single-home vocabulary: picking SETS, 'uncategorized' clears
				vocab: [
					{ name: 'uncategorized' },
					...vocab.map((c) => ({
						name: c.name,
						hint: `${c.photos} ${c.photos === 1 ? 'photo' : 'photos'}`
					}))
				],
				isOn: (n) => draft.collection === (n === 'uncategorized' ? null : n),
				pick: (n) => {
					draft.collection = n === 'uncategorized' ? null : n;
				},
				create: (raw) => {
					const q = raw.trim().toLowerCase();
					if (!q || q === 'uncategorized') return null;
					const name = slugify(q);
					if (!name || vocab.some((c) => c.name === name)) return null;
					return { name, start: () => client.createCollection(name) };
				},
				onCreated: (name) => {
					createdCollections = [...createdCollections, { name, photos: 0 }];
					draft.collection = name;
				}
			}),
			stateToggle({
				id: 'photo.gallery',
				title: 'Toggle gallery',
				on: draft.gallery,
				onHint: 'in gallery',
				offHint: 'hidden',
				keepOpen: true, // form edit: flip, verify, chain into Save — one session
				run: () => {
					draft.gallery = !draft.gallery;
				}
			}),
			{ id: 'photo.link', title: 'Copy link', group: 'actions', run: () => void copyLink() },
			{
				id: 'photo.download',
				title: 'Download image',
				group: 'actions',
				run: () => void download()
			},
			{
				id: 'photo.delete',
				title: 'Delete image…',
				group: 'actions',
				run: () => (confirmDelete = true)
			}
		];
		setPageCommands(cmds);
		return () => setPageCommands([]);
		// reads draft fields for seeds/hints — re-registers as they change;
		// dirty keeps the ⌘S hint honest (save-vs-saved in the hint column)
	});

	/* ── Download: blob save-as when we may (same-origin; CORS-friendly
	   cross-origin), plain tab as the honest fallback. ─────────────────────── */
	const slugify = (s: string) =>
		s
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 48);
	async function download() {
		const abs = new URL(data.photo.src, location.origin);
		try {
			const res = await fetch(abs.href);
			if (!res.ok) throw new Error(String(res.status));
			const blob = await res.blob();
			const ext =
				/\.([a-z0-9]{2,5})$/i.exec(abs.pathname)?.[1] ??
				blob.type.split('/')[1]?.replace(/^jpeg$/, 'jpg') ??
				'jpg';
			const name = `${slugify(draft.alt) || data.photo.id}.${ext.toLowerCase()}`;
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = name;
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 30_000);
		} catch {
			// CORS said no (the CDN may allow it later; the mock is same-origin
			// so this path is Phase B's) — the browser can still serve it as a page
			window.open(abs.href, '_blank', 'noopener');
		}
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(new URL(data.photo.src, location.origin).href);
			message = 'link copied';
		} catch {
			message = 'clipboard blocked by the browser';
		}
		setTimeout(() => (message = ''), 2500);
	}

	/* ── Delete: warn loudly, allow anyway. The dialog carries the list of
	   citing posts; the page already shows it (USED IN), so nothing is hidden
	   behind the button. ──────────────────────────────────────────────────── */ let confirmDelete =
		$state(false);
	const nRefs = $derived(data.references.length);
	const deleteDescription = $derived(
		nRefs
			? `Removing this image takes it out of the library for good — the stored file is deleted with it. ${nRefs} ${nRefs === 1 ? 'post' : 'posts'} embed${nRefs === 1 ? 's' : ''} it and will show a broken picture afterwards:`
			: 'Removing this image takes it out of the library for good — the stored file is deleted with it. No post embeds this one.'
	);
	async function remove() {
		await client.deletePhoto(data.photo.id);
		guardOff = true; // deliberate exit — the dirty guard must not strand the escape
		await goto('/photos');
	}

	const fmtDate = (iso: string) =>
		new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', year: 'numeric' }).format(
			new Date(iso)
		);
	const fmtDateTime = (iso: string) =>
		new Intl.DateTimeFormat('en-GB', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(new Date(iso));

	/* ── The EXIF block's rows: only the fields that survived the upload's
	   capture + lumen's allowlist, in the photographer's reading order. ──── */
	const fmtAperture = (n: number) => `f/${Number(n.toFixed(1))}`;
	const exifRows = $derived.by(() => {
		const x = data.photo.exif;
		if (!x) return [];
		const rows: { k: string; v: string }[] = [];
		if (x.camera) rows.push({ k: 'Camera', v: x.camera });
		if (x.lens) rows.push({ k: 'Lens', v: x.lens });
		const exposure = [
			x.shutter,
			x.aperture ? fmtAperture(x.aperture) : '',
			x.iso ? `ISO ${x.iso}` : ''
		]
			.filter(Boolean)
			.join(' · ');
		if (exposure) rows.push({ k: 'Exposure', v: exposure });
		if (x.takenAt) rows.push({ k: 'Taken', v: fmtDateTime(x.takenAt) });
		return rows;
	});

	/* ── Rail (lg+ curtain) vs sheet (<lg) — one snippet serves both ──────── */
	let detailsSheet = $state(false);
	let sheetTrigger = $state<HTMLElement | null>(null);

	/* ── Preview zoom: Fit is the default (the whole image, letterboxed);
	   1:1 is the stored pixel size inside a scrollable viewport. Fit zoom
	   sizes the fitted box to fit×zoom (layout, no transform), so both
	   leading and trailing edges live in the scroll range. Both modes are
	   real — no decorative percentage. */
	const ZOOM_MIN = 0.5;
	const ZOOM_MAX = 2;
	let zoom = $state(1);
	let pixelPerfect = $state(false);
	let previewViewport = $state<HTMLElement | null>(null);
	let previewFrame = $state<HTMLElement | null>(null);
	let fitW = $state(0);
	let fitH = $state(0);
	const zoomSteps = [0.5, 0.75, 1, 1.25, 1.5, 2];

	// The zoom box is LAYOUT, not transform: stage = fitted-content box × zoom.
	// `m-auto` centres it while it fits and resolves to 0 once it overflows,
	// so scroll 0 is the true leading edge and max scroll reaches the tail.
	const stageWidth = $derived(
		pixelPerfect ? data.photo.width * zoom : fitW > 0 ? fitW * zoom : undefined
	);
	const stageHeight = $derived(
		pixelPerfect ? data.photo.height * zoom : fitH > 0 ? fitH * zoom : undefined
	);

	// The fitted-content box: the largest W×H with the photo's aspect that
	// fits the padded canvas. Measured (and re-measured on rail/window resize).
	$effect(() => {
		const el = previewFrame;
		const pw = data.photo.width;
		const ph = data.photo.height;
		if (!el || typeof ResizeObserver === 'undefined' || !pw || !ph) return;
		const ro = new ResizeObserver(([entry]) => {
			if (!entry) return;
			const { width, height } = entry.contentRect;
			const scale = Math.min(width / pw, height / ph);
			if (!(scale > 0) || !Number.isFinite(scale)) return;
			fitW = pw * scale;
			fitH = ph * scale;
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	function stepZoom(dir: 1 | -1) {
		const above = zoomSteps.find((z) => z > zoom + 0.001);
		const below = [...zoomSteps].reverse().find((z) => z < zoom - 0.001);
		const next = dir > 0 ? (above ?? zoom) : (below ?? zoom);
		zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
	}
	async function resetPreviewScroll() {
		// Fit/1:1 both start at the fitted origin — a scroll left over from
		// the previous mode must not strand the next view halfway down.
		await tick();
		if (!previewViewport) return;
		previewViewport.scrollLeft = 0;
		previewViewport.scrollTop = 0;
	}
	function fitPreview() {
		pixelPerfect = false;
		zoom = 1;
		void resetPreviewScroll();
	}
	function actualSize() {
		pixelPerfect = true;
		zoom = 1;
		void resetPreviewScroll();
	}
</script>

<svelte:head>
	<title>{data.photo.alt || data.photo.id} · Photos · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 flex-col gap-4">
	<!-- Page header (§14.4): the parent hop rides INLINE with the title,
	     the page's own verbs at the right. The raw stored filename never
	     renders here — dimensions + created date are the honest facts. -->
	<PageHeader
		title={data.photo.alt || data.photo.id}
		subtitle={`${data.photo.width}×${data.photo.height} · created ${fmtDate(data.photo.createdAt)}`}
	>
		{#snippet lead()}
			<Button
				href="/photos"
				variant="quiet"
				size="mobile-chip"
				class="gap-1.5 px-2 sm:px-3"
				title="Back to photos"
			>
				<ChevronLeft class="size-3.5" aria-hidden="true" />
				<span class="sr-only sm:not-sr-only">Photos</span>
			</Button>
		{/snippet}
		{#snippet actions()}
			<!-- Icon-only below sm (390 keeps the copy column whole); the label
				     lives in an sr-only span, so the accessible name holds at every
				     width and the text verbs return at sm+. The 32px chips ride a
				     16px gap below sm, so their 48dp hit frames never overlap. -->
			<div class="flex items-center gap-4 sm:gap-2">
				<Button
					type="button"
					variant="quiet"
					size="mobile-chip"
					class="gap-1.5 px-2 sm:px-3"
					title="Download image"
					onclick={() => void download()}
				>
					<Download class="size-3.5" aria-hidden="true" />
					<span class="sr-only sm:not-sr-only">Download</span>
				</Button>
				<Button
					type="button"
					variant="quiet"
					size="mobile-chip"
					class="gap-1.5 px-2 sm:px-3"
					title="Copy link"
					onclick={() => void copyLink()}
				>
					<Link class="size-3.5" aria-hidden="true" />
					<span class="sr-only sm:not-sr-only">Copy link</span>
				</Button>
				<Button
					href={data.photo.src}
					target="_blank"
					rel="noopener"
					variant="quiet"
					size="mobile-chip"
					class="gap-1.5 px-2 sm:px-3"
					title="Open image"
				>
					<ExternalLink class="size-3.5" aria-hidden="true" />
					<span class="sr-only sm:not-sr-only">Open image</span>
				</Button>
				<!-- Details key (below lg): the pane lives in a sheet there. -->
				<Button
					type="button"
					variant="quiet"
					size="mobile-chip"
					class="gap-1.5 px-2 lg:hidden"
					bind:ref={sheetTrigger}
					onclick={() => (detailsSheet = true)}
					aria-haspopup="dialog"
					aria-expanded={detailsSheet}
					aria-label="Open details"
					title="Details"
				>
					<Info class="size-3.5" aria-hidden="true" />
				</Button>
			</div>
		{/snippet}
	</PageHeader>

	<div class="flex min-h-0 flex-1 gap-4">
		<div class="flex min-w-0 grow flex-col gap-3 overflow-y-auto overscroll-contain pr-1">
			<!-- Preview canvas: permanently dark so a white photo still reads —
		     a lightbox backdrop, not a theme surface (layout.css). The image
		     lives in a scrollable viewport and is contained, never covered:
		     the full frame (and its watermark) must read at every width. -->
			<div
				data-slot="photo-preview"
				class="photo-canvas relative flex min-h-[45vh] flex-1 overflow-hidden rounded-lg border border-border"
			>
				<div
					data-slot="photo-viewport"
					class="absolute inset-0 overflow-auto"
					bind:this={previewViewport}
				>
					<div
						data-slot="photo-frame"
						class="flex h-full w-full p-4 pb-16"
						bind:this={previewFrame}
					>
						<!-- The stage is the fitted-content box × zoom. Layout, not
						     transform: `m-auto` centres while it fits and resolves
						     to 0 once it overflows, so every edge is scrollable. -->
						<div
							data-slot="photo-stage"
							class="m-auto shrink-0 transition-[width,height] duration-150"
							style:width={stageWidth ? `${stageWidth}px` : undefined}
							style:height={stageHeight ? `${stageHeight}px` : undefined}
						>
							<img
								src={data.photo.src}
								alt={draft.alt}
								width={data.photo.width}
								height={data.photo.height}
								data-slot="photo-preview-image"
								data-fit={!pixelPerfect}
								class="block object-contain {stageWidth
									? 'h-full w-full'
									: 'max-h-full max-w-full'}"
							/>
						</div>
					</div>
				</div>
				<span
					class="absolute top-3 right-3 rounded-md border border-white/10 bg-white/10 px-2 py-1 font-mono text-[10px] text-white/70 tabular-nums backdrop-blur"
				>
					{data.photo.width} × {data.photo.height}
				</span>

				<!-- The frame's floating viewer toolbar. Zoom and the two modes are
			     real transforms of this image; copy/open use the same public
			     doors as the header. Download stays in the header. -->
				<div
					data-slot="photo-canvas-toolbar"
					role="toolbar"
					aria-label="Preview controls"
					class="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-[1.375rem] rounded-[10px] border border-white/15 bg-[#18181b]/90 p-1.5 text-white shadow-[0_12px_32px_#00000066] backdrop-blur"
				>
					<!-- Each 44px hit frame gets its own slot: the zoom cluster
					     clears coarse-pointer 48dp, the pairs clear 44px. -->
					<div class="flex items-center gap-3.5">
						<button
							type="button"
							class="touch-target grid size-7 place-items-center rounded-md transition-colors hover:bg-white/10 disabled:opacity-40"
							aria-label="Zoom out"
							title="Zoom out"
							disabled={zoom <= ZOOM_MIN}
							onclick={() => stepZoom(-1)}
						>
							<Minus class="size-3.5" aria-hidden="true" />
						</button>
						<span
							data-slot="photo-zoom-level"
							class="w-10 text-center font-mono text-[10px] tabular-nums"
							aria-live="polite"
						>
							{Math.round(zoom * 100)}%
						</span>
						<button
							type="button"
							class="touch-target grid size-7 place-items-center rounded-md transition-colors hover:bg-white/10 disabled:opacity-40"
							aria-label="Zoom in"
							title="Zoom in"
							disabled={zoom >= ZOOM_MAX}
							onclick={() => stepZoom(1)}
						>
							<Plus class="size-3.5" aria-hidden="true" />
						</button>
					</div>
					<span aria-hidden="true" class="hidden h-5 w-px bg-white/15 sm:block"></span>
					<div class="flex items-center gap-6">
						<button
							type="button"
							class="touch-target h-7 rounded-md px-2 text-[10px] font-medium transition-colors {!pixelPerfect
								? 'bg-white/15 text-white'
								: 'text-white/80 hover:bg-white/10'}"
							aria-label="Fit to view"
							aria-pressed={!pixelPerfect}
							title="Fit to view"
							onclick={fitPreview}
						>
							Fit
						</button>
						<button
							type="button"
							class="touch-target h-7 rounded-md px-2 text-[10px] font-medium transition-colors {pixelPerfect
								? 'bg-white/15 text-white'
								: 'text-white/80 hover:bg-white/10'}"
							aria-label="Actual size"
							aria-pressed={pixelPerfect}
							title="Actual size"
							onclick={actualSize}
						>
							1:1
						</button>
					</div>
					<span aria-hidden="true" class="hidden h-5 w-px bg-white/15 sm:block"></span>
					<!-- Under 385px the canvas is narrower than the full toolbar;
					     copy/open also live in the page header, so the secondary
					     pair yields rather than overflowing the frame. -->
					<div class="flex items-center gap-6 max-[384px]:hidden">
						<button
							type="button"
							class="touch-target grid size-7 place-items-center rounded-md transition-colors hover:bg-white/10"
							aria-label="Copy image link"
							title="Copy link"
							onclick={() => void copyLink()}
						>
							<Link class="size-3.5" aria-hidden="true" />
						</button>
						<a
							href={data.photo.src}
							target="_blank"
							rel="noopener"
							class="touch-target grid size-7 place-items-center rounded-md transition-colors hover:bg-white/10"
							aria-label="Open image in new tab"
							title="Open image"
						>
							<ExternalLink class="size-3.5" aria-hidden="true" />
						</a>
					</div>
				</div>
			</div>

			{#if message}
				<p class="w-fit rounded-sm bg-brand/10 px-3 py-1 text-xs text-brand" role="status">
					{message}
				</p>
			{/if}
		</div>

		<!-- Metadata pane (lg+): the established curtain — 356px ↔ w-9 strip,
	     200ms width, persisted via photoRail. Body is ONE snippet also riding
	     the mobile sheet; the card fills the body row so Save stays at its
	     foot (the frame's rail). -->
		<div
			class="hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block {photoRail.collapsed
				? 'w-9'
				: 'w-[356px]'}"
		>
			{#if photoRail.collapsed}
				<button
					type="button"
					onclick={photoRail.toggle}
					aria-label="Open details"
					class="flex w-9 flex-col items-center gap-3 rounded-lg border border-border bg-card py-3 text-muted-foreground transition-colors hover:text-foreground"
				>
					<PanelRightOpen class="size-4" />
					<span class="font-mono text-[10px] tracking-widest uppercase [writing-mode:vertical-rl]">
						details{#if dirty}
							· edit{/if}
					</span>
				</button>
			{:else}
				<aside
					transition:fade={{ duration: 120 }}
					class="flex h-full min-h-0 w-[356px] flex-col rounded-lg border border-border bg-card"
					aria-label="Photo details"
				>
					<div class="flex items-center justify-between px-4 pt-4 pb-3">
						<p class="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground">
							METADATA
						</p>
						<button
							type="button"
							class="grid size-6 place-items-center rounded-md bg-muted/60 text-muted-foreground transition-colors hover:text-foreground"
							onclick={photoRail.toggle}
							aria-label="Collapse details"
							title="Collapse details"
						>
							<PanelRightClose class="size-3.5" aria-hidden="true" />
						</button>
					</div>
					<div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
						{@render paneBody(true)}
					</div>
				</aside>
			{/if}
		</div>
	</div>
</section>

<!-- Sheet (<lg): same body, dirty state stays in the page — closing the
     sheet hides the UI, never the edits. -->
<RailDrawer label="Photo details" bind:open={detailsSheet} bind:trigger={sheetTrigger}>
	{#if dirty}
		<!-- the band scrolls with the sheet body; the badge keeps save/delete
		     visible even when the pane is off-screen mid-scroll -->
		<p class="font-mono text-[10px] text-brand" role="status">unsaved changes</p>
	{/if}
	{@render paneBody(false)}
</RailDrawer>

{#snippet paneBody(rail: boolean)}
	<div class="flex min-h-full flex-col gap-4 pt-1">
		<label class="flex flex-col gap-1">
			<span
				class="flex items-center gap-1.5 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase"
			>
				{#if dirtyAlt}
					<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
				{/if}
				Alt text
			</span>
			<span class="text-[10px] leading-[15px] text-muted-foreground/70">
				Reads aloud to screen readers and describes the image for search.
			</span>
			<Textarea
				rows={2}
				class="rounded-md border-transparent bg-muted/50 px-2 py-1.5 text-xs transition-colors focus-visible:border-brand"
				bind:value={draft.alt}
				placeholder="describe the image for readers and search…"
			/>
		</label>

		<div class="flex flex-col gap-1">
			<span
				class="flex items-center gap-1.5 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase"
			>
				{#if dirtyCollection}
					<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
				{/if}
				Collection
			</span>
			<span class="text-[10px] leading-[15px] text-muted-foreground/70">
				Groups the image on the blog's Gallery page.
			</span>
			<Combobox
				items={data.collections.map((c) => ({ name: c.name, count: c.photos }))}
				multiple={false}
				selected={draft.collection ? [draft.collection] : []}
				emptyLabel="uncategorized"
				noneLabel="uncategorized"
				create={(n) => client.createCollection(n)}
				onchange={(next) => (draft.collection = next[0] ?? null)}
			/>
		</div>

		<div class="flex items-center justify-between gap-4">
			<span class="flex flex-col gap-0.5">
				<span class="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
					{#if dirtyGallery}
						<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
					{/if}
					Public gallery
				</span>
				<span class="text-[10px] leading-[15px] text-muted-foreground/70">
					Shown on the blog's Gallery page
				</span>
			</span>
			<!-- teal: photos' wayfinding hue, switch grammar -->
			<button
				type="button"
				role="switch"
				aria-checked={draft.gallery}
				aria-label="Public gallery"
				onclick={() => (draft.gallery = !draft.gallery)}
				class="touch-target relative h-6 w-11 shrink-0 rounded-full border transition-colors {draft.gallery
					? 'border-accent-teal bg-accent-teal/25'
					: 'border-border bg-muted/40'}"
			>
				<span
					class="absolute top-0.5 left-0.5 size-5 rounded-full transition-transform {draft.gallery
						? 'translate-x-5 bg-accent-teal'
						: 'translate-x-0 bg-background'} border border-border/60"
				></span>
			</button>
		</div>

		<div class="border-t border-border/70"></div>

		<div class="flex flex-col gap-2">
			<div class="flex items-center justify-between gap-3">
				<p class="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground">
					USED IN · {nRefs}
				</p>
				<span class="text-[10px] text-muted-foreground/70">updates automatically</span>
			</div>
			{#if nRefs}
				<ul class="flex flex-col gap-1.5">
					{#each data.references as ref (ref.slug)}
						<li>
							<a
								href="/posts/{ref.slug}"
								class="flex items-center gap-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
							>
								<ChevronRight class="size-3 shrink-0 text-brand" />
								<span class="min-w-0 truncate">{ref.title}</span>
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-[10px] leading-[15px] text-muted-foreground/70">no post embeds this image</p>
			{/if}
		</div>

		<!-- THE EXIF BLOCK (Round B, owner sketch): the capture's curated
		     subset. lumen stored ONLY the allowlist — what renders here is
		     what survived it, GPS never existed. Null = the honest empty
		     state (pre-capture uploads). -->
		<div class="flex flex-col gap-1">
			{#if exifRows.length}
				<dl class="flex flex-col gap-1 font-mono text-[10px]">
					{#each exifRows as row (row.k)}
						<div class="flex items-baseline justify-between gap-3">
							<dt class="shrink-0 text-muted-foreground/70">{row.k}</dt>
							<dd class="min-w-0 truncate text-foreground/90">{row.v}</dd>
						</div>
					{/each}
				</dl>
			{:else}
				<p class="text-[10px] leading-[15px] text-muted-foreground/70">
					no EXIF — uploaded before capture
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-1">
			<p class="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground">
				PUBLIC URL
			</p>
			<div class="flex h-[30px] items-center justify-between gap-2 rounded-md bg-muted/50 px-2">
				<span
					class="min-w-0 truncate font-mono text-[10px] text-foreground/90 select-all"
					title={data.photo.src}>{data.photo.src}</span
				>
				<button
					type="button"
					class="touch-target grid size-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground"
					onclick={() => void copyLink()}
					aria-label="Copy image URL"
					title="Copy image URL"
				>
					<Link class="size-3" aria-hidden="true" />
				</button>
			</div>
			<p class="text-[9px] leading-[13px] text-muted-foreground/60">
				the private storage key never leaves lumen — only this public URL is shown.
			</p>
			{#if failed}
				<p class="text-[10px] text-danger" role="alert">{failed}</p>
			{/if}
		</div>

		<div class="grow"></div>

		<!-- Action band: pinned at the bottom of whichever surface hosts the
		     pane. Save changes is the only filled verb; Delete stays the
		     single destructive outline. -->
		<div
			class="flex flex-col gap-2 border-t border-border/70 pt-4 {rail
				? 'sticky bottom-0 bg-card'
				: ''}"
		>
			<div data-slot="photo-actions" class="flex items-center gap-2">
				<Button
					type="button"
					variant="primary"
					size="default"
					class="h-10 min-w-0 flex-1 justify-center active:scale-[0.98] disabled:opacity-40"
					onclick={() => void save()}
					disabled={!dirty || saving}
				>
					{saving ? 'saving…' : 'Save changes'}
				</Button>
				<Button
					type="button"
					variant="quiet"
					class="h-10 shrink-0 justify-center gap-1.5 border-danger/40 text-danger hover:border-danger hover:bg-danger/10 active:scale-[0.98]"
					aria-label="Delete image"
					onclick={() => (confirmDelete = true)}
				>
					<Trash2 class="size-3.5" /> Delete
				</Button>
			</div>
		</div>
	</div>
{/snippet}

{#if leaveOpen}
	<Confirm
		heading="Discard unsaved metadata changes?"
		description="the alt text and collection edits in progress are not saved anywhere — leaving now drops them"
		confirmLabel="Discard"
		onConfirm={leave}
		onClose={() => (leaveOpen = false)}
	/>
{/if}
{#if confirmDelete}
	<DeleteDialog
		heading="Delete this image?"
		description={deleteDescription}
		confirmText={data.photo.id}
		confirmLabel="confirm photo id"
		submitText="Delete this image"
		references={data.references}
		onConfirm={remove}
		onClose={() => (confirmDelete = false)}
	/>
{/if}
