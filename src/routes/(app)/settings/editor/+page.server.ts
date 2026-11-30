import { cookieTrust, requireAuthed, SESSION_COOKIE } from '#lib/session.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies, url }) => {
	// the cheap gate first: a dead session never dials lumen (the
	// layout's redirect runs in parallel and cannot stop these fetches)
	requireAuthed(cookies.get(SESSION_COOKIE), url);
	return {
		vim: cookies.get('mellon_vim') === '1',
		editorMode: cookies.get('mellon_editor_mode') === 'live' ? 'live' : 'source',
		editorCenter: cookies.get('mellon_editor_center') !== '0'
	};
};

export const actions: Actions = {
	mode: async ({ cookies, request, url }) => {
		const form = await request.formData();
		const mode = form.get('mode') === 'live' ? 'live' : 'source';
		cookies.set('mellon_editor_mode', mode, {
			path: '/',
			sameSite: 'strict',
			...cookieTrust(url),
			maxAge: 31536000
		});
		if (form.get('center') === '1') {
			cookies.delete('mellon_editor_center', { path: '/', ...cookieTrust(url) });
		} else {
			cookies.set('mellon_editor_center', '0', {
				path: '/',
				sameSite: 'strict',
				...cookieTrust(url),
				maxAge: 31536000
			});
		}
	},
	// named-only: Kit v3 forbids `default` alongside named actions ("When using
	// named actions, the default action cannot be used") — adding a default
	// silently poisoned EVERY settings POST (action_default_with_named 500,
	// found live by the owner the same hour).
	vim: async ({ cookies, request, url }) => {
		const form = await request.formData();
		// Non-httpOnly: the editor reads it at init to choose keymaps.
		if (form.get('vim') === '1') {
			cookies.set('mellon_vim', '1', {
				path: '/',
				sameSite: 'strict',
				...cookieTrust(url),
				maxAge: 31536000
			});
		} else {
			cookies.delete('mellon_vim', { path: '/', ...cookieTrust(url) });
		}
	}
};
