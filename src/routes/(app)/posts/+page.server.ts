import { createApi } from '#lib/api/index.ts';
import { requireAuthed, requireScope, SESSION_COOKIE } from '#lib/session.ts';
import type { PageServerLoad } from './$types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The public blog origin, for the share card (the Posts · share state).
 *  SERVER-SIDE ONLY: the browser must not learn the estate's other origins
 *  from env; it receives the one absolute URL the share card needs. Unset
 *  (dev, or a console with no public site wired) = share stays hidden — a
 *  URL the console cannot know is never invented. */
function publicSiteUrl(): string | null {
	const raw = (process.env['PUBLIC_SITE_URL'] ?? '').trim().replace(/\/+$/, '');
	return raw === '' ? null : raw;
}

// Filtering/sorting is RELAYED to the API (doctrine #1: the UI never sorts or
// filters payloads itself) — these params map 1:1 onto PostListOpts.
export const load: PageServerLoad = async ({ url, cookies }) => {
	// the cheap gate first: a dead session never dials lumen (the
	// layout's redirect runs in parallel and cannot stop these fetches)
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	// the COURTESY gate (the RBAC spine): the nav hides what the principal
	// cannot open; a bookmarked URL lands on the dashboard instead. lumen
	// 403s the API underneath regardless — affordance, not enforcement.
	requireScope(await createApi(cookies.get(SESSION_COOKIE) ?? '').whoami(), 'content:manage');
	const sp = url.searchParams;
	const status = sp.get('status');
	const sortRaw = sp.get('sort');
	const dirRaw = sp.get('dir');
	const from = sp.get('from');
	const to = sp.get('to');
	// engine search door: trimmed; empty/absent = the SQL browse door. Sort
	// still ships — lumen ignores it while q lives (relevance is the order).
	const q = (sp.get('q') ?? '').trim() || undefined;
	const page = Number.parseInt(sp.get('page') ?? '1', 10) || 1;
	const opts = {
		status:
			status === 'draft' || status === 'published' || status === 'unpublished'
				? (status as 'draft' | 'published' | 'unpublished')
				: undefined,
		tag: sp.getAll('tag'),
		q,
		from: from && DATE_RE.test(from) ? from : undefined,
		to: to && DATE_RE.test(to) ? to : undefined,
		sort:
			sortRaw === 'created' || sortRaw === 'published' || sortRaw === 'title'
				? (sortRaw as 'created' | 'published' | 'title')
				: ('updated' as const),
		dir: dirRaw === 'asc' ? ('asc' as const) : ('desc' as const)
	};
	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	const [paged, tags] = await Promise.all([api.listPosts({ ...opts, page }), api.listTags()]);
	return {
		posts: paged.items,
		total: paged.total,
		pageSize: paged.pageSize,
		totalPages: Math.ceil(paged.total / paged.pageSize),
		page: paged.page,
		tags,
		publicSiteUrl: publicSiteUrl(),
		...opts,
		statusFilter: opts.status ?? null
	};
};
