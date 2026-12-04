// The read-only post view, mounted: the article (title, status, date/read
// time, tags, dek, rendered body), the real verbs (Edit, Share, Unpublish),
// and the unpublish write through the SAME client the editor uses. The
// markdown client is mocked at the module seam — the render pipeline itself
// is covered by preview/render.test.ts.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fixture from './view-page-fixture.svelte';
import { themeState } from '#lib/theme-state.svelte.ts';

const api = vi.hoisted(() => ({ unpublishPost: vi.fn() }));
const mermaid = vi.hoisted(() => ({ renderMermaid: vi.fn(async () => {}) }));

vi.mock('#lib/api/client.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/api/client.ts')>();
	return {
		...original,
		client: api,
		preview: vi.fn(async (md: string) => ({
			html: !md
				? ''
				: md.includes('```mermaid')
					? '<pre class="mermaid-src"><code>flowchart LR\n  a --&gt; b</code></pre>'
					: '<h2>What the ledger holds</h2><p>Every purchase gets a line the same evening.</p>',
			toc: []
		}))
	};
});

vi.mock('#lib/mermaid-preview.ts', () => ({ renderMermaid: mermaid.renderMermaid }));

const seed = {
	slug: 'on-keeping-a-private-ledger',
	title: 'On keeping a private ledger',
	subtitle: 'A note on running the estate from one console, and why the ledger stays private.',
	preview: '',
	date: '2026-11-29',
	tags: ['estate', 'infra'],
	content:
		'# On keeping a private ledger\n\nThe ledger lives outside the blog. It has one reader, and that reader is me.',
	thumbnail: null,
	status: 'published',
	readTime: 4,
	rev: 7,
	createdAt: '2026-11-22T09:00:00Z',
	publishedAt: '2026-11-29T14:02:00Z',
	updatedAt: '2026-11-29T14:02:00Z'
} as const;

beforeEach(() => {
	api.unpublishPost.mockReset();
	mermaid.renderMermaid.mockClear();
	themeState.theme = 'portal';
	themeState.mode = 'light';
	themeState.resolvedMode = 'light';
	api.unpublishPost.mockImplementation(async () => ({
		...seed,
		status: 'unpublished',
		rev: 8,
		updatedAt: '2026-12-03T10:00:00Z'
	}));
});

describe('the post view — the article', () => {
	it('renders the title, status, date/read time, tags and dek', async () => {
		render(Fixture);
		expect(screen.getByRole('heading', { level: 1, name: seed.title })).toBeTruthy();
		expect(screen.getAllByText('Published').length).toBeGreaterThan(0);
		expect(screen.getAllByText('29 Nov 2026 · 4 min read').length).toBeGreaterThan(0);
		for (const tag of seed.tags) {
			expect(screen.getAllByText(tag).length).toBeGreaterThan(0);
		}
		expect(screen.getAllByText(seed.subtitle).length).toBeGreaterThan(0);
	});

	it('renders the sanitized markdown body from the preview endpoint', async () => {
		render(Fixture);
		expect(
			await screen.findByRole('heading', { level: 2, name: 'What the ledger holds' })
		).toBeTruthy();
		expect(screen.getByText('Every purchase gets a line the same evening.')).toBeTruthy();
	});

	it('settles an empty-bodied post in the ready state, not the skeleton', async () => {
		const { container } = render(Fixture, { props: { post: { content: '' } } });
		await waitFor(() => expect(container.querySelector('[data-region="post-body"]')).toBeTruthy());
		expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('hydrates mermaid fences once the body lands', async () => {
		const { container } = render(Fixture, {
			props: { post: { content: '```mermaid\nflowchart LR\n  a --> b\n```' } }
		});
		await waitFor(() => expect(mermaid.renderMermaid).toHaveBeenCalled());
		const [el] = mermaid.renderMermaid.mock.calls.at(-1)! as unknown as [HTMLElement];
		expect(el).toBeInstanceOf(HTMLElement);
		expect((el as HTMLElement).querySelector('pre.mermaid-src')).toBeTruthy();
		expect(container.querySelector('pre.mermaid-src')).toBeTruthy();
	});

	it('re-renders mermaid with force when the palette flips', async () => {
		render(Fixture, {
			props: { post: { content: '```mermaid\nflowchart LR\n  a --> b\n```' } }
		});
		await waitFor(() => expect(mermaid.renderMermaid).toHaveBeenCalled());
		mermaid.renderMermaid.mockClear();

		themeState.mode = 'dark';
		themeState.resolvedMode = 'dark';

		await waitFor(() =>
			expect(mermaid.renderMermaid).toHaveBeenCalledWith(expect.any(HTMLElement), true)
		);
	});

	it('keeps the back door and the editor door real', () => {
		render(Fixture);
		expect(screen.getAllByRole('link', { name: 'Back to posts' })[0]!.getAttribute('href')).toBe(
			'/posts'
		);
		const edit = screen.getAllByRole('link', { name: 'Edit post' })[0]!;
		expect(edit.getAttribute('href')).toBe(`/posts/${seed.slug}`);
	});
});

describe('the post view — the verbs', () => {
	it('carries Share and Unpublish for a published post', () => {
		render(Fixture);
		expect(screen.getByRole('button', { name: 'Share post' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
		expect(screen.getAllByRole('button', { name: 'Unpublish' }).length).toBeGreaterThan(0);
	});

	it('unpublishes through the real client and reflects the wire answer', async () => {
		render(Fixture);
		await fireEvent.click(screen.getAllByRole('button', { name: 'Unpublish' })[0]!);
		await waitFor(() => expect(api.unpublishPost).toHaveBeenCalledWith(seed.slug));
		expect(await screen.findAllByText('Unpublished')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
		// unpublished is off the public site: the share doors retire with it
		expect(screen.queryByRole('button', { name: 'Share post' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
	});

	it('shows no share or unpublish door on a draft', () => {
		render(Fixture, { props: { post: { status: 'draft', publishedAt: null } } });
		expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
		expect(screen.queryByRole('button', { name: 'Share post' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
	});
});

describe('the post view — the rail footer', () => {
	it('names the configured public origin for a published post', () => {
		render(Fixture);
		expect(screen.getByText(/live on gofar\.id/)).toBeTruthy();
		expect(screen.queryByText(/public URL not configured/)).toBeNull();
	});

	it('does not claim a published post is off-site when the origin is unset', () => {
		render(Fixture, { props: { publicSiteUrl: null } });
		expect(screen.getByText(/public URL not configured/)).toBeTruthy();
		expect(screen.queryByText(/not on the public site/)).toBeNull();
	});

	it('keeps drafts honestly off the public site', () => {
		render(Fixture, { props: { post: { status: 'draft', publishedAt: null } } });
		expect(screen.getByText(/not on the public site/)).toBeTruthy();
		expect(screen.queryByText(/public URL not configured/)).toBeNull();
	});
});

describe('the post view — the share card', () => {
	it('mounts the public URL from PUBLIC_SITE_URL', async () => {
		render(Fixture);
		await fireEvent.click(screen.getByRole('button', { name: 'Share post' }));
		expect(await screen.findByText('Share post')).toBeTruthy();
		expect(screen.getByText(`gofar.id/posts/${seed.slug}`)).toBeTruthy();
		const whatsapp = screen.getByRole('link', { name: 'Share on WhatsApp' });
		expect(whatsapp.getAttribute('href')).toBe(
			`https://wa.me/?text=${encodeURIComponent(`https://gofar.id/posts/${seed.slug}`)}`
		);
	});

	it('stays hidden when the console has no public site origin', () => {
		render(Fixture, { props: { publicSiteUrl: null } });
		expect(screen.queryByRole('button', { name: 'Share post' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
	});
});
