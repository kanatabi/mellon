/**
 * Private app responses (ADR D14 / Tech Spec §9): finance data is
 * per-membership and must never sit in a shared cache. Lumen already sends
 * `Cache-Control: no-store`; the portal's same-origin relay is a second
 * cache boundary and must repeat it. This helper is the one place the relay
 * finance branches (and their bodyless 204s) get the header, pinned by a
 * unit test.
 */
import { AdminApiError } from '../api/types.ts';

export const PRIVATE_CACHE_CONTROL = 'no-store';

export function privateJson(data: unknown, init: ResponseInit = {}): Response {
	const headers = new Headers(init.headers);
	headers.set('cache-control', PRIVATE_CACHE_CONTROL);
	headers.set('content-type', 'application/json');
	return new Response(JSON.stringify(data), { ...init, headers });
}

export function privateNoContent(): Response {
	return new Response(null, {
		status: 204,
		headers: { 'cache-control': PRIVATE_CACHE_CONTROL }
	});
}

/** The relay's error envelope: lumen's message plus structured fields (a
 *  version-conflict 409's `currentVersion`) and the private cache header. */
export function privateError(status: number, e: unknown): Response {
	const body: Record<string, unknown> = {
		error: e instanceof Error ? e.message : 'internal'
	};
	if (e instanceof AdminApiError && e.details) Object.assign(body, e.details);
	return privateJson(body, { status });
}

/** Finance creates are 201 fresh and 200 on an idempotent replay. */
export function financeCreateStatus(replayed: boolean): number {
	return replayed ? 200 : 201;
}
