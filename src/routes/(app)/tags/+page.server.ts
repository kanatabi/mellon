import { createApi } from '#lib/api/index.ts';
import { requireAuthed, requireScope, SESSION_COOKIE } from '#lib/session.ts';
import type { PageServerLoad } from './$types';

/** 25 rows per page — display trim in browse mode, the engine's page size
 *  in search mode (both doors agree so the pager never lies). */
const PAGE_SIZE = 25;

export type TagSort = 'most' | 'newest' | 'name';
const SORTS: TagSort[] = ['most', 'newest', 'name'];

export const load: PageServerLoad = async ({ url, cookies }) => {
	// the cheap gate first: a dead session never dials lumen (the
	// layout's redirect runs in parallel and cannot stop these fetches)
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	// the COURTESY gate (the RBAC spine): the nav hides what the principal
	// cannot open; a bookmarked URL lands on the dashboard instead. lumen
	// 403s the API underneath regardless — affordance, not enforcement.
	requireScope(await createApi(cookies.get(SESSION_COOKIE) ?? '').whoami(), 'content:manage');
	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	const q = (url.searchParams.get('q') ?? '').trim();
	const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
	const rawSort = (url.searchParams.get('sort') ?? 'most') as TagSort;
	const sort: TagSort = SORTS.includes(rawSort) ? rawSort : 'most';
	// Browse order rides the wire: `most` is lumen's count sort, `newest` its
	// created_at door. `name` is a local A–Z over the SAME full vocabulary
	// (the page already holds every row for the pager and the settings dialog).
	const tags =
		sort === 'newest'
			? await api.listNewestTags()
			: sort === 'name'
				? (await api.listTags()).sort((a, b) => a.name.localeCompare(b.name))
				: await api.listTags();
	// search rides the ENGINE (ruling 2026-11-10): typo tolerance across the
	// whole vocabulary with honest totals; empty q is the browse door. The
	// engine owns relevance order, so a sort pick rests while q lives.
	const search = q ? await api.searchTags(q, page, PAGE_SIZE) : null;
	return {
		tags,
		search,
		q,
		page,
		pageSize: PAGE_SIZE,
		sort,
		tag: (url.searchParams.get('tag') ?? '').trim() // deep-linked dialog (palette/dashboard)
	};
};
