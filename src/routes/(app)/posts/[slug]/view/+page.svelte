<script lang="ts">
	import { ArrowLeft, Image as ImageIcon, Share2, X } from 'lucide-svelte';
	import { tick } from 'svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import StatusBadge from '#lib/components/content/status-badge.svelte';
	import SharePostCard from '#lib/components/SharePostCard.svelte';
	import Skeleton from '#lib/components/ui/skeleton/skeleton.svelte';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { client, errorText, preview } from '#lib/api/client.ts';
	import { flash } from '#lib/flash.svelte.ts';
	import { renderMermaid } from '#lib/mermaid-preview.ts';
	import { patchPreview } from '#lib/preview/preview-diff.ts';
	import { themeState } from '#lib/theme-state.svelte.ts';
	import type { PostDetailAdmin, PostStatus } from '#lib/api/types.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	const STATUS_LABEL: Record<PostStatus, string> = {
		published: 'Published',
		draft: 'Draft',
		unpublished: 'Unpublished'
	};

	// The read-only copy (the public article's view). Unpublish is the one
	// verb here that mutates: it lands on this local copy — never on the
	// editor's draft store — and the page renders the wire's answer.
	// svelte-ignore state_referenced_locally
	let post = $state<PostDetailAdmin>(data.post);
	const statusLabel = $derived(STATUS_LABEL[post.status]);
	const isPublished = $derived(post.status === 'published');
	const shareUrl = $derived(
		data.publicSiteUrl && isPublished ? `${data.publicSiteUrl}/posts/${post.slug}` : null
	);
	const siteName = $derived(data.publicSiteUrl?.replace(/^https?:\/\//, '') ?? '');

	const fmtDate = new Intl.DateTimeFormat('en-GB', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
	// The editorial date is a CALENDAR date (`yyyy-mm-dd`), not an instant:
	// build the local date explicitly so SSR and the hydrated client agree at
	// every offset (same reading as the editor's preview).
	const fmtCalendarDate = (iso: string) => {
		const [y, m, d] = iso.split('-').map(Number);
		return y && m && d ? fmtDate.format(new Date(y, m - 1, d, 12)) : 'No date';
	};
	const fmtDay = (iso: string | null) => (iso ? fmtDate.format(new Date(iso)) : 'Not published');
	const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

	let html = $state('');
	let proseEl = $state<HTMLDivElement>();
	let bodyPending = $state(true);
	let bodyError = $state('');
	let renderedContent: string | null = null;
	let unpublishing = $state(false);
	let actionError = $state('');
	let shareRailOpen = $state(false);
	let sharePhoneOpen = $state(false);
	let mermaidTimer: ReturnType<typeof setTimeout>;

	// One render per document: the client preview endpoint owns the markdown
	// stack (the lazy chunk boundary), exactly as the editor's preview does.
	// The server-loaded body is the canonical source; a local status change
	// (unpublish) re-seeds `post` but never the body, so the content key keeps
	// the rendered article in place.
	$effect(() => {
		const md = data.post.content;
		if (md === renderedContent) return;
		renderedContent = md;
		let cancelled = false;
		bodyPending = true;
		bodyError = '';
		void preview(md)
			.then((res) => {
				if (!cancelled) html = res.html;
			})
			.catch(() => {
				if (cancelled) return;
				html = '';
				bodyError = 'the preview could not render this post';
			})
			.finally(() => {
				if (!cancelled) bodyPending = false;
			});
		return () => {
			cancelled = true;
		};
	});

	// The paint uses the editor's own block patcher: the rendered HTML is
	// already DOMPurify-sanitized by the pipeline, and the same DOM walk keeps
	// this surface honest without an {@html} sink.
	$effect(() => {
		if (proseEl) patchPreview(proseEl, html);
	});

	// Mermaid lifecycle, lifted from the editor: the fence source is the
	// honest waiting state, and a successful render replaces it. The settle
	// delay matches the editor's cadence; the read view has no typing burst,
	// but the patcher and the theme effect can land in either order.
	$effect(() => {
		if (!proseEl || !html) return;
		const el = proseEl;
		clearTimeout(mermaidTimer);
		mermaidTimer = setTimeout(() => void renderMermaid(el), 450);
		return () => clearTimeout(mermaidTimer);
	});
	$effect(() => {
		// the palette flip (mode, and the theme id once themes multiply) is
		// what re-colors mermaid's output — re-diagram from the surviving sources
		void themeState.mode;
		void themeState.resolvedMode;
		void themeState.theme;
		if (!proseEl || !html) return;
		const el = proseEl;
		void tick().then(() => renderMermaid(el, true));
	});

	async function unpublish() {
		if (!isPublished || unpublishing) return;
		unpublishing = true;
		actionError = '';
		try {
			post = await client.unpublishPost(post.slug);
			flash({ kind: 'ok', title: 'Unpublished', description: 'off the shelf, back to draft' });
		} catch (e) {
			// relay honesty: lumen's copy renders verbatim
			actionError = errorText(e);
			flash({ kind: 'danger', title: 'Unpublish failed', description: actionError, sticky: true });
		} finally {
			unpublishing = false;
		}
	}
</script>

<svelte:head>
	<title>{post.title} · Posts · mellon</title>
</svelte:head>

<section class="flex h-full min-h-0 flex-col gap-4 lg:flex-row lg:gap-6">
	<!-- The reading column: the phone frame's whole surface, and the desktop's
	     article half. The shell owns the viewport scroll below lg; the pane
	     scrolls itself at lg so the metadata rail stays put. -->
	<div
		class="flex min-w-0 flex-1 flex-col gap-4 pb-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-6"
	>
		<!-- The topbar context: the parent hop + the post, repeated above the
		     article exactly as the phone frame stacks it. -->
		<div class="flex items-center gap-2">
			<a
				href="/posts"
				aria-label="Back to posts"
				title="Back to posts"
				class="touch-target -ml-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:size-8"
			>
				<ArrowLeft class="size-[19px] lg:size-4" aria-hidden="true" />
			</a>
			<div class="flex min-w-0 flex-1 flex-col">
				<span class="truncate text-[15px] leading-5 font-semibold tracking-tight lg:text-sm">
					{post.title}
				</span>
				<span
					class="font-mono text-[9px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
				>
					post
				</span>
			</div>
		</div>

		<article class="mx-auto flex w-full max-w-[46rem] flex-col gap-5 lg:px-1">
			<!-- The cover (phone/tablet). Desktop carries it in the rail. -->
			{#if post.thumbnail}
				<img
					src={post.thumbnail}
					alt=""
					class="aspect-[2/1] w-full rounded-lg border border-border object-cover lg:hidden"
				/>
			{:else}
				<div
					class="flex aspect-[2/1] w-full items-center justify-center rounded-lg border border-border bg-muted lg:hidden"
					aria-hidden="true"
				>
					<ImageIcon class="size-6 text-muted-foreground/50" />
				</div>
			{/if}

			<div class="flex flex-col gap-3">
				<h1 class="font-brand text-[32px] leading-10 font-semibold tracking-tight lg:text-4xl">
					{post.title}
				</h1>
				<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
					<StatusBadge label={statusLabel} tone={post.status} variant="plain" />
					<span class="font-mono text-[10px] text-muted-foreground lg:text-[11px]">
						{fmtCalendarDate(post.date)} · {post.readTime} min read
					</span>
				</div>
				{#if post.tags.length}
					<div class="flex flex-wrap gap-1.5">
						{#each post.tags as tag (tag)}
							<span
								class="rounded-sm border border-border bg-accent-subtle px-2 py-0.5 font-mono text-[10px] text-foreground"
							>
								{tag}
							</span>
						{/each}
					</div>
				{/if}
				{#if post.subtitle}
					<p class="text-sm leading-6 text-muted-foreground">{post.subtitle}</p>
				{/if}
			</div>

			<!-- The body: the SAME vendored markdown pipeline the editor's
			     preview uses, through the same lazy /api/preview door. -->
			<div class="preview">
				{#if bodyPending && !html}
					<div class="prose max-w-none" aria-hidden="true">
						<Skeleton class="mb-6 h-8 w-1/3" />
						<Skeleton class="mb-3 h-3.5 w-full" />
						<Skeleton class="mb-3 h-3.5 w-11/12" />
						<Skeleton class="mb-3 h-3.5 w-4/5" />
						<Skeleton class="mb-6 h-16 w-full rounded-md" />
						<Skeleton class="mb-3 h-3.5 w-full" />
						<Skeleton class="h-3.5 w-2/3" />
					</div>
				{:else if bodyError}
					<p class="rounded-sm bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
						{bodyError}
					</p>
				{:else}
					<div class="prose max-w-none" data-region="post-body" bind:this={proseEl}></div>
				{/if}
			</div>

			{#if actionError}
				<p class="rounded-sm bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
					{actionError}
				</p>
			{/if}

			<!-- The phone action band (the frame: Edit · Share · Unpublish). -->
			<div class="flex gap-2 pt-1 lg:hidden">
				<Button
					href={`/posts/${post.slug}`}
					variant="primary"
					size="mobile"
					class="h-11 flex-1 justify-center bg-foreground text-background hover:bg-foreground/90"
				>
					Edit
				</Button>
				{#if shareUrl}
					<Popover.Root bind:open={sharePhoneOpen}>
						<Popover.Trigger
							class="touch-target flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
						>
							Share
						</Popover.Trigger>
						<Popover.Content
							align="center"
							side="top"
							class="w-auto border-0 bg-transparent p-0 shadow-none ring-0"
						>
							<SharePostCard
								title={post.title}
								url={shareUrl}
								onclose={() => (sharePhoneOpen = false)}
							/>
						</Popover.Content>
					</Popover.Root>
				{/if}
				{#if isPublished}
					<Button
						type="button"
						variant="danger"
						size="mobile"
						class="h-11 flex-1 justify-center border-danger/50 text-danger"
						disabled={unpublishing}
						onclick={() => void unpublish()}
					>
						{unpublishing ? 'Unpublishing…' : 'Unpublish'}
					</Button>
				{/if}
			</div>
		</article>
	</div>

	<!-- The desktop metadata rail (the post-detail frame): post identity,
	     published/slug/read/rev, the dek, the cover, the timeline, then the
	     real verbs. -->
	<aside
		class="hidden w-80 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card lg:flex lg:min-h-0"
		aria-label="Post details"
	>
		<header class="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
			<span
				class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
			>
				post
			</span>
			<div class="flex items-center gap-1.5">
				{#if shareUrl}
					<Popover.Root bind:open={shareRailOpen}>
						<Popover.Trigger
							aria-label="Share post"
							title="Share post"
							class="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
						>
							<Share2 class="size-4" aria-hidden="true" />
						</Popover.Trigger>
						<Popover.Content
							align="end"
							side="bottom"
							class="w-auto border-0 bg-transparent p-0 shadow-none ring-0"
						>
							<SharePostCard
								title={post.title}
								url={shareUrl}
								onclose={() => (shareRailOpen = false)}
							/>
						</Popover.Content>
					</Popover.Root>
				{/if}
				<a
					href="/posts"
					aria-label="Back to posts"
					title="Back to posts"
					class="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
				>
					<X class="size-4" aria-hidden="true" />
				</a>
			</div>
		</header>

		<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
			<div class="flex flex-col gap-2">
				<h2 class="text-lg leading-6 font-semibold tracking-tight">{post.title}</h2>
				<div class="flex flex-wrap items-center gap-1.5">
					<StatusBadge label={statusLabel} tone={post.status} />
					{#each post.tags as tag (tag)}
						<span
							class="rounded-sm border border-border bg-accent-subtle px-2 py-0.5 font-mono text-[10px] text-foreground"
						>
							{tag}
						</span>
					{/each}
				</div>
			</div>

			<dl class="flex flex-col gap-2 text-[11px] leading-4">
				{@render metaRow('Published', fmtDay(post.publishedAt))}
				{@render metaRow('Slug', post.slug)}
				{@render metaRow('Reading time', `${post.readTime} min`)}
				{@render metaRow('Revision', `rev ${post.rev}`)}
			</dl>

			{#if post.subtitle}
				<p class="text-xs leading-5 text-muted-foreground">{post.subtitle}</p>
			{/if}

			<div class="flex flex-col gap-2 border-t border-border/70 pt-4">
				<p
					class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
				>
					thumbnail
				</p>
				{#if post.thumbnail}
					<img
						src={post.thumbnail}
						alt="Cover for {post.title}"
						class="h-24 w-full rounded-md border border-border object-cover"
					/>
				{:else}
					<div
						class="flex h-24 w-full items-center justify-center rounded-md border border-border bg-muted"
						aria-label="No cover image"
						role="img"
					>
						<ImageIcon class="size-5 text-muted-foreground/50" aria-hidden="true" />
					</div>
				{/if}
			</div>

			<div class="flex flex-col gap-2 border-t border-border/70 pt-4">
				<p
					class="font-mono text-[10px] font-medium tracking-[0.12em] text-muted-foreground uppercase"
				>
					timeline
				</p>
				<dl class="flex flex-col gap-2 text-[11px] leading-4">
					{@render metaRow('Created', fmtDay(post.createdAt))}
					{@render metaRow('Published', fmtDay(post.publishedAt))}
					{@render metaRow('Updated', fmtDay(post.updatedAt))}
					{@render metaRow('Revision', `rev ${post.rev}`)}
				</dl>
			</div>
		</div>

		<div class="flex flex-col gap-2 border-t border-border p-4">
			{#if actionError}
				<p class="rounded-sm bg-danger/10 px-2 py-1 text-[11px] text-danger" role="alert">
					{actionError}
				</p>
			{/if}
			<Button
				href={`/posts/${post.slug}`}
				variant="primary"
				class="w-full justify-center bg-foreground text-background hover:bg-foreground/90"
			>
				Edit post
			</Button>
			{#if isPublished}
				<Button
					type="button"
					variant="danger"
					class="w-full justify-center border-danger/40 text-danger"
					disabled={unpublishing}
					onclick={() => void unpublish()}
				>
					{unpublishing ? 'Unpublishing…' : 'Unpublish'}
				</Button>
			{/if}
			<p class="font-mono text-[9px] leading-4 text-muted-foreground">
				edited {fmtDay(post.updatedAt)}
				{fmtTime.format(new Date(post.updatedAt))}
				{#if isPublished}
					{#if siteName}
						· live on {siteName}
					{:else}
						· public URL not configured
					{/if}
				{:else}
					· not on the public site
				{/if}
			</p>
		</div>
	</aside>
</section>

{#snippet metaRow(label: string, value: string)}
	<div class="flex items-baseline justify-between gap-3">
		<dt class="shrink-0 text-muted-foreground">{label}</dt>
		<dd class="min-w-0 truncate text-right font-mono text-foreground/90" title={value}>{value}</dd>
	</div>
{/snippet}
