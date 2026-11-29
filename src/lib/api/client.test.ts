/**
 * The relayed-error surface, pinned offline (no plane, no DOM): every hop
 * from lumen's 403 body to the vault page's message pill must ship the wire
 * copy VERBATIM — the ghost-field doctrine made structural. The browser
 * client and the server-side fetch-adapter are stubbed at global fetch with
 * lumen's exact answer; errorText is what the UI actually renders.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, client, errorText } from './client.ts';
import { createLumenApi } from './fetch-adapter.ts';
import { AdminApiError } from './types.ts';

const LOCK_COPY = 'pinned at v2 — unpin first'; // lumen 28e7811 wire contract

/** Stub the network with a fixed status + JSON body. */
function stubResponse(status: number, body: unknown) {
	vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));
}

afterEach(() => vi.unstubAllGlobals());

describe('errorText — the UI’s only error-to-copy mapping', () => {
	it('ships ApiError (relayed server copy) verbatim, no decoration', () => {
		const e = new ApiError(403, LOCK_COPY);
		expect(errorText(e)).toBe(LOCK_COPY); // NOT String(e)’s "ApiError: …" prefix
	});
	it('falls back to String() only for non-API failures', () => {
		expect(errorText(new Error('plain'))).toBe('Error: plain');
		expect(errorText('boom')).toBe('boom');
	});
});

describe('browser client call() — relay surface', () => {
	it('a pinned CAS write throws ApiError 403 carrying the wire copy', async () => {
		stubResponse(403, { error: LOCK_COPY });
		const e = (await client.writeSecret('app', 'dev', { A: '1' }, 2).catch((x) => x)) as ApiError;
		expect(e).toBeInstanceOf(ApiError);
		expect(e.status).toBe(403);
		expect(errorText(e)).toBe(LOCK_COPY); // the vault message pill renders this EXACT string
	});
	it('a body without an error field degrades to the honest status line', async () => {
		stubResponse(400, {});
		const e = (await client.unpinSecret('app', 'dev').catch((x) => x)) as ApiError;
		expect(e.status).toBe(400);
		expect(e.message).toBe('request failed (400)');
	});
});

describe('fetch-adapter call() — lumen surface', () => {
	it('maps the 403 to AdminApiError with the copy verbatim (relay never decides)', async () => {
		stubResponse(403, { error: LOCK_COPY });
		const api = createLumenApi('http://lumen.test', 'token');
		const e = (await api.writeSecret('app', 'dev', { A: '1' }, 2).catch((x) => x)) as AdminApiError;
		expect(e).toBeInstanceOf(AdminApiError);
		expect(e.status).toBe(403);
		expect(e.message).toBe(LOCK_COPY);
	});
});

describe('browser client tasks surface — relay paths + timezone', () => {
	type Sent = { url: string; method: string; timezone?: string; body?: string };
	let sent: Sent[] = [];
	function stub() {
		sent = [];
		vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			sent.push({
				url: String(input),
				method: init?.method ?? 'GET',
				timezone: headers.get('X-Client-Timezone') ?? undefined,
				body: init?.body === undefined ? undefined : String(init.body)
			});
			return new Response('{}', { status: 200 });
		});
	}
	afterEach(() => vi.unstubAllGlobals());

	it('tasksWorkspace defaults the header to the browser zone, under /api', async () => {
		stub();
		await client.tasksWorkspace({ view: 'today', projectId: 'p1' });
		expect(sent[0].url).toBe('/api/tasks?view=today&project=p1');
		expect(sent[0].timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || undefined);
	});

	it('an explicit zone wins (taskStats); the PATCH body keeps null and drops absent keys', async () => {
		stub();
		await client.taskStats('Asia/Jakarta');
		await client.taskUpdate('t1', { dueAt: null, assignedTo: null });
		await client.taskUpdate('t1', { title: 'x' });
		expect(sent[0].url).toBe('/api/task-stats');
		expect(sent[0].timezone).toBe('Asia/Jakarta');
		expect(JSON.parse(sent[1].body ?? 'null')).toEqual({ dueAt: null, assignedTo: null });
		expect(JSON.parse(sent[2].body ?? 'null')).toEqual({ title: 'x' });
	});

	it('a 410 expired-invite render reaches the UI verbatim through ApiError', async () => {
		const copy = 'this invite expired — ask to be re-invited';
		vi.stubGlobal(
			'fetch',
			async () => new Response(JSON.stringify({ error: copy }), { status: 410 })
		);
		const e = (await client.taskInviteAccept('i1').catch((x) => x)) as ApiError;
		expect(e).toBeInstanceOf(ApiError);
		expect(e.status).toBe(410);
		expect(errorText(e)).toBe(copy);
	});
});

describe('browser client finance surface — version + errors', () => {
	type Sent = { url: string; method: string; ifMatch?: string | null };
	let sent: Sent[] = [];
	function stub(status = 200, body: unknown = {}) {
		sent = [];
		vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			sent.push({
				url: String(input),
				method: init?.method ?? 'GET',
				ifMatch: headers.get('If-Match')
			});
			return new Response(JSON.stringify(body), { status });
		});
	}
	afterEach(() => vi.unstubAllGlobals());

	it('omits If-Match when the caller supplies no version (lumen answers 428)', async () => {
		stub(428, { error: 'If-Match (or expectedVersion) is required' });
		await client.financeWorkspaceUpdate('w1', { name: 'Family' }).catch(() => {});
		expect(sent).toHaveLength(1);
		expect(sent[0].ifMatch).toBeNull();
	});

	it('sends If-Match for a versioned update and preserves 409 details', async () => {
		stub(409, { error: 'version conflict', currentVersion: 4 });
		const e = (await client
			.financeWorkspaceUpdate('w1', { name: 'Family' }, 3)
			.catch((x) => x)) as ApiError;
		expect(sent[0].ifMatch).toBe('3');
		expect(e.status).toBe(409);
		expect(e.details).toEqual({ currentVersion: 4 });
	});

	it('omits If-Match on budget-line and sub-item deletes without a version', async () => {
		stub(428, { error: 'If-Match (or expectedVersion) is required' });
		await client.financeBudgetLineDelete('l1').catch(() => {});
		await client.financeBudgetSubItemDelete('s1').catch(() => {});
		expect(sent).toHaveLength(2);
		expect(sent.map((call) => call.ifMatch)).toEqual([null, null]);
	});

	it('sends If-Match on versioned budget-line and sub-item deletes', async () => {
		stub();
		await client.financeBudgetLineDelete('l1', 3);
		await client.financeBudgetSubItemDelete('s1', 4);
		expect(sent.map((call) => call.ifMatch)).toEqual(['3', '4']);
	});
});

describe('browser client finance replay envelope', () => {
	it('keeps replayed and the entry for a 200 idempotent response', async () => {
		stubResponse(200, {
			entry: { id: 'l1', kind: 'income', amountMinor: 100 },
			replayed: true
		});
		const result = await client.financeIncomeCreate('w1', {
			accountId: 'a1',
			amountMinor: 100
		});
		expect(result.replayed).toBe(true);
		expect(result.entry.id).toBe('l1');
	});
});
