import { error } from '@sveltejs/kit';
import { AdminApiError, createApi } from '#lib/api/index.ts';
import { hasFinanceScope } from '#lib/finance/scopes.ts';
import { requireAuthed, SESSION_COOKIE } from '#lib/session.ts';
import type { PageServerLoad } from './$types';

/**
 * The finance app shell (M0). The layout already proves the session; this
 * load adds the app's own door and the version check:
 *   - requireAuthed first, so a dead session never dials lumen (the auth-gate
 *     rule every (app) page follows);
 *   - ANY finance scope opens the shell — the rail's gate is the same list;
 *   - the API root confirms the mounted version (and the cms routing class)
 *     before the page renders. 401/403/404/503 map to honest statuses, never
 *     a generic 500.
 */
export const load: PageServerLoad = async ({ cookies, url, parent, setHeaders }) => {
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	setHeaders({ 'cache-control': 'no-store' });
	const { principal } = await parent();
	const held = (scope: string) => principal?.scopes?.includes(scope) ?? false;
	if (!hasFinanceScope(held)) {
		error(403, 'a finance scope is required');
	}

	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	try {
		const [meta, workspaces, invites] = await Promise.all([
			api.financeMeta(),
			api.financeWorkspaces(),
			api.financeInvites()
		]);
		return { meta, workspaces, invites };
	} catch (e) {
		if (e instanceof AdminApiError) {
			if (e.status === 401) error(401, 'your session expired — sign in again');
			if (e.status === 403) error(403, 'you do not have access to finance');
			if (e.status === 404) error(404, 'finance is not mounted on this environment');
			if (e.status === 503) error(503, 'the finance backend is unreachable — try again shortly');
		}
		throw e;
	}
};
