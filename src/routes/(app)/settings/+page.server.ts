import { requireAuthed, SESSION_COOKIE } from '#lib/session.ts';
import type { PageServerLoad } from './$types';

/** `/settings` is the directory: the phone frame's grouped rows on every
 *  width, backed by the SAME list the desktop shell renders as a nav. The
 *  cheap gate stays: every (app) page load opens with requireAuthed. */
export const load: PageServerLoad = ({ cookies, url }) => {
	requireAuthed(cookies.get(SESSION_COOKIE), url);
};
