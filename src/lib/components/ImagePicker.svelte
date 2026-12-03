<script lang="ts">
	import { Check, CircleAlert, Clock, ImagePlus, Link, Trash2, Upload, X } from 'lucide-svelte';
	import { focusOnMount } from '#lib/actions.ts';
	import { ApiError, client } from '#lib/api/client.ts';
	import type { AdminPhoto } from '#lib/api/types.ts';
	import { isImageFile, PhotoUploadError, uploadPhoto } from '#lib/photo-upload.ts';
	import { formatBytes, MAX_UPLOAD_BYTES } from '#lib/upload.ts';
	import Button from '#lib/components/ui/button/button.svelte';
	import { Spinner } from '#lib/components/ui/spinner/index.js';

	interface Props {
		/** thumbnail: single-pick for the post cover. insert: pick/upload into
		 *  the markdown body. upload: the photos page's upload-only mode —
		 *  ONE upload path in the portal (owner call). */
		mode: 'thumbnail' | 'insert' | 'upload' | 'upload-cover';
		photos: AdminPhoto[];
		onClose: () => void;
		/** thumbnail/insert: choose a photo (uploads auto-route through it). */
		onPick?: (photo: AdminPhoto) => void;
		/** upload mode: each finished upload, newest last. */
		onUploaded?: (photo: AdminPhoto) => void;
		/** The queue row's trash (deleting needs no pick target, so it only
		 *  exists where the fresh upload has no references yet — the /photos
		 *  dialog; in the editor the photo is already applied to the doc). */
		onDeleted?: (photo: AdminPhoto) => void;
	}

	let { mode, photos, onClose, onPick, onUploaded, onDeleted }: Props = $props();

	// The upload queue: File → the shared pipeline (#lib/photo-upload.ts:
	// size check → EXIF capture → multipart addPhoto). NO FileReader, NO
	// dataUrl, NO dimension probe — lumen decodes the bytes and its response
	// carries truth; the browser ships the Blob untouched. Per-file state is
	// visible; a failed file never sinks the batch.
	type QueueItem = {
		id: number;
		name: string;
		size: number;
		status: 'queued' | 'preparing' | 'uploading' | 'done' | 'deleting' | 'error';
		detail?: string;
		/** Set once lumen accepted the upload — the trash's delete target. */
		photo?: AdminPhoto;
	};
	let queue = $state<QueueItem[]>([]);
	// seed: the dialog remounts per open, so a snapshot of the library is the
	// honest initial grid (fresh uploads prepend from there).
	// svelte-ignore state_referenced_locally
	let grid = $state<AdminPhoto[]>(photos);
	let err = $state('');
	let note = $state('');
	let fileInput = $state<HTMLInputElement | undefined>();
	let qid = 0;

	/** QueueItem status → the row's status circle tone (the frame's 24px
	 *  rounded icon: green check, brand spinner, muted clock, danger alert). */
	const toneOf = (q: QueueItem) =>
		q.status === 'done'
			? 'bg-diff-add/15 text-diff-add'
			: q.status === 'error'
				? 'bg-danger/10 text-danger'
				: q.status === 'preparing' || q.status === 'uploading'
					? 'bg-brand/10 text-brand'
					: 'bg-muted text-muted-foreground';

	const labelOf = (q: QueueItem) =>
		(
			({
				queued: 'queued',
				preparing: 'preparing',
				uploading: 'uploading',
				done: 'uploaded',
				deleting: 'deleting',
				error: 'failed'
			}) as const
		)[q.status];

	/** ONE settle for every mutation site (the upload loop, the trash). */
	const settle = (id: number, patch: Partial<QueueItem>) =>
		(queue = queue.map((x) => (x.id === id ? { ...x, ...patch } : x)));
	const dismiss = (id: number) => (queue = queue.filter((x) => x.id !== id));

	/** The trash on a done row: lumen's delete (row + eager object GC).
	 *  Failure renders lumen's copy verbatim — the row flips to error and
	 *  the photo's fate stays visible. */
	async function removeUploaded(q: QueueItem) {
		if (!q.photo) return;
		const { photo } = q;
		settle(q.id, { status: 'deleting' });
		try {
			await client.deletePhoto(photo.id);
			queue = queue.filter((x) => x.id !== q.id);
			grid = grid.filter((p) => p.id !== photo.id);
			onDeleted?.(photo);
		} catch (e) {
			settle(q.id, {
				status: 'error',
				detail: e instanceof ApiError ? e.message : 'could not delete'
			});
		}
	}

	async function handleFiles(fileList: FileList | File[]) {
		err = '';
		const files = Array.from(fileList).filter((f) => isImageFile(f));
		if (!files.length) {
			err = 'no JPEG or PNG files there';
			return;
		}
		// enqueue ALL first (the queue is the evidence), then upload sequentially
		const items = files.map((f) => ({ id: ++qid, name: f.name, size: f.size }) as QueueItem);
		queue = [...queue, ...items];
		for (let i = 0; i < files.length; i++) {
			const [file, q] = [files[i], items[i]];
			try {
				// the shared pipeline owns the size pre-check, the EXIF capture
				// and the multipart relay call — one code path for every door;
				// the phase callback keeps this queue's visible states
				const created = await uploadPhoto(file, {
					onPhase: (phase) => settle(q.id, { status: phase })
				});
				grid = [created, ...grid];
				settle(q.id, { status: 'done', photo: created });
				if (mode === 'upload' || mode === 'upload-cover') onUploaded?.(created);
				// A single upload answers the dialog's question directly: the
				// thumbnail picks itself; the insert embeds itself. Batches of
				// inserts land in the grid, chosen row-by-row (deterministic
				// cursor order beats a firehose at the cursor).
				else if (mode === 'insert' || (mode === 'thumbnail' && files.length === 1))
					onPick?.(created);
			} catch (e) {
				settle(q.id, {
					status: 'error',
					detail: e instanceof PhotoUploadError ? e.message : 'failed'
				});
			}
		}
	}

	function copyLink(photo: AdminPhoto) {
		const abs = new URL(photo.src, location.origin).href;
		void navigator.clipboard
			.writeText(abs)
			.then(() => (note = 'link copied'))
			.catch(() => (err = 'clipboard blocked by the browser'));
	}

	const busy = $derived(
		queue.some(
			(q) =>
				q.status === 'queued' ||
				q.status === 'preparing' ||
				q.status === 'uploading' ||
				q.status === 'deleting'
		)
	);
	const title = $derived(
		mode === 'thumbnail'
			? 'Cover image'
			: mode === 'insert'
				? 'Insert image'
				: mode === 'upload-cover'
					? 'Upload cover'
					: 'Upload images'
	);

	// Esc close (never during an upload batch — mid-flight abandonment).
	$effect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && !busy) onClose();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});
</script>

<div
	class="fixed inset-0 z-50 flex animate-in items-center justify-center bg-background/70 p-4 backdrop-blur-sm duration-150 fade-in-0"
	role="presentation"
	onclick={(e) => {
		if (e.target === e.currentTarget && !busy) onClose();
	}}
>
	<div
		class="flex max-h-[85svh] w-full max-w-[640px] animate-in flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl duration-150 fade-in-0 zoom-in-95"
		role="dialog"
		aria-modal="true"
		aria-label={title}
	>
		<div class="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
			<div class="flex min-w-0 flex-col gap-0.5">
				<h2 class="text-lg leading-6 font-semibold tracking-tight">{title}</h2>
				<p class="text-[11px] leading-[15px] text-muted-foreground">
					{mode === 'upload' || mode === 'upload-cover'
						? `JPEG or PNG · up to ${formatBytes(MAX_UPLOAD_BYTES)} each`
						: 'Choose from the library, or upload a new image.'}
				</p>
			</div>
			<button
				type="button"
				onclick={onClose}
				disabled={busy}
				aria-label="Close"
				class="touch-target grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
				use:focusOnMount
			>
				<X class="size-3.5" />
			</button>
		</div>

		<div class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5">
			<!-- Upload zone: drop is a bonus; the labeled file input is the
			     keyboard door (photo-page pattern, same doctrine) — every mode.
			     The frame's lavender tray: dashed edge, centered affordances. -->
			<div
				ondragover={(e) => {
					e.preventDefault();
					e.currentTarget.classList.add('border-brand');
				}}
				ondragleave={(e) => e.currentTarget.classList.remove('border-brand')}
				role="group"
				aria-label="Drop images to upload"
				ondrop={(e) => {
					e.preventDefault();
					e.currentTarget.classList.remove('border-brand');
					if (e.dataTransfer?.files.length) void handleFiles(e.dataTransfer.files);
				}}
				class="flex min-h-[92px] items-center justify-center gap-2.5 rounded-lg border border-dashed border-border bg-muted/60 px-4 py-5 transition-colors"
			>
				<span class="grid size-[30px] place-items-center rounded-lg border border-border bg-card">
					<Upload class="size-[15px] text-muted-foreground" />
				</span>
				<span class="text-xs text-muted-foreground">Drop images, or</span>
				<label
					class="touch-target flex h-7 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-brand has-[input:focus-visible]:border-brand has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-brand/40"
				>
					browse…
					<input
						type="file"
						accept="image/jpeg,image/png,.jpg,.jpeg,.png"
						multiple
						class="sr-only"
						bind:this={fileInput}
						onchange={(e) => {
							const t = e.currentTarget;
							if (t.files?.length) void handleFiles(t.files);
							t.value = '';
						}}
					/>
				</label>
			</div>
			{#if err}
				<p class="text-xs leading-relaxed text-danger" role="alert">{err}</p>
			{/if}
			{#if note}
				<p
					class="animate-in text-xs leading-relaxed text-brand duration-150 fade-in-0"
					role="status"
				>
					{note}
				</p>
			{/if}

			{#if queue.length}
				<ul class="overflow-hidden rounded-lg border border-border" aria-label="Upload queue">
					{#each queue as q (q.id)}
						<li
							class="relative flex min-h-[52px] items-center gap-2.5 border-b border-border px-3 py-2 last:border-b-0"
						>
							<span
								class="grid size-6 shrink-0 place-items-center rounded-full {toneOf(q)}"
								aria-hidden="true"
							>
								{#if q.status === 'preparing' || q.status === 'uploading' || q.status === 'deleting'}
									<Spinner class="size-3" />
								{:else if q.status === 'done'}
									<Check class="size-3" />
								{:else if q.status === 'error'}
									<CircleAlert class="size-3" />
								{:else}
									<Clock class="size-3" />
								{/if}
							</span>
							<div class="min-w-0 flex-1">
								<p class="truncate text-[11px] leading-4 font-medium text-foreground">{q.name}</p>
								<p
									class="truncate font-mono text-[9px] leading-3 text-muted-foreground"
									title={q.detail}
								>
									{formatBytes(q.size)} ·
									{q.status === 'error' ? q.detail : labelOf(q)}
								</p>
							</div>
							<!-- The trash lives where deleting is safe (no onPick = the
							     /photos dialog: a fresh upload has no references yet;
							     in the editor the photo is already in the doc). The X
							     is a DISMISSAL (queued/errored rows — nothing to delete
							     server-side), never a delete. -->
							{#if q.status === 'done' && q.photo && !onPick}
								<button
									type="button"
									aria-label="Delete {q.name}"
									title="Delete"
									class="touch-target grid size-7 shrink-0 place-items-center rounded-full text-danger transition-colors hover:bg-danger/10"
									onclick={() => void removeUploaded(q)}
								>
									<Trash2 class="size-3.5" />
								</button>
							{:else if q.status === 'queued' || q.status === 'error'}
								<button
									type="button"
									aria-label="Remove {q.name} from the queue"
									title="Remove from queue"
									class="touch-target grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
									onclick={() => dismiss(q.id)}
								>
									<X class="size-3.5" />
								</button>
							{/if}
							{#if q.status === 'uploading'}
								<!-- Honest in-flight track: uploadPhoto reports phases, not
								     byte fractions, so this stays INDETERMINATE (no invented
								     percentage riding next to real files). -->
								<div
									class="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-muted"
									role="progressbar"
									aria-label="Uploading {q.name}"
								>
									<div class="h-full w-1/3 animate-pulse bg-brand"></div>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
				<!-- ONE live region for the whole queue: announces the active row
				     without a polyphonic announcer. -->
				<span class="sr-only" role="status">
					{#each queue.filter((q) => q.status === 'preparing' || q.status === 'uploading' || q.status === 'deleting') as q (q.id)}
						{q.name} — {labelOf(q)}
					{/each}
				</span>
			{/if}

			{#if mode === 'upload' || mode === 'upload-cover'}
				<p class="text-[11px] leading-[15px] text-muted-foreground">
					Alt text and collection are set on the photo page after upload. The library is the source
					of truth.
				</p>
			{/if}

			<!-- The library exists to PICK (onPick = the reason it renders): the
			     photos page's dialog has no pick target, so its grid would be
			     inert buttons — it renders nothing there (owner call 2026-11-23).
			     The editor's modes all pass onPick and keep "library (now)". -->
			{#if onPick && (mode !== 'upload' || grid.length)}
				<div class="flex flex-col gap-2">
					<p class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
						{mode === 'upload' || mode === 'upload-cover' ? 'library (now)' : 'choose one'}
					</p>
					<div class="grid grid-cols-3 gap-3 sm:grid-cols-4">
						{#each grid as p (p.id)}
							<div class="group flex flex-col gap-1.5">
								<button
									type="button"
									onclick={() => onPick?.(p)}
									disabled={busy && mode === 'thumbnail'}
									aria-label="{mode === 'insert' ? 'Insert' : 'Use'} {p.alt}"
									class="overflow-hidden rounded-lg border border-border transition-colors hover:border-brand focus-visible:border-brand"
								>
									<img
										src={p.src}
										alt={p.alt}
										width={p.width}
										height={p.height}
										loading="lazy"
										class="aspect-[4/3] w-full object-cover"
									/>
								</button>
								{#if mode === 'insert'}
									<div class="flex items-center justify-between gap-1">
										<span class="min-w-0 truncate font-mono text-[10px] text-muted-foreground"
											>{p.alt}</span
										>
										<button
											type="button"
											onclick={() => copyLink(p)}
											aria-label="Copy link for {p.alt}"
											class="rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
										>
											<Link class="size-3" />
										</button>
										<button
											type="button"
											onclick={() => onPick?.(p)}
											aria-label="Insert {p.alt}"
											class="rounded-full p-1 text-muted-foreground transition-colors hover:text-brand"
										>
											<ImagePlus class="size-3.5" />
										</button>
									</div>
								{/if}
							</div>
						{:else}
							<p class="col-span-full py-6 text-center text-xs text-muted-foreground">
								no images yet — drop or browse above
							</p>
						{/each}
					</div>
				</div>
			{/if}
		</div>

		{#if mode === 'upload' || mode === 'upload-cover'}
			<div class="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
				<p class="text-[10px] leading-[15px] text-muted-foreground">uploads land in the library</p>
				<Button
					type="button"
					variant="primary"
					class="h-8 rounded-md bg-foreground px-3.5 text-xs text-background hover:bg-foreground/90"
					onclick={onClose}
				>
					Done
				</Button>
			</div>
		{/if}
	</div>
</div>
