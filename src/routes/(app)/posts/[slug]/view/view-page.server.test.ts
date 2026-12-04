// The view route's server half: the same auth gate as the editor (the local
// cookie check, no lumen dial for a dead session), one getPost read, and the
// PUBLIC_SITE_URL relay for the share door. The second describe pins the
// EDITOR route's load shape too — it stays the streamed three-read load this
// round deliberately did not touch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminApi } from '#lib/api/types.ts';

vi.mock('#lib/api/index.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api/index.ts')>();
	return { ...actual, createApi: vi.fn() };
});

import { createApi } from '#lib/api/index.ts';
import { load as viewLoad } from './+page.server';
import { load as editorLoad } from '../+page.server';

const post = {
	slug: 'a-post',
	title: 'A post',
	subtitle: 'sub',
	preview: '',
	date: '2026-11-29',
	tags: ['estate'],
	content: '# A post\n\nbody',
	thumbnail: null,
	status: 'published',
	readTime: 4,
	rev: 7,
	createdAt: '2026-11-22T09:00:00Z',
	publishedAt: '2026-11-29T14:02:00Z',
	updatedAt: '2026-11-29T14:02:00Z'
} as const;

function event(cookie: string | undefined = 'session-token') {
	return {
		params: { slug: 'a-post' },
		cookies: { get: () => cookie },
		url: new URL('http://localhost/posts/a-post/view'),
		setHeaders: vi.fn()
	} as unknown as Parameters<typeof viewLoad>[0];
}

const apiWith = () => ({
	getPost: vi.fn().mockResolvedValue(post),
	listTags: vi.fn().mockResolvedValue([]),
	listPhotos: vi.fn().mockResolvedValue({ total: 0, items: [], page: 1, pageSize: 24 })
});

beforeEach(() => {
	vi.mocked(createApi).mockReset();
	delete process.env['PUBLIC_SITE_URL'];
});

afterEach(() => {
	delete process.env['PUBLIC_SITE_URL'];
});

describe('the post view server load', () => {
	it('sends a dead session to login without dialing lumen', async () => {
		await expect(viewLoad(event(''))).rejects.toMatchObject({
			status: 303,
			location: '/login?next=%2Fposts%2Fa-post%2Fview'
		});
		expect(createApi).not.toHaveBeenCalled();
	});

	it('reads the post and relays the public origin for the share door', async () => {
		const api = apiWith();
		vi.mocked(createApi).mockReturnValue(api as unknown as AdminApi);
		process.env['PUBLIC_SITE_URL'] = 'https://gofar.id/';

		await expect(viewLoad(event())).resolves.toMatchObject({
			post,
			publicSiteUrl: 'https://gofar.id'
		});
		expect(api.getPost).toHaveBeenCalledWith('a-post');
	});

	it('leaves the share origin null when PUBLIC_SITE_URL is unset', async () => {
		const api = apiWith();
		vi.mocked(createApi).mockReturnValue(api as unknown as AdminApi);

		await expect(viewLoad(event())).resolves.toMatchObject({ publicSiteUrl: null });
	});
});

describe('the editor route stays the streamed load', () => {
	it('still returns the slug and the three-read detail promise', async () => {
		const api = apiWith();
		vi.mocked(createApi).mockReturnValue(api as unknown as AdminApi);

		const result = (await editorLoad(event() as never)) as {
			slug: string;
			detail: Promise<[unknown, unknown, unknown]>;
		};
		expect(result.slug).toBe('a-post');
		await expect(result.detail).resolves.toEqual([post, [], []]);
		expect(api.getPost).toHaveBeenCalledWith('a-post');
		expect(api.listTags).toHaveBeenCalledOnce();
		expect(api.listPhotos).toHaveBeenCalledOnce();
	});
});
