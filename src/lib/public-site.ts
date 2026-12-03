/**
 * The public blog origin, for share affordances. SERVER-SIDE ONLY: the
 * browser must not learn the estate's other origins from env; it receives
 * the one absolute URL the share card needs. Unset (dev, or a console with
 * no public site wired) = share stays hidden — a URL the console cannot
 * know is never invented.
 */
export function publicSiteUrl(): string | null {
	const raw = (process.env['PUBLIC_SITE_URL'] ?? '').trim().replace(/\/+$/, '');
	return raw === '' ? null : raw;
}
