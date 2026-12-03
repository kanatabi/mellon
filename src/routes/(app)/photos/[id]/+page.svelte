<script lang="ts">
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		ExternalLink,
		Eye,
		EyeOff,
		Info,
		Link,
		PanelRightClose,
		PanelRightOpen,
		Trash2
	} from 'lucide-svelte';
	import { beforeNavigate, goto, refreshAll } from '$app/navigation';
	import Confirm from '#lib/components/Confirm.svelte';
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

	/* ── The EXIF block's rows: only the fields that survived the upload's
	   capture + lumen's allowlist, in the photographer's reading order. ──── */
	const fmtAperture = (n: number) => `f/${Number(n.toFixed(1))}`;
	const exifRows = $derived.by(() => {
		const x = data.photo.exif;
		if (!x) return [];
		const rows: { k: string; v: string }[] = [];
		if (x.takenAt) rows.push({ k: 'taken', v: fmtDate(x.takenAt) });
		if (x.camera) rows.push({ k: 'camera', v: x.camera });
		if (x.lens) rows.push({ k: 'lens', v: x.lens });
		if (x.iso) rows.push({ k: 'iso', v: String(x.iso) });
		if (x.aperture) rows.push({ k: 'aperture', v: fmtAperture(x.aperture) });
		if (x.shutter) rows.push({ k: 'shutter', v: x.shutter });
		return rows;
	});

	/* ── Rail (lg+ curtain) vs sheet (<lg) — one snippet serves both ──────── */
	let detailsSheet = $state(false);
	let sheetTrigger = $state<HTMLElement | null>(null);
	const fmtDate = (iso: string) =>
		new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', year: 'numeric' }).format(
			new Date(iso)
		);
	// The stored file's name comes from the served path (no extra field).
	const fileOf = (src: string) => src.split('/').filter(Boolean).pop() ?? data.photo.id;
</script>

<svelte:head>
	<title>{data.photo.alt || data.photo.id} · Photos · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 gap-4">
	<div class="flex min-w-0 grow flex-col gap-4 overflow-y-auto overscroll-contain pr-1">
		<!-- Page header (§14.4): the parent hop above the title, the page's own
		     verbs at the right, the details key beside the hop below lg. -->
		<PageHeader
			title={data.photo.alt || data.photo.id}
			subtitle={`${fileOf(data.photo.src)} · ${data.photo.width}×${data.photo.height} · created ${fmtDate(
				data.photo.createdAt
			)}`}
		>
			{#snippet crumb()}
				<div class="flex items-center justify-between gap-3">
					<Button href="/photos" variant="quiet" size="mobile-chip" class="gap-1.5">
						<ChevronLeft class="size-3.5" /> Photos
					</Button>
					<!-- Details key (below lg): the pane lives in a sheet there. -->
					<Button
						type="button"
						variant="quiet"
						size="mobile-chip"
						class="gap-1.5 lg:hidden"
						bind:ref={sheetTrigger}
						onclick={() => (detailsSheet = true)}
						aria-haspopup="dialog"
						aria-expanded={detailsSheet}
						aria-label="Open details"
						title="Details"
					>
						<Info class="size-4" /> Details
					</Button>
				</div>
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
				</div>
			{/snippet}
		</PageHeader>

		<!-- Preview canvas: permanently dark so a white photo still reads —
		     a lightbox backdrop, not a theme surface (layout.css). -->
		<div
			class="photo-canvas relative flex min-h-[45vh] flex-1 items-center justify-center overflow-hidden rounded-lg border border-border p-4"
		>
			<img
				src={data.photo.src}
				alt={draft.alt}
				width={data.photo.width}
				height={data.photo.height}
				class="max-h-[calc(100svh-11rem)] max-w-full object-contain"
			/>
			<span
				class="absolute top-3 left-3 max-w-[60%] truncate rounded-md border border-white/10 bg-white/10 px-2 py-1 font-mono text-[10px] text-white/70 backdrop-blur"
			>
				{fileOf(data.photo.src)}
			</span>
			<span
				class="absolute top-3 right-3 rounded-md border border-white/10 bg-white/10 px-2 py-1 font-mono text-[10px] text-white/70 tabular-nums backdrop-blur"
			>
				{data.photo.width} × {data.photo.height}
			</span>
		</div>

		{#if message}
			<p class="w-fit rounded-sm bg-brand/10 px-3 py-1 text-xs text-brand" role="status">
				{message}
			</p>
		{/if}
	</div>

	<!-- Metadata pane (lg+): the established curtain — w-80 ↔ w-9 strip,
	     200ms width, persisted via photoRail. Body is ONE snippet also riding
	     the mobile sheet. -->
	<div
		class="hidden shrink-0 self-start overflow-hidden transition-[width] duration-200 ease-out lg:block {photoRail.collapsed
			? 'w-9'
			: 'w-80'}"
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
				class="flex max-h-[calc(100svh-7rem)] w-80 flex-col rounded-lg border border-border bg-card"
				aria-label="Photo details"
			>
				<div class="flex items-center justify-between px-4 pt-4 pb-2">
					<p class="text-xs font-medium tracking-widest text-muted-foreground uppercase">
						Metadata
					</p>
					<Button
						type="button"
						variant="soft"
						class="rounded-full p-1"
						onclick={photoRail.toggle}
						aria-label="Collapse details"
					>
						<PanelRightClose class="size-4" />
					</Button>
				</div>
				<div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
					{@render paneBody(true)}
				</div>
			</aside>
		{/if}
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
	<div class="flex flex-col gap-5 pt-1">
		<label class="flex flex-col gap-1.5">
			<span
				class="flex items-center gap-1.5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
			>
				{#if dirtyAlt}
					<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
				{/if}
				Alt text
			</span>
			<span class="text-xs leading-relaxed text-muted-foreground/70">
				Reads aloud to screen readers and describes the image for search — say what's in the
				picture.
			</span>
			<Textarea
				rows={2}
				class="transition-colors"
				bind:value={draft.alt}
				placeholder="describe the image for readers and search…"
			/>
		</label>

		<div class="flex flex-col gap-1.5">
			<span
				class="flex items-center gap-1.5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
			>
				{#if dirtyCollection}
					<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
				{/if}
				Collection
			</span>
			<span class="text-xs leading-relaxed text-muted-foreground/70">
				Groups the image on the blog's Gallery page — one image, one collection.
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

		<div class="flex items-start justify-between gap-4">
			<span class="flex flex-col gap-1">
				<span
					class="flex items-center gap-1.5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
				>
					{#if dirtyGallery}
						<span class="size-1.5 rounded-full bg-brand" title="unsaved"></span>
					{/if}
					Public gallery
				</span>
				<span class="text-xs leading-relaxed text-muted-foreground/70">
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
				class="relative h-6 w-11 shrink-0 rounded-full border transition-colors {draft.gallery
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

		<div class="border-t border-border/70 pt-4">
			<p class="mb-2 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
				used in · {nRefs}
			</p>
			{#if nRefs}
				<ul class="flex flex-col gap-1.5">
					{#each data.references as ref (ref.slug)}
						<li>
							<a
								href="/posts/{ref.slug}"
								class="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
							>
								<ChevronRight class="size-3.5 shrink-0 text-brand" />
								<span class="min-w-0 truncate">{ref.title}</span>
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-xs leading-relaxed text-muted-foreground/70">no post embeds this image</p>
			{/if}
			<p class="text-xs leading-relaxed text-muted-foreground/70">
				the links update automatically when the image changes
			</p>
		</div>

		<!-- THE EXIF BLOCK (Round B, owner sketch): the capture's curated
		     subset + the resolution echoed; null = the honest empty state
		     (pre-capture uploads). lumen stored ONLY the allowlist — what
		     renders here is what survived it, GPS never existed. -->
		<div class="border-t border-border/70 pt-4">
			<p class="mb-2 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
				exif · {data.photo.width}×{data.photo.height}
			</p>
			{#if exifRows.length}
				<dl class="flex flex-col gap-1.5 font-mono text-[11px]">
					{#each exifRows as row (row.k)}
						<div class="flex items-baseline justify-between gap-3">
							<dt class="shrink-0 text-muted-foreground/70">{row.k}</dt>
							<dd class="min-w-0 truncate text-foreground/90">{row.v}</dd>
						</div>
					{/each}
				</dl>
			{:else}
				<p class="text-xs leading-relaxed text-muted-foreground/70">
					no EXIF — uploaded before capture
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-1 font-mono text-[10px] leading-relaxed text-muted-foreground">
			<p
				class="font-sans text-[10px] font-medium tracking-widest text-muted-foreground/90 uppercase"
			>
				file
			</p>
			<span class="font-sans text-xs text-muted-foreground/70">
				the image's public URL: paste it into any markdown
			</span>
			<span>{data.photo.width}×{data.photo.height} · created {fmtDate(data.photo.createdAt)}</span>
			<span class="flex items-center gap-1.5">
				<Button
					type="button"
					variant="soft"
					class="touch-target shrink-0 rounded border-border"
					onclick={() => void copyLink()}
					aria-label="Copy link"
					title="Copy link"
				>
					<Link class="size-3" />
				</Button>
				<span class="min-w-0 truncate select-all" title={data.photo.src}>{data.photo.src}</span>
			</span>
			{#if failed}
				<p class="text-danger" role="alert">{failed}</p>
			{/if}
		</div>
	</div>

	<!-- Action band: pinned at the bottom of whichever surface hosts the pane.
	     The gallery echo is quiet context ABOVE the verbs, never a third cell
	     in the button row (288px panes left "Save changes" 34px wide). -->
	<div
		class="mt-5 flex flex-col gap-2 border-t border-border/70 pt-4 {rail
			? 'sticky bottom-0 bg-card'
			: ''}"
	>
		{#if rail}
			<p class="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground/70">
				{#if draft.gallery}<Eye class="size-3" />{:else}<EyeOff class="size-3" />{/if}
				{draft.gallery ? 'in the public gallery' : 'not published to the gallery'}
			</p>
		{/if}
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
