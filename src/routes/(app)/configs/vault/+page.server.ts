import { createApi } from '#lib/api/index.ts';
import { requireAuthed, requireScope, SESSION_COOKIE } from '#lib/session.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies }) => {
	// the cheap gate first: a dead session never dials lumen (the
	// layout's redirect runs in parallel and cannot stop these fetches)
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	// the COURTESY gate (the RBAC spine): the nav hides what the principal
	// cannot open; a bookmarked URL lands on the dashboard instead. lumen
	// 403s the API underneath regardless — affordance, not enforcement.
	requireScope(await createApi(cookies.get(SESSION_COOKIE) ?? '').whoami(), 'secrets:admin');
	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	const paths = await api.listSecretPaths();
	const app = url.searchParams.get('app') ?? paths[0]?.app ?? '';
	const env = url.searchParams.get('env') ?? paths.find((p) => p.app === app)?.env ?? '';
	if (!app || !env) return { paths, app: '', env: '', secret: null, meta: null, keySets: {} };
	const [secret, meta] = await Promise.all([api.readSecret(app, env), api.secretMeta(app, env)]);
	if (!secret || !meta) error(404, 'secret path not in policy scope');

	// The key-set mirror strip and the per-key squares: which sibling envs
	// carry each key. Keys only leave this server boundary; a sibling the
	// policy refuses is `null` (the square renders "not read", never a lie).
	const siblingEnvs = paths.filter((p) => p.app === app && p.env !== env).map((p) => p.env);
	const siblingKeys = await Promise.all(
		siblingEnvs.map(async (sibling) => {
			try {
				const payload = await api.readSecret(app, sibling);
				return [sibling, payload ? Object.keys(payload.data) : null] as const;
			} catch {
				return [sibling, null] as const;
			}
		})
	);
	const keySets: Record<string, string[] | null> = { [env]: Object.keys(secret.data) };
	for (const [sibling, keys] of siblingKeys) keySets[sibling] = keys;

	return { paths, app, env, secret, meta, keySets };
};
