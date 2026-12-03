import { fail } from '@sveltejs/kit';
import { AdminApiError, createApi } from '#lib/api/index.ts';
import { requireAuthed, SESSION_COOKIE } from '#lib/session.ts';
import type { CatalogEntry } from '#lib/api/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, url }) => {
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	const api = createApi(cookies.get(SESSION_COOKIE) ?? '');
	const profile = await api.profile();
	// The Access card names each scope's job. The catalog is a users:manage
	// read; non-admins keep the bare scope names rather than a 403 round-trip.
	const catalog: CatalogEntry[] = profile.scopes.includes('users:manage')
		? await api.listScopes().catch(() => [])
		: [];
	return { profile, catalog };
};

export const actions: Actions = {
	profile: async ({ cookies, request }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const email = String(form.get('email') ?? '');
		try {
			await createApi(cookies.get(SESSION_COOKIE) ?? '').updateProfile(name, email);
			// The layout's principal (name/email in the account menu) refreshes
			// through invalidateAll on the page — one source, no local echo.
			return { ok: true as const };
		} catch (e) {
			return fail(e instanceof AdminApiError ? e.status : 500, {
				message: e instanceof AdminApiError ? e.message : 'could not save the profile'
			});
		}
	}
};
