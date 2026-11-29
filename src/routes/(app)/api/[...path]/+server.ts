import { json } from '@sveltejs/kit';
import { createApi, AdminApiError } from '#lib/api/index.ts';
import {
	financeCreateStatus,
	privateError,
	privateJson,
	privateNoContent
} from '#lib/server/private-response.ts';
import { isAuthed, SESSION_COOKIE } from '#lib/session.ts';
import { MAX_UPLOAD_BYTES, MULTIPART_SLACK } from '#lib/upload.ts';
import type { RequestHandler } from './$types';

/**
 * mellon's local API surface (`/api/*`, auth-guarded). The browser NEVER talks
 * to lumen (DESIGN §4): this handler is the dumb same-origin relay that ships
 * AdminApi calls upstream — "the relay forwards; it never decides" starts
 * honest HERE: every route below maps 1:1 to an AdminApi method, no logic of
 * its own. WHICH lumen answers — the control plane (ADMIN_URL) or this env's
 * content plane (CMS_URL) — is decided by the one routing table in
 * #lib/api/routing.ts, keyed on the wire path; nothing in this file picks
 * an upstream.
 */

const http = (e: unknown): number =>
	e instanceof AdminApiError
		? e.status
		: e instanceof Error && e.message === 'not found'
			? 404
			: 500;

type Ctx = {
	request: Request;
	params: { path: string };
	cookies: import('@sveltejs/kit').Cookies;
	url: URL;
};

async function route(ctx: Ctx) {
	const { params, url, request } = ctx;
	const p = params.path.split('/').filter(Boolean);
	const api = createApi(ctx.cookies.get(SESSION_COOKIE) ?? '');
	// The shared bell is scoped to THIS console: the tenant comes from the
	// deployment, never from the browser. Empty in dev = the global inbox.
	const portalEnv = process.env.PORTAL_ENV ?? '';
	const body = () => request.json();
	const seg = p.join('/');

	// preview: pure local render helper (not lumen's surface — deviating
	// endpoint, journaled). Lives here to reuse the auth guard.
	if (seg === 'preview' && request.method === 'POST') {
		// DYNAMIC import: the markdown stack is preview-only; a static import
		// here let one broken chunk kill the ENTIRE relay (live incident
		// 2026-11-11). Blast radius now cannot exceed this one endpoint.
		const { md } = (await body()) as { md: string };
		try {
			const { renderMarkdown } = await import('#lib/preview/render.ts');
			return json(await renderMarkdown(String(md ?? '')));
		} catch (e) {
			console.error('PREVIEW STACK:', e);
			throw e;
		}
	}

	// --- posts ---
	if (p[0] === 'posts') {
		if (p.length === 1 && request.method === 'GET') {
			const status = url.searchParams.get('status');
			const sort = url.searchParams.get('sort');
			const dir = url.searchParams.get('dir');
			const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
			const from = url.searchParams.get('from');
			const to = url.searchParams.get('to');
			// engine search door: trimmed, relayed verbatim; empty = the SQL
			// browse door (the adapter drops empty strings) — no logic here
			const q = (url.searchParams.get('q') ?? '').trim();
			return json(
				await api.listPosts({
					status:
						status === 'draft' || status === 'published' || status === 'unpublished'
							? status
							: undefined,
					tag: url.searchParams.getAll('tag'),
					q: q || undefined,
					page: Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1,
					from: from && DATE_RE.test(from) ? from : undefined,
					to: to && DATE_RE.test(to) ? to : undefined,
					sort:
						sort === 'created' || sort === 'published' || sort === 'title' || sort === 'updated'
							? sort
							: 'updated',
					dir: dir === 'asc' ? 'asc' : 'desc'
				})
			);
		}
		if (p.length === 1 && request.method === 'POST')
			return json(await api.createPost(await body()), { status: 201 });
		if (p.length === 2 && request.method === 'GET') return json(await api.getPost(p[1]));
		if (p.length === 2 && request.method === 'PUT') {
			const { draft, rev } = (await body()) as { draft: never; rev: number };
			return json(await api.updatePost(p[1], draft, rev));
		}
		if (p.length === 3 && p[2] === 'publish' && request.method === 'POST')
			return json(await api.publishPost(p[1]));
		if (p.length === 3 && p[2] === 'unpublish' && request.method === 'POST')
			return json(await api.unpublishPost(p[1]));
		if (p.length === 2 && request.method === 'DELETE') {
			await api.deletePost(p[1]);
			return json({ ok: true });
		}
	}

	// --- photos ---
	if (p[0] === 'photos' && p.length === 1) {
		if (request.method === 'GET') {
			const col = url.searchParams.getAll('collection');
			const gal = url.searchParams.get('gallery');
			const sort = url.searchParams.get('sort');
			const dir = url.searchParams.get('dir');
			const from = url.searchParams.get('from');
			const to = url.searchParams.get('to');
			const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
			// engine search door, relay-only like posts' (empty = SQL browse door)
			const q = (url.searchParams.get('q') ?? '').trim();
			return json(
				await api.listPhotos({
					collections: col.length ? col : undefined,
					q: q || undefined,
					gallery: gal === '1' ? true : gal === '0' ? false : undefined,
					from: from && DATE_RE.test(from) ? from : undefined,
					to: to && DATE_RE.test(to) ? to : undefined,
					sort: sort === 'title' || sort === 'collection' || sort === 'created' ? sort : undefined,
					dir: dir === 'asc' || dir === 'desc' ? dir : undefined,
					page: Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1
				})
			);
		}
		// the ONE transport-only path through AdminApi (like `preview`): the
		// relay forwards, it never parses. The browser's multipart request
		// streams through to lumen untouched — no `request.formData()` read,
		// no buffer (the 100 MB path). Only the ceilings are checked, and
		// BOTH before a single body byte is read.
		if (request.method === 'POST') {
			const contentType = request.headers.get('content-type') ?? '';
			if (!request.body || !contentType.startsWith('multipart/form-data'))
				return json({ error: 'multipart/form-data required' }, { status: 415 });
			const len = Number(request.headers.get('content-length') ?? '0');
			if (len > MAX_UPLOAD_BYTES + MULTIPART_SLACK)
				return json({ error: 'photo uploads are capped at 100 MB' }, { status: 413 });
			return json(
				await api.addPhoto({ body: request.body, contentType, contentLength: len || undefined }),
				{ status: 201 }
			);
		}
	}
	if (p[0] === 'photos' && p.length === 2 && request.method === 'PATCH') {
		return json(await api.updatePhoto(p[1], await body()));
	}
	if (p[0] === 'photos' && p.length === 2 && request.method === 'GET') {
		return json(await api.getPhoto(p[1]));
	}
	if (p[0] === 'photos' && p.length === 3 && p[2] === 'references' && request.method === 'GET') {
		return json(await api.listPhotoReferences(p[1]));
	}
	if (p[0] === 'photos' && p.length === 2 && request.method === 'DELETE') {
		await api.deletePhoto(p[1]);
		return json({ ok: true });
	}

	// --- collections (curation vocabulary, admin-internal) ---
	if (p[0] === 'collections' && p.length === 1) {
		if (request.method === 'GET') return json(await api.listCollections());
		if (request.method === 'POST') {
			const { name } = (await body()) as { name: string };
			return json(await api.createCollection(String(name ?? '')), { status: 201 });
		}
	}

	// --- tags (the desk's 1:1 relay: GET/POST/PATCH/DELETE + static bulk/search) ---
	if (seg === 'tags' && request.method === 'GET') {
		// `?order=newest` routes to its own 1:1 method — a mapping, not a decision
		return json(
			url.searchParams.get('order') === 'newest' ? await api.listNewestTags() : await api.listTags()
		);
	}
	if (seg === 'tags' && request.method === 'POST') {
		const { name } = (await body()) as { name: string };
		return json(await api.createTag(String(name ?? '')), { status: 201 });
	}
	// bulk/search are STATIC segments — matched before the {name} routes below
	// (lumen's own router precedence, mirrored here)
	if (p[0] === 'tags' && p.length === 2 && p[1] === 'search' && request.method === 'GET') {
		return json(
			await api.searchTags(
				url.searchParams.get('q') ?? '',
				Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1,
				Number.parseInt(url.searchParams.get('pageSize') ?? '30', 10) || 30
			)
		);
	}
	if (p[0] === 'tags' && p.length === 2 && p[1] === 'bulk' && request.method === 'PATCH') {
		const { names, featured } = (await body()) as { names: string[]; featured: boolean };
		return json({
			updated: await api.bulkFeatureTags(
				Array.isArray(names) ? names.map(String) : [],
				Boolean(featured)
			)
		});
	}
	if (p[0] === 'tags' && p.length === 2 && request.method === 'PATCH') {
		const patch = (await body()) as { name?: string; featured?: boolean };
		return json(
			await api.updateTag(p[1], {
				...(patch.name !== undefined ? { name: String(patch.name) } : {}),
				...(patch.featured !== undefined ? { featured: Boolean(patch.featured) } : {})
			})
		);
	}
	if (p[0] === 'tags' && p.length === 2 && request.method === 'DELETE') {
		await api.deleteTag(p[1]);
		return json({ ok: true });
	}

	// --- search (palette content door) ---
	if (seg === 'search' && request.method === 'GET') {
		return json(await api.search(url.searchParams.get('q') ?? ''));
	}

	// --- secrets (lumen §9 passthrough shape; control plane per PLAN §2.1) ---
	if (p[0] === 'secrets') {
		if (p.length === 1 && request.method === 'GET') return json(await api.listSecretPaths());
		if (p.length === 2 && p[1] === 'summary' && request.method === 'GET')
			return json(await api.estateSummary());
		if (p.length === 2 && p[1] === 'apps' && request.method === 'POST') {
			const { app, envs } = (await body()) as { app: string; envs?: string[] };
			return json(
				await api.onboardApp(String(app ?? ''), Array.isArray(envs) ? envs.map(String) : undefined)
			);
		}
		if (p.length === 3 && p[2] === 'envs' && request.method === 'POST') {
			const { env } = (await body()) as { env: string };
			return json(await api.addEnv(p[1], String(env ?? '')));
		}
		if (p.length === 4 && p[3] === 'pin' && request.method === 'PUT') {
			const { version } = (await body()) as { version: number };
			return json(await api.pinSecret(p[1], p[2], Number(version)));
		}
		if (p.length === 4 && p[3] === 'pin' && request.method === 'DELETE') {
			await api.unpinSecret(p[1], p[2]);
			return json({ ok: true });
		}
		if (p.length === 3) {
			const [app, env] = [p[1], p[2]];
			if (request.method === 'GET') {
				if (url.searchParams.get('meta') !== null) return json(await api.secretMeta(app, env));
				const v = url.searchParams.get('version');
				return json(await api.readSecret(app, env, v ? Number(v) : undefined));
			}
			if (request.method === 'PUT') {
				const { data, cas } = (await body()) as { data: Record<string, string>; cas: number };
				return json({ version: await api.writeSecret(app, env, data, cas) });
			}
		}
	}

	// --- finance (the app's versioned API root; M0/M1 wire) ---
	if (p[0] === 'finance' && p[1] === 'v1') {
		if (p.length === 2 && request.method === 'GET') return privateJson(await api.financeMeta());
		if (p[2] === 'workspaces') {
			if (p.length === 3 && request.method === 'GET')
				return privateJson({ workspaces: await api.financeWorkspaces() });
			if (p.length === 3 && request.method === 'POST')
				return privateJson(
					{ workspace: await api.financeWorkspaceCreate(await body()) },
					{ status: 201 }
				);
			if (p.length === 4 && request.method === 'GET')
				return privateJson({ workspace: await api.financeWorkspaceGet(p[3]) });
			if (p.length === 4 && request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({
					workspace: await api.financeWorkspaceUpdate(p[3], patch, expected)
				});
			}
			if (p.length === 5 && p[4] === 'archive' && request.method === 'POST') {
				await api.financeWorkspaceArchive(p[3]);
				return privateNoContent();
			}
			if (p.length === 5 && p[4] === 'members' && request.method === 'GET')
				return privateJson({ members: await api.financeMembers(p[3]) });
			if (p.length === 5 && p[4] === 'people' && request.method === 'GET') {
				const limit = Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined;
				return privateJson({
					people: await api.financePeople(p[3], url.searchParams.get('q') ?? '', limit)
				});
			}
			if (p.length === 5 && p[4] === 'invites' && request.method === 'POST') {
				const invite = await body();
				return privateJson(
					{ invite: await api.financeInviteCreate(p[3], invite.username, invite.role) },
					{ status: 201 }
				);
			}
			if (p.length === 6 && p[4] === 'invites' && request.method === 'DELETE') {
				await api.financeInviteRevoke(p[3], p[5]);
				return privateNoContent();
			}
			if (p.length === 6 && p[4] === 'members' && request.method === 'PATCH') {
				const patch = await body();
				return privateJson({ member: await api.financeMemberRole(p[3], p[5], patch.role) });
			}
			if (p.length === 6 && p[4] === 'members' && request.method === 'DELETE') {
				await api.financeMemberRemove(p[3], p[5]);
				return privateNoContent();
			}
		}
		if (p[2] === 'invites') {
			if (p.length === 3 && request.method === 'GET')
				return privateJson({ invites: await api.financeInvites() });
			if (p.length === 5 && p[4] === 'accept' && request.method === 'POST')
				return privateJson({ invite: await api.financeInviteAccept(p[3]) });
			if (p.length === 5 && p[4] === 'decline' && request.method === 'POST') {
				await api.financeInviteDecline(p[3]);
				return privateNoContent();
			}
		}

		if (p.length === 5 && p[2] === 'workspaces' && p[4] === 'plans') {
			if (request.method === 'GET') return privateJson({ plans: await api.financePlans(p[3]) });
			if (request.method === 'POST')
				return privateJson(
					{ plan: await api.financePlanCreate(p[3], await body()) },
					{ status: 201 }
				);
		}
		if (p[2] === 'plans' && p.length === 4) {
			if (request.method === 'GET') return privateJson({ plan: await api.financePlanGet(p[3]) });
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({ plan: await api.financePlanUpdate(p[3], patch, expected) });
			}
		}
		if (p[2] === 'plans' && p.length === 5 && p[4] === 'archive' && request.method === 'POST') {
			await api.financePlanArchive(p[3]);
			return privateNoContent();
		}
		if (p[2] === 'plans' && p.length === 5 && p[4] === 'periods' && request.method === 'GET')
			return privateJson({ periods: await api.financePeriods(p[3]) });
		if (
			p[2] === 'plans' &&
			p.length === 6 &&
			p[4] === 'periods' &&
			p[5] === 'ensure' &&
			request.method === 'POST'
		) {
			const payload = await body();
			return privateJson({ created: await api.financeEnsurePeriods(p[3], payload.through) });
		}
		if (p[2] === 'plans' && p.length === 5 && p[4] === 'categories') {
			if (request.method === 'GET')
				return privateJson({ categories: await api.financeCategories(p[3]) });
			if (request.method === 'POST')
				return privateJson(
					{ category: await api.financeCategoryCreate(p[3], await body()) },
					{ status: 201 }
				);
		}
		if (p[2] === 'periods' && p.length === 4) {
			if (request.method === 'GET') return privateJson({ budget: await api.financeBudget(p[3]) });
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({
					period: await api.financePlannedIncomeUpdate(p[3], patch.plannedIncomeMinor, expected)
				});
			}
		}
		if (
			p[2] === 'periods' &&
			p.length === 5 &&
			p[4] === 'budget-lines' &&
			request.method === 'POST'
		)
			return privateJson(
				{ line: await api.financeBudgetLineCreate(p[3], await body()) },
				{ status: 201 }
			);
		if (
			p[2] === 'periods' &&
			p.length === 7 &&
			p[4] === 'budget-lines' &&
			p[6] === 'subitems' &&
			request.method === 'POST'
		)
			return privateJson(
				{ subItem: await api.financeBudgetSubItemCreate(p[3], p[5], await body()) },
				{ status: 201 }
			);
		if (p[2] === 'periods' && p.length === 5 && p[4] === 'copy' && request.method === 'POST')
			return privateJson(await api.financeCopyLastPeriod(p[3]));
		if (p[2] === 'budget-lines' && p.length === 4) {
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({
					line: await api.financeBudgetLineUpdate(
						p[3],
						patch.amountMinor,
						patch.recurring,
						expected
					)
				});
			}
			if (request.method === 'DELETE') {
				const raw = request.headers.get('If-Match') ?? '';
				const expected = raw.trim() === '' ? undefined : Number(raw.replaceAll('"', ''));
				await api.financeBudgetLineDelete(p[3], expected);
				return privateNoContent();
			}
		}
		if (p[2] === 'budget-subitems' && p.length === 4) {
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({
					subItem: await api.financeBudgetSubItemUpdate(p[3], patch.amountMinor, expected)
				});
			}
			if (request.method === 'DELETE') {
				const raw = request.headers.get('If-Match') ?? '';
				const expected = raw.trim() === '' ? undefined : Number(raw.replaceAll('"', ''));
				await api.financeBudgetSubItemDelete(p[3], expected);
				return privateNoContent();
			}
		}
		if (p.length === 5 && p[2] === 'workspaces' && p[4] === 'accounts') {
			if (request.method === 'GET')
				return privateJson({ accounts: await api.financeAccounts(p[3]) });
			if (request.method === 'POST')
				return privateJson(
					{ account: await api.financeAccountCreate(p[3], await body()) },
					{ status: 201 }
				);
		}
		if (p[2] === 'accounts' && p.length === 4) {
			if (request.method === 'GET')
				return privateJson({ account: await api.financeAccountGet(p[3]) });
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({ account: await api.financeAccountUpdate(p[3], patch, expected) });
			}
		}
		if (p.length === 5 && p[2] === 'workspaces' && p[4] === 'ledger' && request.method === 'GET')
			return privateJson(
				await api.financeLedger(p[3], {
					accountId: url.searchParams.get('account') ?? undefined,
					kind: (url.searchParams.get('kind') as never) || undefined,
					from: url.searchParams.get('from') ?? undefined,
					to: url.searchParams.get('to') ?? undefined,
					cursor: url.searchParams.get('cursor') ?? undefined,
					limit: Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined
				})
			);
		if (p.length === 5 && p[2] === 'workspaces' && p[4] === 'income') {
			if (request.method === 'GET')
				return privateJson(
					await api.financeLedger(p[3], {
						kind: 'income',
						accountId: url.searchParams.get('account') ?? undefined,
						from: url.searchParams.get('from') ?? undefined,
						to: url.searchParams.get('to') ?? undefined,
						cursor: url.searchParams.get('cursor') ?? undefined,
						limit: Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined
					})
				);
			if (request.method === 'POST') {
				const result = await api.financeIncomeCreate(p[3], await body());
				return privateJson(result, { status: financeCreateStatus(result.replayed) });
			}
		}
		if (
			p.length === 5 &&
			p[2] === 'workspaces' &&
			p[4] === 'transfers' &&
			request.method === 'POST'
		) {
			const result = await api.financeTransferCreate(p[3], await body());
			return privateJson(result, { status: financeCreateStatus(result.replayed) });
		}
		if (
			p.length === 5 &&
			p[2] === 'workspaces' &&
			p[4] === 'debt-payments' &&
			request.method === 'POST'
		) {
			const result = await api.financeDebtPaymentCreate(p[3], await body());
			return privateJson(result, { status: financeCreateStatus(result.replayed) });
		}
		if (
			p.length === 5 &&
			p[2] === 'workspaces' &&
			p[4] === 'expenses' &&
			request.method === 'GET'
		) {
			return privateJson(
				await api.financeExpenses(p[3], {
					planId: url.searchParams.get('plan') ?? undefined,
					periodId: url.searchParams.get('period') ?? undefined,
					categoryId: url.searchParams.get('category') ?? undefined,
					accountId: url.searchParams.get('account') ?? undefined,
					q: url.searchParams.get('q') ?? undefined,
					from: url.searchParams.get('from') ?? undefined,
					to: url.searchParams.get('to') ?? undefined,
					cursor: url.searchParams.get('cursor') ?? undefined,
					limit: Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined
				})
			);
		}
		if (p.length === 5 && p[2] === 'periods' && p[4] === 'expenses' && request.method === 'GET')
			return privateJson(
				await api.financePeriodExpenses(p[3], {
					q: url.searchParams.get('q') ?? undefined,
					cursor: url.searchParams.get('cursor') ?? undefined,
					limit: Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined
				})
			);
		if (p[2] === 'expenses' && p.length === 3 && request.method === 'POST') {
			const result = await api.financeExpenseCreate(await body());
			return privateJson(result, { status: financeCreateStatus(result.replayed) });
		}
		if (p[2] === 'expenses' && p.length === 4) {
			if (request.method === 'GET')
				return privateJson({ expense: await api.financeExpenseGet(p[3]) });
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({ expense: await api.financeExpenseUpdate(p[3], patch, expected) });
			}
			if (request.method === 'DELETE') {
				const raw = request.headers.get('If-Match');
				const expected =
					raw === null || raw.trim() === '' ? undefined : Number(raw.replaceAll('"', ''));
				await api.financeExpenseDelete(p[3], expected);
				return privateNoContent();
			}
		}
		if (p[2] === 'plans' && p.length === 5 && p[4] === 'links') {
			if (request.method === 'GET') return privateJson({ links: await api.financeLinks(p[3]) });
			if (request.method === 'POST')
				return privateJson(
					{ link: await api.financeLinkCreate(p[3], await body()) },
					{ status: 201 }
				);
		}
		if (p[2] === 'links' && p.length === 4 && request.method === 'PATCH') {
			const patch = await body();
			const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
			const expected =
				raw === undefined || raw === null || String(raw).trim() === ''
					? undefined
					: Number(String(raw).replaceAll('"', ''));
			return privateJson({ link: await api.financeLinkUpdate(p[3], patch, expected) });
		}
		if (p[2] === 'links' && p.length === 5 && p[4] === 'unlink' && request.method === 'POST')
			return privateJson({ link: await api.financeLinkUnlink(p[3]) });
		if (
			p[2] === 'workspaces' &&
			p.length === 5 &&
			p[4] === 'contributions' &&
			request.method === 'GET'
		)
			return privateJson(
				await api.financeContributions(p[3], {
					planId: url.searchParams.get('plan') ?? undefined,
					linkId: url.searchParams.get('link') ?? undefined,
					status:
						(url.searchParams.get('status') as 'planned' | 'confirmed' | 'skipped' | null) ??
						undefined,
					periodId: url.searchParams.get('period') ?? undefined,
					from: url.searchParams.get('from') ?? undefined,
					to: url.searchParams.get('to') ?? undefined,
					role: (url.searchParams.get('role') as 'source' | 'target' | 'all' | null) ?? undefined,
					cursor: url.searchParams.get('cursor') ?? undefined,
					limit: Number.parseInt(url.searchParams.get('limit') ?? '', 10) || undefined
				})
			);
		if (p[2] === 'workspaces' && p.length === 5 && p[4] === 'overview' && request.method === 'GET')
			return privateJson({ overview: await api.financeOverview(p[3]) });
		if (p[2] === 'contributions' && p.length === 5) {
			if (p[4] === 'confirm' && request.method === 'POST')
				return privateJson({ contribution: await api.financeContributionConfirm(p[3]) });
			if (p[4] === 'skip' && request.method === 'POST')
				return privateJson({ contribution: await api.financeContributionSkip(p[3]) });
		}
		if (p[2] === 'plans' && p.length === 5 && p[4] === 'analysis' && request.method === 'GET')
			return privateJson({
				analysis: await api.financePlanAnalysis(p[3], url.searchParams.get('period') ?? undefined)
			});
		if (p[2] === 'workspaces' && p.length === 5 && p[4] === 'analysis' && request.method === 'GET')
			return privateJson({ analysis: await api.financeWorkspaceAnalysis(p[3]) });
		if (p[2] === 'categories' && p.length === 4) {
			if (request.method === 'PATCH') {
				const patch = await body();
				const raw = request.headers.get('If-Match') ?? patch.expectedVersion;
				const expected =
					raw === undefined || raw === null || String(raw).trim() === ''
						? undefined
						: Number(String(raw).replaceAll('"', ''));
				return privateJson({ category: await api.financeCategoryUpdate(p[3], patch, expected) });
			}
			if (request.method === 'DELETE') {
				await api.financeCategoryArchive(p[3]);
				return privateNoContent();
			}
		}
	}

	// --- tasks + notifications (the app-center; the SEND door is NOT here —
	//     it is app-to-app and never rides the portal's relay) ---
	const zone = request.headers.get('X-Client-Timezone') ?? undefined;
	if (p[0] === 'tasks' && p.length === 1) {
		if (request.method === 'GET') {
			const view = (url.searchParams.get('view') ?? 'all') as 'today' | 'upcoming' | 'all';
			const projectId = url.searchParams.get('project') ?? undefined;
			return json(await api.tasksWorkspace({ view, projectId, timezone: zone }));
		}
		if (request.method === 'POST') {
			return json({ task: await api.taskCreate(await body()) }, { status: 201 });
		}
	}
	if (p[0] === 'tasks' && p.length === 2) {
		if (request.method === 'GET') return json(await api.taskGet(p[1]));
		if (request.method === 'PATCH') return json({ task: await api.taskUpdate(p[1], await body()) });
		if (request.method === 'DELETE') {
			await api.taskDelete(p[1]);
			return new Response(null, { status: 204 });
		}
	}
	if (p[0] === 'tasks' && p.length === 3 && p[2] === 'toggle' && request.method === 'POST') {
		return json({ task: await api.taskToggle(p[1]) });
	}
	if (p[0] === 'tasks' && p.length === 3 && p[2] === 'subtasks' && request.method === 'POST') {
		const { title } = (await body()) as { title?: string };
		return json(
			{ subtask: await api.taskSubtaskCreate(p[1], String(title ?? '')) },
			{ status: 201 }
		);
	}
	if (p[0] === 'tasks' && p.length === 4 && p[2] === 'subtasks') {
		if (request.method === 'PATCH')
			return json({ subtask: await api.taskSubtaskUpdate(p[1], p[3], await body()) });
		if (request.method === 'DELETE') {
			await api.taskSubtaskDelete(p[1], p[3]);
			return new Response(null, { status: 204 });
		}
	}
	if (p[0] === 'tasks' && p.length === 3 && p[2] === 'comments' && request.method === 'POST') {
		const { body: text } = (await body()) as { body?: string };
		return json(
			{ comment: await api.taskCommentCreate(p[1], String(text ?? '')) },
			{ status: 201 }
		);
	}
	if (p[0] === 'tasks' && p.length === 4 && p[2] === 'comments' && request.method === 'DELETE') {
		await api.taskCommentDelete(p[1], p[3]);
		return new Response(null, { status: 204 });
	}
	if (p[0] === 'task-stats' && request.method === 'GET') {
		return json({ stats: await api.taskStats(zone) });
	}
	if (p[0] === 'task-projects' && p.length === 1 && request.method === 'POST') {
		const { name } = (await body()) as { name?: string };
		return json({ project: await api.taskProjectCreate(String(name ?? '')) }, { status: 201 });
	}
	if (p[0] === 'task-projects' && p.length === 2) {
		if (request.method === 'PATCH') {
			const { name } = (await body()) as { name?: string };
			await api.taskProjectRename(p[1], String(name ?? ''));
			return new Response(null, { status: 204 });
		}
		if (request.method === 'DELETE') {
			await api.taskProjectDelete(p[1]);
			return new Response(null, { status: 204 });
		}
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 3 &&
		p[2] === 'complete' &&
		request.method === 'POST'
	) {
		const { completed } = (await body()) as { completed?: boolean };
		return json({ ok: true, completed: await api.taskProjectComplete(p[1], completed !== false) });
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 3 &&
		p[2] === 'members' &&
		request.method === 'GET'
	) {
		return json({ members: await api.taskMembers(p[1]) });
	}
	if (p[0] === 'task-projects' && p.length === 3 && p[2] === 'people' && request.method === 'GET') {
		return json({ people: await api.taskInviteeSearch(p[1], url.searchParams.get('q') ?? '') });
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 4 &&
		p[2] === 'members' &&
		request.method === 'DELETE'
	) {
		await api.taskMemberRemove(p[1], p[3]);
		return new Response(null, { status: 204 });
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 5 &&
		p[2] === 'members' &&
		p[4] === 'role' &&
		request.method === 'POST'
	) {
		const { role } = (await body()) as { role: 'admin' | 'member' };
		await api.taskMemberRole(p[1], p[3], role);
		return new Response(null, { status: 204 });
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 3 &&
		p[2] === 'invites' &&
		request.method === 'POST'
	) {
		const { username } = (await body()) as { username?: string };
		return json(
			{ invite: await api.taskInviteCreate(p[1], String(username ?? '')) },
			{ status: 201 }
		);
	}
	if (
		p[0] === 'task-projects' &&
		p.length === 4 &&
		p[2] === 'invites' &&
		request.method === 'DELETE'
	) {
		await api.taskInviteRevoke(p[1], p[3]);
		return new Response(null, { status: 204 });
	}
	if (p[0] === 'task-invites' && p.length === 1 && request.method === 'GET') {
		return json({ invites: await api.taskInvites() });
	}
	if (p[0] === 'task-invites' && p.length === 3 && p[2] === 'accept' && request.method === 'POST') {
		return json({ invite: await api.taskInviteAccept(p[1]) });
	}
	if (
		p[0] === 'task-invites' &&
		p.length === 3 &&
		p[2] === 'decline' &&
		request.method === 'POST'
	) {
		await api.taskInviteDecline(p[1]);
		return new Response(null, { status: 204 });
	}
	if (p[0] === 'notifications' && p.length === 1 && request.method === 'GET') {
		const unread = url.searchParams.get('unread');
		const before = url.searchParams.get('before') ?? undefined;
		const rawLimit = url.searchParams.get('limit');
		return json(
			await api.notifications({
				unread: unread === null ? undefined : unread === 'true',
				before,
				limit: rawLimit === null ? undefined : Number(rawLimit),
				env: portalEnv || undefined
			})
		);
	}
	if (
		p[0] === 'notifications' &&
		p.length === 2 &&
		p[1] === 'unread-count' &&
		request.method === 'GET'
	) {
		return json({ count: await api.notificationsUnreadCount(portalEnv || undefined) });
	}
	if (p[0] === 'notifications' && p.length === 3 && p[2] === 'read' && request.method === 'POST') {
		await api.notificationMarkRead(p[1]);
		return new Response(null, { status: 204 });
	}
	if (
		p[0] === 'notifications' &&
		p.length === 2 &&
		p[1] === 'read-all' &&
		request.method === 'POST'
	) {
		return json({ updated: await api.notificationsMarkAllRead(portalEnv || undefined) });
	}

	return json({ error: 'no such route' }, { status: 404 });
}

async function guarded(ctx: Ctx) {
	if (!isAuthed(ctx.cookies.get(SESSION_COOKIE))) {
		return privateJson({ error: 'unauthorized' }, { status: 401 });
	}
	try {
		return await route(ctx);
	} catch (e) {
		// Preserve structured fields (a 409's currentVersion) — the M2 budget
		// UI refetches exactly the conflicted row from them.
		return privateError(http(e), e);
	}
}

export const GET = guarded satisfies RequestHandler;
export const POST = guarded satisfies RequestHandler;
export const PUT = guarded satisfies RequestHandler;
export const PATCH = guarded satisfies RequestHandler;
export const DELETE = guarded satisfies RequestHandler;
