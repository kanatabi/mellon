import { error } from '@sveltejs/kit';
import { createApi } from '#lib/api/index.ts';
import { publicSiteUrl } from '#lib/public-site.ts';
import { SESSION_COOKIE, requireAuthed } from '#lib/session.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, cookies, url, setHeaders }) => {
	// the cheap gate first: a dead session never dials lumen (same shape as
	// the editor's own load — the layout's redirect cannot stop these)
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	let post;
	try {
		post = await api.getPost(params.slug);
	} catch (e) {
		error(
			e instanceof Error && 'status' in e ? Number((e as { status?: number }).status ?? 500) : 500,
			'post not found'
		);
	}
	setHeaders({ 'cache-control': 'no-store' });
	return { post, publicSiteUrl: publicSiteUrl() };
};
