import { describe, expect, it } from 'vitest';
import { AdminApiError, POSTS_PAGE_SIZE, type PostDraft } from './types.ts';
import { createMockApi, financeExpenseItemSum, mediaStore } from './mock.ts';
import { orderEnvs } from '../secrets-diff.ts';

/**
 * Contract tests for the mock AdminApi — the Phase A source of truth that the
 * lumen §8/§9 implementation must match when the fetch adapter lands. Each
 * test names the lumen behavior it pins.
 */

const draft = (over: Partial<PostDraft> = {}): PostDraft => ({
	slug: 'contract-test',
	title: 'Contract test',
	subtitle: '',
	preview: '',
	date: '2026-11-08',
	tags: ['qa'],
	content: '# Contract test\n\nbody;',
	thumbnail: null,
	...over
});

describe('mock AdminApi contract', () => {
	it('seeds the corpus: 3 posts (published, draft, unpublished), mermaid fence intact', async () => {
		const api = createMockApi();
		const posts = await api.listPosts();
		expect(posts.total).toBe(3);
		expect(posts.items).toHaveLength(3);
		expect(posts.items.filter((p) => p.status === 'published')).toHaveLength(1);
		expect(posts.items.filter((p) => p.status === 'unpublished')).toHaveLength(1);
		const pub = await api.getPost('shape-of-a-useful-queue');
		expect(pub.content).toContain('```mermaid'); // Route B: raw fences stored
		expect(pub.createdAt).toBe('2024-04-28T15:03:00Z');
		expect(pub.publishedAt).toBe('2024-05-14T09:12:00Z');
		const never = await api.getPost('queues-unacked');
		expect(never.publishedAt).toBeNull();
		await expect(api.getPost('nope')).rejects.toMatchObject({ status: 404 });
	});

	it('§4 state machine: draft→published→unpublished→published, never back to draft', async () => {
		const api = createMockApi();
		const pub = await api.publishPost('queues-unacked'); // draft → published
		expect(pub.status).toBe('published');
		expect(pub.publishedAt).toBeTruthy();
		const off = await api.unpublishPost('queues-unacked'); // published → unpublished
		expect(off.status).toBe('unpublished');
		const back = await api.publishPost('queues-unacked'); // unpublished → published
		expect(back.status).toBe('published');
		// no verb returns a shipped post to draft
		await expect(api.unpublishPost('shape-of-a-useful-queue')).resolves.toMatchObject({
			status: 'unpublished'
		});
		await expect(api.unpublishPost('latency-as-product-decision')).rejects.toMatchObject({
			status: 409 // seeded unpublished — only live posts come down
		});
	});

	it('list filters relay server-side: status, tag OR, sort field/dir, date window', async () => {
		const api = createMockApi();
		const drafts = await api.listPosts({ status: 'draft' });
		expect(drafts.items.map((p) => p.slug)).toEqual(['queues-unacked']);
		const orTags = await api.listPosts({ tag: ['latency', 'backpressure'] });
		expect(orTags.items.map((p) => p.slug).sort()).toEqual([
			'latency-as-product-decision',
			'shape-of-a-useful-queue'
		]);
		// default: updated, desc
		const newest = await api.listPosts({});
		const oldest = await api.listPosts({ sort: 'updated', dir: 'asc' });
		expect(oldest.items[0].slug).toBe(newest.items[newest.items.length - 1].slug);
		// queues-unacked was touched "now" — it heads newest, tails oldest
		expect(newest.items[0].slug).toBe('queues-unacked');
		expect(oldest.items[oldest.items.length - 1].slug).toBe('queues-unacked');
		// created asc: latency (Jan 2024) precedes shape (Apr 2024)
		const byCreated = await api.listPosts({ sort: 'created', dir: 'asc' });
		expect(byCreated.items[0].slug).toBe('latency-as-product-decision');
		// published desc: never-published sinks to the tail (empty key)
		const byPublished = await api.listPosts({ sort: 'published', dir: 'desc' });
		expect(byPublished.items[byPublished.items.length - 1].slug).toBe('queues-unacked');
		// title A→Z
		const byTitle = await api.listPosts({ sort: 'title', dir: 'asc' });
		expect(byTitle.items.map((p) => p.title)).toEqual([
			'Queues, unacked',
			'The shape of a useful queue',
			'When latency becomes a product decision'
		]);
		// inclusive editorial-date window
		const windowed = await api.listPosts({ from: '2024-03-01', to: '2024-06-30' });
		expect(windowed.items.map((p) => p.slug)).toEqual(['shape-of-a-useful-queue']);
	});

	it('pagination: { total, items, page, pageSize } envelope, pages clamp', async () => {
		const api = createMockApi();
		const first = await api.listPosts({ page: 1 });
		expect(first.pageSize).toBe(POSTS_PAGE_SIZE);
		expect(first.page).toBe(1);
		expect(first.total).toBe(3);
		expect(first.items).toHaveLength(3); // seed corpus fits on one page
		// out-of-range clamps to the last page — never an empty void
		const far = await api.listPosts({ page: 99 });
		expect(far.page).toBe(1);
		expect(far.items).toHaveLength(3);
		// a corpus that spills: 45 creates → 48 total → 3 pages
		for (let i = 0; i < 45; i++)
			await api.createPost(draft({ slug: `bulk-${i}`, title: `Bulk ${i}` }));
		const p2 = await api.listPosts({ page: 2 });
		expect(p2.total).toBe(48);
		expect(p2.page).toBe(2);
		expect(p2.items).toHaveLength(POSTS_PAGE_SIZE);
		const p3 = await api.listPosts({ page: 3 });
		expect(p3.items.length).toBe(8);
		const ids = new Set([...p2.items.map((p) => p.slug), ...p3.items.map((p) => p.slug)]);
		expect(ids.size).toBe(p2.items.length + p3.items.length); // pages don't overlap
	});

	it('update is CAS-checked on rev (lumen §8 optimistic lock)', async () => {
		const api = createMockApi();
		const before = await api.getPost('queues-unacked');
		await expect(
			api.updatePost('queues-unacked', draft({ slug: 'queues-unacked' }), 99)
		).rejects.toMatchObject({ status: 409 });
		const after = await api.updatePost(
			'queues-unacked',
			draft({ slug: 'queues-unacked' }),
			before.rev
		);
		expect(after.rev).toBe(before.rev + 1);
	});

	it('publish defaults an empty preview to the first paragraph (§2 unit of work)', async () => {
		const api = createMockApi();
		const p = await api.publishPost('queues-unacked');
		expect(p.status).toBe('published');
		expect(p.preview.length).toBeGreaterThan(0);
		expect(p.preview).not.toContain('# ');
	});

	it('create rejects a duplicate slug (409), starts at rev 1', async () => {
		const api = createMockApi();
		await expect(api.createPost(draft({ slug: 'queues-unacked' }))).rejects.toMatchObject({
			status: 409
		});
		const created = await api.createPost(draft());
		expect(created.rev).toBe(1);
		expect(created.status).toBe('draft');
	});

	it('secret writes are CAS-checked and version-append (Bao KV-v2 semantics)', async () => {
		const api = createMockApi();
		const v = await api.secretMeta('lumen', 'staging');
		expect(v?.currentVersion).toBe(2);
		await expect(api.writeSecret('lumen', 'staging', { A: '1' }, 1)).rejects.toMatchObject({
			status: 409
		});
		const next = await api.writeSecret('lumen', 'staging', { A: '1' }, 2);
		expect(next).toBe(3);
		const read = await api.readSecret('lumen', 'staging', 2); // old version stays readable
		expect(read?.data.MEILI_URL).toContain('meilisearch');
		const gone = await api.readSecret('ghost', 'prod');
		expect(gone).toBeNull();
	});

	it('secrets control plane (twin baseline for lumen): onboard trio, mirror fan-out, pin write-lock', async () => {
		const api = createMockApi();
		// CAS always read from meta, never remembered: structural writes
		// mirror to siblings and bump THEM — the same trap that the lumen
		// integration leg hit, proven honest by the same discipline.
		const write = async (env: string, data: Record<string, string>) => {
			const cv = (await api.secretMeta('twinapp', env))?.currentVersion ?? 0;
			return api.writeSecret('twinapp', env, data, cv);
		};
		// onboard: the trio arrives (D4), duplicates refuse (never overwrite)
		const ob = await api.onboardApp('twinapp');
		expect(ob.envs).toEqual(['dev', 'staging', 'production']);
		await expect(api.onboardApp('twinapp')).rejects.toMatchObject({ status: 409 });
		await expect(api.onboardApp('Twin_App')).rejects.toMatchObject({ status: 400 });
		// structural write in staging mirrors DB_URL into dev AND production
		await write('staging', { DB_URL: 'sibling-keeps-me' });
		expect((await api.readSecret('twinapp', 'dev'))?.data).toEqual({ DB_URL: '' });
		// dev gains a second key: both siblings mirror the ADD (empty value)
		expect(await write('dev', { DB_URL: 'd', NEW: 'n' })).toBe(3);
		const sib = await api.readSecret('twinapp', 'staging');
		expect(sib?.data).toEqual({ DB_URL: 'sibling-keeps-me', NEW: '' });
		expect(sib?.version).toBe(3);
		expect((await api.readSecret('twinapp', 'production'))?.data).toEqual({ DB_URL: '', NEW: '' });
		// value-only save: no sibling bumps
		expect(await write('dev', { DB_URL: 'd2', NEW: 'n' })).toBe(4);
		expect((await api.secretMeta('twinapp', 'staging'))?.currentVersion).toBe(3);
		// removal propagates everywhere
		expect(await write('dev', { DB_URL: 'd2' })).toBe(5);
		expect((await api.readSecret('twinapp', 'production'))?.data).toEqual({ DB_URL: '' });
		expect((await api.readSecret('twinapp', 'staging'))?.data).toEqual({
			DB_URL: 'sibling-keeps-me'
		});
		// add-env seeds the canonical union of live siblings
		expect(await api.addEnv('twinapp', 'lab')).toEqual({ app: 'twinapp', env: 'lab' });
		expect((await api.readSecret('twinapp', 'lab'))?.data).toEqual({ DB_URL: '' });
		await expect(api.addEnv('twinapp', 'lab')).rejects.toMatchObject({ status: 409 });
		await expect(api.addEnv('ghostapp', 'dev')).rejects.toMatchObject({ status: 404 });
		// pin = LOCK (D1 redefined, lumen 230783b): recorded, surfaced — and
		// it freezes WRITES while reads keep serving head.
		await api.pinSecret('twinapp', 'dev', 2);
		expect((await api.secretMeta('twinapp', 'dev'))?.pinnedVersion).toBe(2);
		expect((await api.readSecret('twinapp', 'dev'))?.version).toBe(5); // head still wins
		await expect(api.pinSecret('twinapp', 'dev', 99)).rejects.toMatchObject({ status: 404 });
		// the lock's teeth: a CAS write through the pin REFUSES with the
		// wire copy EXACT (lumen asserts it at byte level; mellon renders it
		// verbatim — no ApiError-prefix drift allowed).
		const refused = (await api
			.writeSecret('twinapp', 'dev', { DB_URL: 'through-the-lock' }, 5)
			.catch((e) => e)) as AdminApiError;
		expect(refused).toBeInstanceOf(AdminApiError);
		expect(refused.status).toBe(403);
		expect(refused.message).toBe('pinned at v2 — unpin first');
		// a refused save writes NOTHING: no bump, no mirror — head still v5
		expect((await api.secretMeta('twinapp', 'dev'))?.currentVersion).toBe(5);
		expect((await api.readSecret('twinapp', 'dev'))?.data).toEqual({ DB_URL: 'd2' });
		// unpin releases: the SAME save lands (the lock's own remedy walk)
		await api.unpinSecret('twinapp', 'dev');
		expect((await api.secretMeta('twinapp', 'dev'))?.pinnedVersion).toBeNull();
		expect(await api.writeSecret('twinapp', 'dev', { DB_URL: 'through-the-lock' }, 5)).toBe(6);
	});

	it('estate matrix (twin): counts, empties, pins — arithmetic over truth', async () => {
		const api = createMockApi();
		const app = 'twin-sum-' + Date.now().toString(36).slice(-4);
		await api.onboardApp(app);
		await api.writeSecret(app, 'dev', { EMPTY_A: '', FILLED_B: 'v' }, 1);
		await api.pinSecret(app, 'dev', 1);
		const rows = (await api.estateSummary()).filter((r) => r.app === app);
		const dev = rows.find((r) => r.env === 'dev');
		const staging = rows.find((r) => r.env === 'staging');
		expect(dev?.keys).toBe(2);
		expect(dev?.emptyKeys).toBe(1);
		expect(dev?.pinnedVersion).toBe(1);
		expect(dev?.version).toBe(2);
		// the mirror fanned the shape sideways — empties everywhere (C1 signal)
		expect(staging?.keys).toBe(2);
		expect(staging?.emptyKeys).toBe(2);
		expect(staging?.pinnedVersion).toBeNull();
	});

	it('unified-vault twin (role-split round): shared + staging + production coexist, ranked shared-first', async () => {
		const api = createMockApi();
		// the seeded estate carries lumen's THREE plane rows side by side —
		// driftcheck feeds the matrix the lumen/shared path like any other
		const paths = await api.listSecretPaths();
		for (const env of ['shared', 'staging', 'production'])
			expect(paths).toContainEqual({ app: 'lumen', env });
		const lumenEnvs = paths
			.filter((p) => p.app === 'lumen')
			.map((p) => p.env)
			.sort();
		expect(lumenEnvs).toEqual(['production', 'shared', 'staging']);
		// and the RANKED column puts shared first, staging before production
		expect(orderEnvs(lumenEnvs)).toEqual(['shared', 'staging', 'production']);
		// shared = cluster-wide values; production = its own truth, per env
		expect((await api.readSecret('lumen', 'shared'))?.data.DB_HOST).toContain('lumen-pg');
		expect((await api.readSecret('lumen', 'production'))?.data.DB_USER).toBe('lumen_production');
		expect((await api.readSecret('lumen', 'staging'))?.data.DB_USER).toBe('lumen_staging');
		// mellon's own wiring is vault data too: ADMIN_URL shared estate-wide,
		// CMS_URL per env — the same image, two portals (docs sibling:
		// seed these exact kv keys)
		expect((await api.readSecret('mellon', 'shared'))?.data.ADMIN_URL).toContain('lumen-admin');
		expect((await api.readSecret('mellon', 'staging'))?.data.CMS_URL).toContain('lumen-staging');
		expect((await api.readSecret('mellon', 'production'))?.data.CMS_URL).toContain(
			'lumen-http-server'
		);
		// the matrix sweep serves all of it, arithmetic intact
		const rows = await api.estateSummary();
		const cell = (app: string, env: string) => rows.find((r) => r.app === app && r.env === env);
		expect(cell('lumen', 'shared')?.keys).toBe(2); // trails staging — ↓ by truth
		expect(cell('lumen', 'production')?.keys).toBe(4);
		expect(cell('mellon', 'staging')?.keys).toBe(1);
	});

	it('setup wizard (twin): TOFU-once, flags, one-time temps — mirror of lumen e2e', async () => {
		const api = createMockApi();
		expect((await api.setupStatus()).unclaimed).toBe(true);
		const reg = await api.registerFirstAdmin('owner', 'chosen-password-1');
		expect(reg.scopes).toEqual([
			'content:manage',
			'secrets:admin',
			'users:manage',
			'settings:manage',
			'finance:read',
			'finance:workspace.read',
			'finance:plan.read',
			'finance:expense.read',
			'finance:analysis.read',
			'finance:contribution.read',
			'finance:plan.write',
			'finance:budget.write',
			'finance:expense.write',
			'finance:contribution.write',
			'finance:workspace.manage'
		]); // the TOFU grant IS the full catalog
		expect(reg.mustChange).toBe(false);
		expect((await api.setupStatus()).unclaimed).toBe(false);
		await expect(api.registerFirstAdmin('squatter', 'not-happening-1')).rejects.toMatchObject({
			status: 410
		});
		await expect(api.registerFirstAdmin('A BAD NAME', 'x'.repeat(11))).rejects.toMatchObject({
			status: 400
		});
		const created = await api.createUser('helper', ['content:manage']);
		expect(created.scopes).toEqual(['content:manage']);
		expect(created.tempPassword).toMatch(/^(?:[a-z]{4}-){4}[0-9]{4}$/);
		const login = await api.login('helper', created.tempPassword);
		expect(login.mustChange).toBe(true); // lumen answers the same; 428 gates the rest
		const rows = await api.listUsers();
		expect(rows.map((r) => r.username)).toEqual(['owner', 'helper']);
		const reset = await api.resetUserPassword('helper');
		expect(reset.tempPassword).not.toBe(created.tempPassword);
		expect((await api.listUsers()).find((u) => u.username === 'helper')?.mustChange).toBe(true);
		await expect(api.resetUserPassword('nobody')).rejects.toMatchObject({ status: 404 });
	});
	it('tag desk (twin baseline): feature/rename-propagates/delete-guard mirror lumen', async () => {
		const api = createMockApi();
		// create + feature
		await api.createTag('Harness Desk Tag');
		const row = await api.updateTag('harness-desk-tag', { featured: true });
		expect(row).toMatchObject({ name: 'harness-desk-tag', posts: 0, featured: true });
		// rename propagates: attach to a draft, rename, the post follows
		const created = await api.createPost(
			draft({ slug: 'desk-rename-me', tags: ['harness-desk-tag'] })
		);
		expect(created.tags).toContain('harness-desk-tag');
		const renamed = await api.updateTag('harness-desk-tag', { name: 'Harness Desk Renamed' });
		expect(renamed.name).toBe('harness-desk-renamed');
		const post = await api.getPost('desk-rename-me');
		expect(post.tags).toContain('harness-desk-renamed');
		// collision refuses
		await expect(api.updateTag('harness-desk-renamed', { name: 'queues' })).rejects.toMatchObject({
			status: 409
		});
		// delete refuses while referenced — the message NAMES the count
		await expect(api.deleteTag('harness-desk-renamed')).rejects.toMatchObject({
			status: 409
		});
		await api.deletePost('desk-rename-me');
		await api.deleteTag('harness-desk-renamed'); // freed → gone
		const list = await api.listTags();
		expect(list.find((x) => x.name === 'harness-desk-renamed')).toBeUndefined();
		await expect(api.updateTag('ghost-tag', { featured: true })).rejects.toMatchObject({
			status: 404
		});
	});

	it('tags: first-class vocabulary (unused names appear at 0), createTag slugifies, 409s', async () => {
		const api = createMockApi();
		const before = await api.listTags();
		const t = await api.createTag('Edge Computing!!');
		expect(t).toMatchObject({ name: 'edge-computing', posts: 0, featured: false });
		const after = await api.listTags();
		expect(after.find((x) => x.name === 'edge-computing')).toMatchObject({
			name: 'edge-computing',
			posts: 0,
			featured: false
		});
		await expect(api.createTag('edge-computing')).rejects.toMatchObject({ status: 409 });
		await expect(api.createTag('!!!')).rejects.toMatchObject({ status: 400 });
		expect(after.length).toBe(before.length + 1);
		// counts still measure the PUBLISHED corpus only
		await api.publishPost('queues-unacked');
		const tags = await api.listTags();
		expect(tags.find((t2) => t2.name === 'queues')?.posts).toBe(2);
		expect(tags.find((t2) => t2.name === 'backpressure')?.posts).toBe(1);
		expect(tags.find((t2) => t2.name === 'latency')?.posts).toBe(0); // seeded-but-unpublished tag
		for (let i = 1; i < tags.length; i++)
			expect(tags[i - 1].posts).toBeGreaterThanOrEqual(tags[i].posts);
	});

	it('tag desk api layer (twin): timestamps, fuzzy search pages, newest order, bulk', async () => {
		const api = createMockApi();
		// rows carry lifecycle stamps: live creates get now(), seeds stable fixtures
		const obs = await api.createTag('Observability');
		expect(obs.name).toBe('observability');
		expect(obs.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
		expect(obs.updatedAt).toBe(obs.createdAt);
		const seeded = (await api.listTags()).find((t) => t.name === 'queues')!;
		expect(seeded.createdAt).toBe(seeded.updatedAt); // untouched seed

		// searchTags: lumen's fuzzy engine approximated prefix-then-contains,
		// paged honestly (total = FULL match count, not the page's size)
		const hit = await api.searchTags('obs');
		expect(hit.total).toBeGreaterThanOrEqual(1);
		expect(hit.items.map((t) => t.name)).toContain('observability');
		// typo-tolerant-ish stem: a truncated name still finds the full one
		expect((await api.searchTags('backpress')).items.map((t) => t.name)).toContain('backpressure');
		// pagination across 2 pages: backpressure, latency, observability hold 'a'
		const p1 = await api.searchTags('a', 1, 2);
		expect(p1.pageSize).toBe(2);
		expect(p1.page).toBe(1);
		expect(p1.items).toHaveLength(2);
		expect(p1.total).toBe(3);
		const p2 = await api.searchTags('a', 2, 2);
		expect(p2.total).toBe(3);
		expect(p2.items).toHaveLength(1);
		const names = new Set([...p1.items, ...p2.items].map((t) => t.name));
		expect(names.size).toBe(3); // pages don't overlap

		// listNewestTags: created_at DESC — the fresh tag leads the fixture stamps
		const newest = await api.listNewestTags();
		expect(newest[0].name).toBe('observability');

		// bulk feature reports the honest delta: 'queues' is seeded-featured,
		// observability is not → exactly ONE row changes
		expect(await api.bulkFeatureTags(['queues', 'observability'], true)).toBe(1);
		const rows = await api.listTags();
		expect(rows.find((t) => t.name === 'observability')?.featured).toBe(true);
		expect(rows.find((t) => t.name === 'queues')!.updatedAt).toBe(seeded.updatedAt);
		// flipping BOTH off moves BOTH rows
		expect(await api.bulkFeatureTags(['queues', 'observability'], false)).toBe(2);
		// unknown names are not failures — they simply changed nothing
		expect(await api.bulkFeatureTags(['ghost-tag'], true)).toBe(0);
	});

	it('photos: uploads land bytes in the media store, src is a serving URL', async () => {
		const api = createMockApi();
		const png = new Blob(['png-bytes'], { type: 'image/png' });
		const created = await api.addPhoto({ name: 'alpine dawn.png', file: png });
		expect(created.src).toMatch(/^\/api\/media\/m\d+$/);
		expect(created.alt).toBe('alpine dawn');
		// fresh captures start private & uncategorized — curation is deliberate
		expect(created.gallery).toBe(false);
		expect(created.collection).toBeNull();
		expect(created.exif).toBeNull(); // no capture sent — the honest empty state
		expect(mediaStore.get(created.id)).toBe(png); // the Blob, undecoded
		const list = await api.listPhotos();
		expect(list.items[0].id).toBe(created.id); // newest first, seeds follow
		// the twin stores the capture verbatim — the ALLOWLIST lives in lumen;
		// the panel reads the shape identically either way (Round B)
		const jpg = new Blob(['jpg-bytes'], { type: 'image/jpeg' });
		const withExif = await api.addPhoto({
			name: 'ridge.jpg',
			file: jpg,
			exif: { camera: 'X100VI', iso: 640, aperture: 2.8, GPSLatitude: 46.5 } as never
		});
		expect(withExif.exif).toEqual({
			camera: 'X100VI',
			iso: 640,
			aperture: 2.8,
			GPSLatitude: 46.5
		});
	});

	it('photos: the stream shape is a relay concern — the twin refuses with 501', async () => {
		const api = createMockApi();
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				c.enqueue(new Uint8Array([1, 2, 3]));
				c.close();
			}
		});
		await expect(
			api.addPhoto({ body, contentType: 'multipart/form-data; boundary=x' })
		).rejects.toMatchObject({ status: 501 });
	});

	it('curation: gallery flag + collection vocabulary, filtered/sorted lists, PATCH merges', async () => {
		const api = createMockApi();
		// seeds exercise every state
		expect((await api.listPhotos({ gallery: true })).items.map((p) => p.id).sort()).toEqual([
			'p1',
			'p3'
		]);
		expect(
			(await api.listPhotos({ collections: ['uncategorized'] })).items.map((p) => p.id)
		).toEqual(['p3']);
		// inclusive createdAt window
		expect(
			(await api.listPhotos({ from: '2024-04-01', to: '2024-04-30' })).items.map((p) => p.id).sort()
		).toEqual(['p1', 'p2']);
		// collection must exist in the vocabulary to be assignable
		await expect(api.updatePhoto('p2', { collection: 'nope' })).rejects.toMatchObject({
			status: 400
		});
		const col = await api.createCollection('Long Exposures');
		expect(col).toEqual({ name: 'long-exposures', photos: 0 });
		await expect(api.createCollection('long-exposures')).rejects.toMatchObject({ status: 409 });
		const patched = await api.updatePhoto('p2', { collection: 'long-exposures', gallery: true });
		expect(patched.collection).toBe('long-exposures');
		expect(patched.gallery).toBe(true);
		expect((await api.listCollections()).find((c) => c.name === 'long-exposures')?.photos).toBe(1);
		// unknown photo 404s
		await expect(api.updatePhoto('ghost', { gallery: true })).rejects.toMatchObject({
			status: 404
		});
		// sorting: title asc
		const byTitle = await api.listPhotos({ sort: 'title', dir: 'asc' });
		expect(byTitle.items[0].alt).toBe('Alpine ridge at dawn, fog in the valley');
	});

	it('search: one call, all content groups (posts by title/subtitle/tags, photos by alt/collection, tags by vocabulary prefix)', async () => {
		const api = createMockApi();
		const r1 = await api.search('queue');
		expect(r1.posts.map((p) => p.slug).sort()).toEqual([
			'queues-unacked',
			'shape-of-a-useful-queue'
		]);
		expect(r1.photos).toHaveLength(0);
		// 'queue' prefixes the tag vocabulary name 'queues' — the name lookup
		// door the owner asked for (/ → posts filtered by tag)
		expect(r1.tags.map((t) => t.name)).toEqual(['queues']);
		expect(r1.tags[0].posts).toBe(1); // published corpus only: shape-of-a-useful-queue
		const r2 = await api.search('market');
		expect(r2.photos.map((p) => p.id)).toEqual(['p2']);
		expect(r2.posts).toHaveLength(0);
		const r3 = await api.search('');
		expect(r3).toEqual({ posts: [], photos: [], tags: [] });
	});

	it('photo detail verbs: getPhoto 404s honestly, references scan content, delete keeps bytes', async () => {
		const api = createMockApi();
		const p = await api.getPhoto('p2');
		expect(p.alt).toContain('Night market');
		// both fixture posts embed p2's src — the USED-IN list is real
		const refs = await api.listPhotoReferences('p2');
		expect(refs.map((r) => r.slug).sort()).toEqual(['queues-unacked', 'shape-of-a-useful-queue']);
		await expect(api.getPhoto('nope')).rejects.toThrow(/not found/);
		await api.deletePhoto('p2');
		await expect(api.getPhoto('p2')).rejects.toThrow(/not found/);
		const list = await api.listPhotos();
		expect(list.items.map((x) => x.id)).not.toContain('p2');
	});

	it('login demands non-empty credentials (lumen will actually check)', async () => {
		const api = createMockApi();
		await expect(api.login('', 'x')).rejects.toBeInstanceOf(AdminApiError);
		await expect(api.login('gofar', 'x')).resolves.toHaveProperty('token');
	});

	it('session contract: server decides the TTL (expiresIn seconds), logout resolves', async () => {
		const api = createMockApi();
		const s = await api.login('gofar', 'x');
		// the login action sizes the cookie from THIS, not from a constant
		expect(s.expiresIn).toBe(60 * 60 * 12);
		// mock-era revoke is a documented no-op; Phase B bumps token_version
		await expect(api.logout()).resolves.toBeUndefined();
	});
});

describe('tasks + notifications twin (M4.C)', () => {
	// A fixed Friday noon UTC makes the seeded calendar deterministic: the
	// gate is due today at 17:00Z, paint yesterday (overdue), plants done.
	const T0 = Date.parse('2026-11-27T12:00:00Z');
	function twin(start = T0) {
		let clock = start;
		const api = createMockApi({ now: () => clock });
		return { api, advance: (ms: number) => (clock += ms) };
	}

	it('tasks: the seeded workspace is coherent — projects, views, four cards', async () => {
		const { api } = twin();
		const ws = await api.tasksWorkspace({ view: 'all', timezone: 'UTC' });
		expect(ws.projects).toHaveLength(1);
		expect(ws.projects[0]).toMatchObject({
			name: 'Home',
			role: 'admin',
			taskCount: 3,
			openCount: 2,
			completedAt: null
		});
		expect(ws.stats).toEqual({ open: 2, dueToday: 1, completedWeek: 1, overdue: 1 });
		expect(ws.tasks.map((t) => t.title)).toEqual(['Buy paint', 'Fix the gate', 'Water the plants']);
		expect(ws.tasks.find((t) => t.title === 'Fix the gate')).toMatchObject({
			projectName: 'Home',
			priority: 'high',
			assigneeName: 'Faiz Rahman',
			commentCount: 0,
			subtaskCount: 0
		});
		// today = due today + still-open overdue; upcoming = strictly future days
		expect(
			(await api.tasksWorkspace({ view: 'today', timezone: 'UTC' })).tasks.map((t) => t.title)
		).toEqual(['Buy paint', 'Fix the gate']);
		expect((await api.tasksWorkspace({ view: 'upcoming', timezone: 'UTC' })).tasks).toEqual([]);
		expect(await api.taskStats('UTC')).toEqual(ws.stats);
		// The day keys are the CLIENT's (X-Client-Timezone): at 12:00Z the
		// gate's 17:00Z due is already tomorrow in Tokyo (UTC+9).
		const ahead = await api.tasksWorkspace({ view: 'upcoming', timezone: 'Asia/Tokyo' });
		expect(ahead.tasks.map((t) => t.title)).toEqual(['Fix the gate']);
		expect((await api.taskStats('Asia/Tokyo')).dueToday).toBe(0);
	});

	it('tasks: project → invite → accept → assign → toggle → stats shape', async () => {
		const { api } = twin();
		const project = await api.taskProjectCreate('  Garden  ');
		expect(project).toMatchObject({
			name: 'Garden',
			role: 'admin',
			taskCount: 0,
			openCount: 0,
			completedAt: null
		});
		expect(await api.taskInvites()).toEqual([]); // the invite is the INVITEE's inbox
		const invite = await api.taskInviteCreate(project.id, 'sarah');
		expect(invite).toMatchObject({
			projectId: project.id,
			projectName: 'Garden',
			inviterName: 'admin'
		});

		const sarah = api.as('sarah');
		expect((await sarah.taskInvites()).map((i) => i.id)).toContain(invite.id);
		expect((await sarah.taskInviteAccept(invite.id)).id).toBe(invite.id);
		expect((await sarah.taskInvites()).map((i) => i.id)).not.toContain(invite.id);
		expect(
			(await sarah.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects
				.map((p) => p.name)
				.sort()
		).toEqual(['Garden']);

		const members = await api.taskMembers(project.id);
		expect(members.map((m) => `${m.username}:${m.role}`).sort()).toEqual([
			'admin:admin',
			'sarah:member'
		]);
		expect(members.map((m) => m.name).sort()).toEqual(['Faiz Rahman', 'Sarah Lim']);
		const sarahId = members.find((m) => m.username === 'sarah')!.userId;

		const task = await api.taskCreate({
			projectId: project.id,
			title: 'Paint the fence',
			notes: 'two coats',
			priority: 'high',
			dueAt: '2026-11-27T16:00:00Z',
			assignedTo: sarahId
		});
		expect(task).toMatchObject({
			assigneeName: 'Sarah Lim',
			done: false,
			doneAt: null
		});
		expect(Date.parse(task.dueAt ?? '')).toBe(Date.parse('2026-11-27T16:00:00Z'));
		// the assignment's best-effort notification landed for the assignee
		const sarahNotes = await sarah.notifications({ unread: true });
		expect(
			sarahNotes.items.some((n) => n.type === 'task.assigned' && n.payload.task === task.id)
		).toBe(true);

		const toggled = await api.taskToggle(task.id);
		expect(toggled.done).toBe(true);
		expect(toggled.doneAt).toBeTruthy();
		const reopened = await api.taskToggle(task.id);
		expect(reopened).toMatchObject({ done: false, doneAt: null });

		const stats = await api.taskStats('UTC');
		expect(Object.keys(stats).sort()).toEqual(['completedWeek', 'dueToday', 'open', 'overdue']);
		expect(stats.open).toBe(3); // Home's two open + the fence
		expect(stats.dueToday).toBe(2); // the gate + the fence, both due today in UTC

		const detail = await api.taskGet(task.id);
		expect(detail.activity.map((a) => a.verb)).toEqual([
			'created',
			'assigned',
			'completed',
			'reopened'
		]);
		expect(detail.activity[1].detail).toBe('sarah');
	});

	it('tasks: invitee search matches handles/display prefixes and exact email only', async () => {
		const { api } = twin();
		const home = (await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0];

		// username prefix, display-name prefix, and the @ mention trigger
		expect(await api.taskInviteeSearch(home.id, '@bud')).toEqual([
			{ username: 'budi', name: 'Budi Santoso' }
		]);
		expect(await api.taskInviteeSearch(home.id, 'Bud')).toEqual([
			{ username: 'budi', name: 'Budi Santoso' }
		]);
		// email is EXACT (and case-insensitive) — a partial address never matches
		expect(await api.taskInviteeSearch(home.id, 'BUDI@example.com')).toEqual([
			{ username: 'budi', name: 'Budi Santoso' }
		]);
		expect(await api.taskInviteeSearch(home.id, 'budi@example')).toEqual([]);
		// members and people with a live pending invite are never offered
		expect(await api.taskInviteeSearch(home.id, '@admin')).toEqual([]);
		expect(await api.taskInviteeSearch(home.id, '@sarah')).toEqual([]); // seeded pending invite
		// the empty query is an empty menu, not the directory
		expect(await api.taskInviteeSearch(home.id, '@')).toEqual([]);
		// the invite door's second key: a plain member is forbidden
		const sarah = api.as('sarah');
		await sarah.taskInviteAccept((await sarah.taskInvites())[0].id);
		await expect(sarah.taskInviteeSearch(home.id, '@bud')).rejects.toMatchObject({ status: 403 });
	});

	it('tasks: statuses mirror lumen — 404 non-member, 403 role, 409 guards, 400/410 invites', async () => {
		const { api, advance } = twin();
		const home = (await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0];
		const sarah = api.as('sarah');

		// the seeded invite is the invitee's; accepting makes sarah a member
		await sarah.taskInviteAccept((await sarah.taskInvites())[0].id);
		const roster = await api.taskMembers(home.id);
		const adminId = roster.find((m) => m.role === 'admin')!.userId;
		const sarahId = roster.find((m) => m.username === 'sarah')!.userId;

		// 403: a project member cannot manage settings
		await expect(sarah.taskProjectRename(home.id, 'Nope')).rejects.toMatchObject({ status: 403 });
		// 409: the LAST admin cannot be demoted; after the promotion it can
		await expect(api.taskMemberRole(home.id, adminId, 'member')).rejects.toMatchObject({
			status: 409
		});
		await api.taskMemberRole(home.id, sarahId, 'admin');
		await api.taskMemberRole(home.id, adminId, 'member');
		// the caller is now a plain member, so the settings verb is 403 again
		await expect(api.taskProjectRename(home.id, 'Nope')).rejects.toMatchObject({ status: 403 });
		await sarah.taskProjectRename(home.id, 'Home base');
		expect((await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0].name).toBe(
			'Home base'
		);

		// C3: the assignee must be a project member (409, not 404)
		const helper = await api.createUser('helper', ['content:manage']);
		await expect(
			api.taskCreate({ projectId: home.id, title: 'x', assignedTo: helper.id })
		).rejects.toMatchObject({ status: 409 });
		// a non-member's reads and writes are the ONE denial voice (404)
		const outsider = api.as('helper');
		await expect(outsider.taskGet('twin-task-gate')).rejects.toMatchObject({ status: 404 });
		await expect(outsider.taskMembers(home.id)).rejects.toMatchObject({ status: 404 });
		expect(await outsider.tasksWorkspace({ view: 'all' })).toEqual({
			projects: [],
			tasks: [],
			stats: { open: 0, dueToday: 0, completedWeek: 0, overdue: 0 }
		});

		// the last admin cannot be removed either; with two admins removal succeeds
		await expect(sarah.taskMemberRemove(home.id, sarahId)).rejects.toMatchObject({
			status: 409
		});
		await sarah.taskMemberRole(home.id, adminId, 'admin');
		await api.taskUpdate('twin-task-gate', { assignedTo: sarahId }); // a member may edit
		await api.taskMemberRemove(home.id, sarahId);
		expect((await api.taskMembers(home.id)).map((m) => m.username)).toEqual(['admin']);
		// removal UNASSIGNS the member's tasks in the project (C3 invariant)
		expect((await api.taskGet('twin-task-gate')).task.assignedTo).toBeNull();

		// invites: unknown = 400, already a member = 409, duplicate = 409
		await expect(api.taskInviteCreate(home.id, 'nobody')).rejects.toMatchObject({ status: 400 });
		await expect(api.taskInviteCreate(home.id, 'admin')).rejects.toMatchObject({ status: 409 });
		const pending = await api.taskInviteCreate(home.id, 'helper');
		await expect(api.taskInviteCreate(home.id, 'helper')).rejects.toMatchObject({ status: 409 });
		await api.taskInviteRevoke(home.id, pending.id);
		await expect(api.taskInviteRevoke(home.id, pending.id)).rejects.toMatchObject({
			status: 404
		});

		// the 24h TTL: acceptance is 410 and consumes the row (retry = 404)
		const late = await api.taskInviteCreate(home.id, 'helper');
		advance(25 * 3_600_000);
		await expect(outsider.taskInviteAccept(late.id)).rejects.toMatchObject({
			status: 410,
			message: 'this invite expired — ask to be re-invited'
		});
		await expect(outsider.taskInviteAccept(late.id)).rejects.toMatchObject({ status: 404 });

		// decline is the invitee's own delete (expired rows included)
		const declined = await api.taskInviteCreate(home.id, 'sarah');
		await sarah.taskInviteDecline(declined.id);
		await expect(sarah.taskInviteDecline(declined.id)).rejects.toMatchObject({ status: 404 });

		// unknown ids are not-found; an unknown view is the caller's 400
		await expect(api.taskGet('nope')).rejects.toMatchObject({ status: 404 });
		await expect(api.taskMembers('nope')).rejects.toMatchObject({ status: 404 });
		await expect(api.tasksWorkspace({ view: 'someday' as never })).rejects.toMatchObject({
			status: 400
		});
	});

	it('tasks: detail drawer, comment authorization, completion flag, soft deletes', async () => {
		const { api } = twin();
		const workspace = await api.tasksWorkspace({ view: 'all', timezone: 'UTC' });
		const home = workspace.projects[0];
		const gate = workspace.tasks.find((t) => t.title === 'Fix the gate')!;
		const sarah = api.as('sarah');
		await sarah.taskInviteAccept((await sarah.taskInvites())[0].id);

		const subtask = await api.taskSubtaskCreate(gate.id, 'Oil the hinge');
		expect(subtask).toMatchObject({ taskId: gate.id, title: 'Oil the hinge', done: false });
		expect((await api.taskSubtaskUpdate(gate.id, subtask.id, { done: true })).done).toBe(true);
		const comment = await api.taskCommentCreate(gate.id, '  ordered the parts  ');
		expect(comment).toMatchObject({ authorName: 'admin', body: 'ordered the parts' });

		const detail = await api.taskGet(gate.id);
		expect(detail.task).toMatchObject({ subtaskCount: 1, subtaskDone: 1, commentCount: 1 });
		expect(detail.subtasks.map((s) => s.title)).toEqual(['Oil the hinge']);
		expect(detail.comments[0]).toMatchObject({ authorName: 'admin', body: 'ordered the parts' });
		expect(detail.activity.map((a) => a.verb)).toContain('commented');

		// a non-author MEMBER cannot delete someone else's comment (403);
		// the project admin can
		await expect(sarah.taskCommentDelete(gate.id, comment.id)).rejects.toMatchObject({
			status: 403
		});
		await api.taskCommentDelete(gate.id, comment.id);
		await api.taskSubtaskDelete(gate.id, subtask.id);
		expect((await api.taskGet(gate.id)).task).toMatchObject({
			commentCount: 0,
			subtaskCount: 0,
			subtaskDone: 0
		});

		// the completed flag keeps the ORIGINAL instant on repeat; false reopens
		expect(await api.taskProjectComplete(home.id, true)).toBe(true);
		const stamp = (await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0]
			.completedAt;
		expect(stamp).toBeTruthy();
		expect(await api.taskProjectComplete(home.id, true)).toBe(true);
		expect(
			(await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0].completedAt
		).toBe(stamp);
		expect(await api.taskProjectComplete(home.id, false)).toBe(false);
		expect(
			(await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects[0].completedAt
		).toBeNull();

		// rename propagates through every joined task wire
		await api.taskProjectRename(home.id, 'House');
		expect((await api.taskGet(gate.id)).task.projectName).toBe('House');

		// TASK soft delete: gone from the list and the detail
		await api.taskDelete(gate.id);
		expect(
			(await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).tasks.map((t) => t.id)
		).not.toContain(gate.id);
		await expect(api.taskGet(gate.id)).rejects.toMatchObject({ status: 404 });

		// PROJECT soft delete: every live read hides it (history stays behind)
		await api.taskProjectDelete(home.id);
		expect((await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).projects).toEqual([]);
		expect((await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).tasks).toEqual([]);
		await expect(api.taskMembers(home.id)).rejects.toMatchObject({ status: 404 });
		expect(await api.taskStats('UTC')).toEqual({
			open: 0,
			dueToday: 0,
			completedWeek: 0,
			overdue: 0
		});
	});

	it('tasks: PATCH is three-way — absent leaves, null clears, a value sets', async () => {
		const { api } = twin();
		const gate = (await api.tasksWorkspace({ view: 'all', timezone: 'UTC' })).tasks.find(
			(t) => t.title === 'Fix the gate'
		)!;
		expect(gate.dueAt).toBeTruthy();
		expect(gate.assignedTo).toBe('twin-admin');

		// absent keys leave BOTH fields untouched
		const titleOnly = await api.taskUpdate(gate.id, { title: 'Fix the front gate' });
		expect(titleOnly).toMatchObject({
			title: 'Fix the front gate',
			dueAt: gate.dueAt,
			assignedTo: gate.assignedTo
		});
		// explicit null clears (the adapter must SHIP the key, never omit it)
		const cleared = await api.taskUpdate(gate.id, { dueAt: null, assignedTo: null });
		expect(cleared).toMatchObject({ dueAt: null, assignedTo: null, assigneeName: null });
		// a value sets again; a malformed due is the caller's 400
		const roster = await api.taskMembers(gate.projectId);
		const adminId = roster[0].userId;
		expect((await api.taskUpdate(gate.id, { assignedTo: adminId })).assignedTo).toBe(adminId);
		await expect(api.taskUpdate(gate.id, { dueAt: 'not-a-date' })).rejects.toMatchObject({
			status: 400
		});
	});

	it('tasks: the project filter narrows tasks only; the cards stay membership-wide', async () => {
		const { api } = twin();
		const garden = await api.taskProjectCreate('Garden');
		await api.taskCreate({
			projectId: garden.id,
			title: 'Plant bulbs',
			dueAt: '2026-12-01T09:00:00Z'
		});
		const ws = await api.tasksWorkspace({ view: 'all', projectId: garden.id, timezone: 'UTC' });
		expect(ws.projects.map((p) => p.name).sort()).toEqual(['Garden', 'Home']);
		expect(ws.tasks.map((t) => t.title)).toEqual(['Plant bulbs']);
		expect(ws.stats.open).toBe(3); // lumen computes the cards over the membership
		await expect(
			api.tasksWorkspace({ view: 'all', projectId: 'nope', timezone: 'UTC' })
		).rejects.toMatchObject({ status: 404 });
	});

	it('notifications: unread filter, cursor paging, read/mark-all, TTL invisibility', async () => {
		const { api, advance } = twin();
		const first = await api.notifications();
		expect(first.items.map((n) => n.type)).toEqual(['task.assigned', 'content.published']);
		expect(first.nextBefore).toBeNull();
		expect(first.items[0].readAt).toBeNull();
		expect(first.items[1].readAt).toBeTruthy(); // the older row is already read
		expect(await api.notificationsUnreadCount()).toBe(1);
		expect((await api.notifications({ unread: true })).items.map((n) => n.type)).toEqual([
			'task.assigned'
		]);

		// the cursor pages by the last row's exact instant, strict `<`
		const page1 = await api.notifications({ limit: 1 });
		expect(page1.items.map((n) => n.id)).toEqual([first.items[0].id]);
		expect(page1.nextBefore).toBe(first.items[0].createdAt);
		const page2 = await api.notifications({ before: page1.nextBefore!, limit: 1 });
		expect(page2.items.map((n) => n.id)).toEqual([first.items[1].id]);
		const page3 = await api.notifications({ before: page2.nextBefore!, limit: 1 });
		expect(page3.items).toEqual([]);

		// mark-read is idempotent; foreign/expired/unknown share the 404
		await api.notificationMarkRead(first.items[0].id);
		expect(await api.notificationsUnreadCount()).toBe(0);
		await api.notificationMarkRead(first.items[0].id);
		await expect(api.notificationMarkRead('twin-nope')).rejects.toMatchObject({ status: 404 });

		// mark-all reports the honest moved count (sarah's seeded invite row)
		const sarah = api.as('sarah');
		expect(await sarah.notificationsUnreadCount()).toBe(1);
		expect(await sarah.notificationsMarkAllRead()).toBe(1);
		expect(await sarah.notificationsMarkAllRead()).toBe(0);
		expect(await sarah.notificationsUnreadCount()).toBe(0);

		// TTL is DATA: expired rows vanish from list/count/mark-read (no purge)
		advance(31 * 86_400_000);
		expect(await api.notifications()).toEqual({ items: [], nextBefore: null });
		expect(await api.notificationsUnreadCount()).toBe(0);
		await expect(api.notificationMarkRead(first.items[0].id)).rejects.toMatchObject({
			status: 404
		});
	});
});

describe('finance twin (M1)', () => {
	const T0 = Date.parse('2026-11-29T12:00:00Z');
	function twin(start = T0) {
		let clock = start;
		const api = createMockApi({ now: () => clock });
		return {
			api,
			advance: (ms: number) => (clock += ms),
			now: () => clock
		};
	}
	/** Today-relative fixture dates keep the twin deterministic without
	 *  pinning the suite to a calendar year. */
	const dayKey = (offsetDays: number, at = T0) => {
		const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(at));
		return new Date(Date.parse(`${day}T00:00:00Z`) + offsetDays * 86_400_000)
			.toISOString()
			.slice(0, 10);
	};
	const todayInJakarta = () => dayKey(0);
	const monthStart = (offsetMonths: number, at = T0) => {
		const today = new Date(`${dayKey(0, at)}T00:00:00Z`);
		return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offsetMonths, 1))
			.toISOString()
			.slice(0, 10);
	};

	it('workspace lifecycle: create, invite, accept, roles, version, archive', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		expect(workspace).toMatchObject({
			name: 'Family',
			role: 'admin',
			version: 1,
			defaultCurrency: 'IDR'
		});
		expect(workspace.permissions.workspaceManage).toBe(true);
		expect(await api.financeWorkspaces()).toHaveLength(1);

		expect((await api.financePeople(workspace.id, 'sar')).map((p) => p.username)).toEqual([
			'sarah'
		]);
		const invite = await api.financeInviteCreate(workspace.id, 'sarah', 'member');
		const sarah = api.as('sarah');
		expect(await sarah.financeWorkspaces()).toHaveLength(0);
		expect((await sarah.financeInvites()).map((i) => i.id)).toEqual([invite.id]);
		await sarah.financeInviteAccept(invite.id);
		const sarahWorkspace = (await sarah.financeWorkspaces())[0];
		expect(sarahWorkspace.role).toBe('member');
		expect(sarahWorkspace.permissions.workspaceManage).toBe(false);
		await expect(sarah.financeInviteAccept(invite.id)).rejects.toMatchObject({ status: 404 });

		// The admin promotes Sarah, then may step down; the last admin cannot.
		await api.financeMemberRole(workspace.id, 'twin-sarah', 'admin');
		await api.financeMemberRole(workspace.id, 'twin-admin', 'member');
		await expect(
			sarah.financeMemberRole(workspace.id, 'twin-sarah', 'member')
		).rejects.toMatchObject({ status: 409 });

		// Versioned update: the stale write conflicts, the fresh one wins.
		const current = await sarah.financeWorkspaceGet(workspace.id);
		await sarah.financeWorkspaceUpdate(workspace.id, { name: 'Family Home' }, current.version);
		await expect(
			sarah.financeWorkspaceUpdate(workspace.id, { name: 'Stale' }, current.version)
		).rejects.toMatchObject({ status: 409 });

		// A non-member never sees the workspace.
		const budi = api.as('budi');
		await expect(budi.financeWorkspaceGet(workspace.id)).rejects.toMatchObject({ status: 404 });

		await sarah.financeWorkspaceArchive(workspace.id);
		expect(await sarah.financeWorkspaces()).toHaveLength(0);
	});

	it('accounts ledger twin: income, transfer, debt and reconciliation', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const card = await api.financeAccountCreate(workspace.id, {
			name: 'Card',
			type: 'credit_card',
			openingBalanceMinor: -500_000
		});
		const loan = await api.financeAccountCreate(workspace.id, {
			name: 'Loan',
			type: 'loan',
			openingBalanceMinor: -2_000_000
		});

		await api.financeIncomeCreate(workspace.id, {
			accountId: bank.id,
			amountMinor: 200_000,
			occurredOn: '2026-11-29',
			description: 'Salary'
		});
		await api.financeTransferCreate(workspace.id, {
			fromAccountId: bank.id,
			toAccountId: card.id,
			amountMinor: 100_000,
			occurredOn: '2026-11-29'
		});
		await api.financeDebtPaymentCreate(workspace.id, {
			sourceAccountId: bank.id,
			liabilityAccountId: loan.id,
			principalMinor: 150_000,
			interestMinor: 10_000,
			occurredOn: '2026-11-29'
		});

		const accounts = await api.financeAccounts(workspace.id);
		const byName = (name: string) => accounts.find((a) => a.name === name)!;
		expect(byName('Bank').balanceMinor).toBe(940_000);
		expect(byName('Card').balanceMinor).toBe(-400_000);
		expect(byName('Loan').balanceMinor).toBe(-1_850_000);
		const page = await api.financeLedger(workspace.id, { limit: 10 });
		expect(page.entries.length).toBeGreaterThanOrEqual(5);
		expect(page.entries.some((e) => e.kind === 'income')).toBe(true);
		expect(page.entries.some((e) => e.kind === 'interest')).toBe(true);
	});

	it('copy modes: none copies nothing, all copies everything, manual merges', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });

		async function seed(mode: 'none' | 'all') {
			const plan = await api.financePlanCreate(workspace.id, {
				name: `Plan ${mode}`,
				scheduleType: 'recurring',
				recurrence: 'monthly',
				startsOn: '2027-01-10',
				budgetCopyMode: mode
			});
			const rent = await api.financeCategoryCreate(plan.id, { name: 'Rent', recurring: true });
			const gift = await api.financeCategoryCreate(plan.id, { name: 'Gift', recurring: false });
			const jan = (await api.financePeriods(plan.id))[0];
			const paid = await api.financePlannedIncomeUpdate(jan.id, 1000, jan.version);
			await api.financeBudgetLineCreate(jan.id, {
				kind: 'expense',
				categoryId: rent.id,
				amountMinor: 100
			});
			await api.financeBudgetLineCreate(jan.id, {
				kind: 'expense',
				categoryId: gift.id,
				amountMinor: 50
			});
			await api.financeEnsurePeriods(plan.id, '2027-02-28');
			return { plan, jan: paid, periods: await api.financePeriods(plan.id) };
		}

		const none = await seed('none');
		let feb = await api.financeBudget(none.periods[1].id);
		expect(feb).toMatchObject({ plannedIncomeMinor: 0, allocatedMinor: 0 });
		expect(feb.lines).toHaveLength(0);

		const all = await seed('all');
		feb = await api.financeBudget(all.periods[1].id);
		expect(feb.plannedIncomeMinor).toBe(1000);
		expect(feb.lines).toHaveLength(2);

		const manual = await seed('none');
		let copied = await api.financeCopyLastPeriod(manual.periods[1].id);
		expect(copied).toEqual({ created: 2, skipped: 0 });
		feb = await api.financeBudget(manual.periods[1].id);
		expect(feb.plannedIncomeMinor).toBe(1000);
		expect(feb.lines).toHaveLength(2);
		copied = await api.financeCopyLastPeriod(manual.periods[1].id);
		expect(copied).toEqual({ created: 0, skipped: 2 });
	});

	it('clientId reuse across kinds or targets is a 409, not a replay', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const a = await api.financeAccountCreate(workspace.id, {
			name: 'A',
			type: 'bank',
			openingBalanceMinor: 1000
		});
		const b = await api.financeAccountCreate(workspace.id, {
			name: 'B',
			type: 'bank',
			openingBalanceMinor: 1000
		});
		const c = await api.financeAccountCreate(workspace.id, {
			name: 'C',
			type: 'bank',
			openingBalanceMinor: 1000
		});
		const clientId = 'aaaaaaaa-0000-0000-0000-000000000020';
		await api.financeIncomeCreate(workspace.id, {
			accountId: a.id,
			amountMinor: 10,
			clientId
		});
		await expect(
			api.financeTransferCreate(workspace.id, {
				fromAccountId: a.id,
				toAccountId: b.id,
				amountMinor: 10,
				clientId
			})
		).rejects.toMatchObject({ status: 409 });

		const transferId = 'aaaaaaaa-0000-0000-0000-000000000021';
		await api.financeTransferCreate(workspace.id, {
			fromAccountId: a.id,
			toAccountId: b.id,
			amountMinor: 10,
			clientId: transferId
		});
		await expect(
			api.financeTransferCreate(workspace.id, {
				fromAccountId: a.id,
				toAccountId: c.id,
				amountMinor: 10,
				clientId: transferId
			})
		).rejects.toMatchObject({ status: 409 });
	});

	it('expense basket twin: mixed categories, replay and delete reversal', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: '2026-01-01'
		});
		const groceries = await api.financeCategoryCreate(plan.id, {
			name: 'Groceries',
			recurring: true
		});
		const household = await api.financeCategoryCreate(plan.id, { name: 'Household' });
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1000
		});
		const clientId = 'aaaaaaaa-0000-0000-0000-000000000030';
		const result = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Market',
			occurredOn: '2026-11-29',
			clientId,
			items: [
				{ categoryId: groceries.id, name: 'Rice', quantity: 2, unitPriceMinor: 100 },
				{ categoryId: household.id, name: 'Soap', quantity: 1, unitPriceMinor: 50 }
			]
		});
		expect(result.replayed).toBe(false);
		expect(result.expense).toMatchObject({
			totalMinor: 250,
			itemCount: 2,
			primaryCategoryId: groceries.id
		});
		expect(result.expense.items).toHaveLength(2);
		const replay = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Market',
			occurredOn: '2026-11-29',
			clientId,
			items: [
				{ categoryId: groceries.id, name: 'Rice', quantity: 2, unitPriceMinor: 100 },
				{ categoryId: household.id, name: 'Soap', quantity: 1, unitPriceMinor: 50 }
			]
		});
		expect(replay.replayed).toBe(true);
		expect(replay.expense.itemCount).toBe(2);
		let account = (await api.financeAccounts(workspace.id)).find((a) => a.id === bank.id)!;
		expect(account.balanceMinor).toBe(750);
		// Date filters and a cross-account move keep the ledger and both
		// balances honest.
		expect((await api.financeExpenses(workspace.id, { from: '2026-11-30' })).expenses).toHaveLength(
			0
		);
		expect((await api.financeExpenses(workspace.id, { to: '2026-11-28' })).expenses).toHaveLength(
			0
		);
		expect((await api.financeExpenses(workspace.id, { from: '2026-11-29' })).expenses).toHaveLength(
			1
		);
		const wallet = await api.financeAccountCreate(workspace.id, {
			name: 'Wallet',
			type: 'cash',
			openingBalanceMinor: 500
		});
		const moved = await api.financeExpenseUpdate(
			result.expense.id,
			{
				accountId: wallet.id,
				items: [{ categoryId: household.id, name: 'Soap', quantity: 1, unitPriceMinor: 50 }]
			},
			result.expense.version
		);
		expect(moved).toMatchObject({ itemCount: 1, totalMinor: 50 });
		account = (await api.financeAccounts(workspace.id)).find((a) => a.id === bank.id)!;
		let walletRow = (await api.financeAccounts(workspace.id)).find((a) => a.id === wallet.id)!;
		expect(account.balanceMinor).toBe(1000);
		expect(walletRow.balanceMinor).toBe(450);
		await api.financeExpenseDelete(result.expense.id, moved.version);
		account = (await api.financeAccounts(workspace.id)).find((a) => a.id === bank.id)!;
		walletRow = (await api.financeAccounts(workspace.id)).find((a) => a.id === wallet.id)!;
		expect(account.balanceMinor).toBe(1000);
		expect(walletRow.balanceMinor).toBe(500);
		expect((await api.financeExpenses(workspace.id)).expenses).toHaveLength(0);
	});

	it('contribution twin: plan funding, confirm and overview', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const familyPlan = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const operating = await api.financeAccountCreate(family.id, {
			name: 'Family operating',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: familyPlan.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: today
		});
		expect(link).toMatchObject({ status: 'active', amountMinor: 100_000, mode: 'transfer' });
		const page = await api.financeContributions(personal.id, { planId: plan.id });
		const due = page.contributions.find((row) => row.dueOn === today);
		expect(due).toMatchObject({ status: 'planned', amountMinor: 100_000 });
		const confirmed = await api.financeContributionConfirm(due!.id);
		expect(confirmed).toMatchObject({ status: 'confirmed' });
		const accounts = await api.financeAccounts(personal.id);
		expect(accounts.find((row) => row.id === bank.id)!.balanceMinor).toBe(900_000);
		const familyAccounts = await api.financeAccounts(family.id);
		expect(familyAccounts.find((row) => row.id === savings.id)!.balanceMinor).toBe(100_000);
		const sourceBudget = await api.financeBudget(due!.sourcePeriodId);
		expect(sourceBudget.plannedSavingsMinor).toBe(100_000);
		expect(due!.targetPeriodId).toBeTruthy();
		const targetBudget = await api.financeBudget(due!.targetPeriodId!);
		expect(targetBudget.fundedMinor).toBe(100_000);
		expect(targetBudget.savingsExpectedMinor).toBe(100_000);
		const overview = await api.financeOverview(family.id);
		expect(overview.plans.find((row) => row.planId === familyPlan.id)).toMatchObject({
			fundedMinor: 100_000,
			expectedMinor: 100_000
		});
		const familyPage = await api.financeContributions(family.id, { planId: familyPlan.id });
		expect(familyPage.contributions.some((row) => row.id === confirmed.id)).toBe(true);
		// Workspace contribution: expected vs actual on the target overview.
		const workspaceLink = await api.financeLinkCreate(plan.id, {
			purpose: 'workspace_contribution',
			targetWorkspaceId: family.id,
			sourceAccountId: bank.id,
			targetAccountId: operating.id,
			amountMinor: 20_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: today
		});
		const incoming = await api.financeContributions(family.id, { linkId: workspaceLink.id });
		expect(incoming.contributions).toHaveLength(1);
		await api.financeContributionConfirm(incoming.contributions[0].id);
		const afterWorkspace = await api.financeOverview(family.id);
		expect(afterWorkspace).toMatchObject({
			expectedMinor: 20_000,
			actualMinor: 20_000,
			activeLinks: 1
		});
		// Anonymous hides the contributor from a target-only member.
		await api.createUser('bob', ['finance:read', 'finance:contribution.read']);
		const bob = api.as('bob');
		const invite = await api.financeInviteCreate(family.id, 'bob', 'member');
		await bob.financeInviteAccept(invite.id);
		const anonymousLink = await api.financeLinkCreate(plan.id, {
			purpose: 'workspace_contribution',
			targetWorkspaceId: family.id,
			sourceAccountId: bank.id,
			targetAccountId: operating.id,
			amountMinor: 10_000,
			cadence: 'one_off',
			mode: 'transfer',
			startsOn: today,
			anonymous: true
		});
		const bobPage = await bob.financeContributions(family.id, { linkId: anonymousLink.id });
		expect(bobPage.contributions[0]).toMatchObject({ anonymous: true, createdBy: null });
		const alicePage = await api.financeContributions(family.id, { linkId: anonymousLink.id });
		expect(alicePage.contributions[0].createdBy).toBeTruthy();
	});

	it('budget twin: planned savings allocate and skip releases the reservation', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Personal' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(workspace.id, {
			name: 'Savings goal',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(workspace.id, {
			name: 'Savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: today
		});
		const current = (await api.financePeriods(plan.id)).find(
			(row) => row.startsOn <= today && row.endsOn >= today
		)!;
		const category = await api.financeCategoryCreate(plan.id, { name: 'Living', recurring: true });
		await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: category.id,
			amountMinor: 200_000
		});
		await api.financePlannedIncomeUpdate(current.id, 1_000_000, current.version);
		// TECH_SPEC §5.8: allocated = lines + planned savings.
		expect(await api.financeBudget(current.id)).toMatchObject({
			plannedIncomeMinor: 1_000_000,
			plannedSavingsMinor: 100_000,
			allocatedMinor: 300_000,
			unallocatedMinor: 700_000
		});
		const due = (
			await api.financeContributions(workspace.id, { linkId: link.id })
		).contributions.find((row) => row.dueOn === today)!;
		await api.financeContributionSkip(due.id);
		// Skip releases the reservation; confirmed rows are the only ones left.
		expect(await api.financeBudget(current.id)).toMatchObject({
			plannedSavingsMinor: 0,
			allocatedMinor: 200_000,
			unallocatedMinor: 800_000
		});
	});

	it('contribution pagination: keyset cursor pages each row exactly once', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Personal' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(workspace.id, {
			name: 'Savings goal',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(workspace.id, {
			name: 'Savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 50_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: monthStart(-2)
		});
		// A one-off row shares dueOn with the monthly row: the (dueOn, id)
		// tie-breaker must still page each row exactly once.
		await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 25_000,
			cadence: 'one_off',
			mode: 'transfer',
			startsOn: monthStart(0)
		});
		const all = await api.financeContributions(workspace.id, { planId: plan.id, limit: 200 });
		expect(all.contributions).toHaveLength(4);
		expect(all.nextCursor).toBe('');
		const seen: string[] = [];
		let cursor = '';
		let pages = 0;
		do {
			const page = await api.financeContributions(workspace.id, {
				planId: plan.id,
				limit: 1,
				cursor: cursor || undefined
			});
			pages++;
			expect(page.contributions.length).toBeLessThanOrEqual(1);
			seen.push(...page.contributions.map((row) => row.id));
			cursor = page.nextCursor;
		} while (cursor && pages < 10);
		expect(pages).toBe(4);
		expect(seen).toEqual(all.contributions.map((row) => row.id));
		expect(new Set(seen).size).toBe(seen.length);
		await expect(
			api.financeContributions(workspace.id, { planId: plan.id, limit: 1, cursor: 'not-a-cursor' })
		).rejects.toMatchObject({ status: 400 });
	});

	it('link lifecycle: pause/unlink cancel only future planned rows, confirmed history stays', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'weekly',
			mode: 'transfer',
			startsOn: dayKey(-21)
		});
		// Generate the next envelope so future planned rows exist.
		await api.financeEnsurePeriods(plan.id, dayKey(40));
		const refreshed = await api.financeLinkUpdate(link.id, {}, link.version);
		const all = await api.financeContributions(personal.id, { linkId: link.id, limit: 200 });
		const future = all.contributions.filter((row) => row.dueOn > today);
		const past = all.contributions.filter((row) => row.dueOn < today);
		expect(future.length).toBeGreaterThan(0);
		expect(past.length).toBeGreaterThan(0);
		const confirmed = await api.financeContributionConfirm(past[0].id);
		const paused = await api.financeLinkUpdate(link.id, { status: 'paused' }, refreshed.version);
		expect(paused.status).toBe('paused');
		const afterPause = await api.financeContributions(personal.id, { linkId: link.id, limit: 200 });
		expect(afterPause.contributions.some((row) => row.dueOn > today)).toBe(false);
		expect(afterPause.contributions.some((row) => row.id === confirmed.id)).toBe(true);
		expect(afterPause.contributions.some((row) => row.dueOn < today)).toBe(true);
		expect(afterPause.contributions.find((row) => row.id === confirmed.id)!.linkStatus).toBe(
			'paused'
		);
		const resumed = await api.financeLinkUpdate(link.id, { status: 'active' }, paused.version);
		const afterResume = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(afterResume.contributions.filter((row) => row.dueOn > today).length).toBe(future.length);
		await api.financeLinkUnlink(resumed.id);
		const afterUnlink = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(afterUnlink.contributions.some((row) => row.dueOn > today)).toBe(false);
		expect(afterUnlink.contributions.some((row) => row.id === confirmed.id)).toBe(true);
		expect(afterUnlink.contributions.every((row) => row.linkStatus === 'unlinked')).toBe(true);
		const progress = (await api.financeOverview(family.id)).plans.find(
			(row) => row.planId === target.id
		)!;
		const retained = afterUnlink.contributions.filter((row) => row.status !== 'skipped');
		expect(progress).toMatchObject({
			fundedMinor: confirmed.amountMinor,
			expectedMinor: retained.length * confirmed.amountMinor
		});
	});

	it('contribution twin: past-due rows stay confirmable after pause and unlink', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'weekly',
			mode: 'transfer',
			startsOn: dayKey(-28)
		});
		await api.financeEnsurePeriods(plan.id, dayKey(40));
		const before = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(before.contributions.some((row) => row.dueOn > today)).toBe(true);
		const past = before.contributions.filter(
			(row) => row.status === 'planned' && row.dueOn <= today
		);
		expect(past.length).toBeGreaterThanOrEqual(2);

		const paused = await api.financeLinkUpdate(link.id, { status: 'paused' }, link.version);
		const afterPause = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(afterPause.contributions.some((row) => row.dueOn > today)).toBe(false);
		const first = await api.financeContributionConfirm(past[0].id);
		expect(first).toMatchObject({ status: 'confirmed', linkStatus: 'paused' });

		const resumed = await api.financeLinkUpdate(link.id, { status: 'active' }, paused.version);
		const resumedRows = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		const second = resumedRows.contributions.find(
			(row) => row.status === 'planned' && row.dueOn <= today
		);
		expect(second).toBeTruthy();
		await api.financeLinkUnlink(resumed.id);
		const afterUnlink = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(afterUnlink.contributions.find((row) => row.id === second!.id)?.linkStatus).toBe(
			'unlinked'
		);
		const confirmed = await api.financeContributionConfirm(second!.id);
		expect(confirmed).toMatchObject({ status: 'confirmed', linkStatus: 'unlinked' });
	});

	it('contribution twin: lost target access pauses planned links and keeps past-due rows', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'weekly',
			mode: 'transfer',
			startsOn: dayKey(-28)
		});
		await api.financeEnsurePeriods(plan.id, dayKey(40));
		const before = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(before.contributions.some((row) => row.dueOn > today)).toBe(true);
		const past = before.contributions.filter(
			(row) => row.status === 'planned' && row.dueOn <= today
		);
		expect(past.length).toBeGreaterThanOrEqual(2);
		const settled = await api.financeContributionConfirm(past[0].id);

		await api.createUser('bob', ['finance:workspace.manage']);
		const bob = api.as('bob');
		const invite = await api.financeInviteCreate(family.id, 'bob', 'admin');
		await bob.financeInviteAccept(invite.id);
		await bob.financeMemberRemove(family.id, 'twin-admin');

		// A settled row only answers 404: a stale member must not pause history.
		await expect(api.financeContributionConfirm(settled.id)).rejects.toMatchObject({
			status: 404
		});
		let links = await api.financeLinks(plan.id);
		expect(links.find((row) => row.id === link.id)).toMatchObject({
			status: 'active',
			version: link.version
		});

		// A still-planned row on the active link pauses it; future planned rows
		// are deleted and every surviving row reflects the new link status.
		await expect(api.financeContributionConfirm(past[1].id)).rejects.toMatchObject({
			status: 404
		});
		links = await api.financeLinks(plan.id);
		expect(links.find((row) => row.id === link.id)).toMatchObject({
			status: 'paused',
			version: link.version + 1
		});
		const after = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(after.contributions.some((row) => row.dueOn > today)).toBe(false);
		expect(after.contributions.every((row) => row.linkStatus === 'paused')).toBe(true);
		expect(after.contributions.some((row) => row.id === settled.id)).toBe(true);
		expect(after.contributions.some((row) => row.id === past[1].id)).toBe(true);
	});

	it('contribution twin: target periods backfill when the target plan is ensured', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: today
		});
		const through = dayKey(70);
		await api.financeEnsurePeriods(plan.id, through);
		const before = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(before.contributions.length).toBeGreaterThan(2);
		expect(before.contributions.some((row) => row.targetPeriodId === null)).toBe(true);

		await api.financeEnsurePeriods(target.id, through);
		const after = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(after.contributions.every((row) => row.targetPeriodId !== null)).toBe(true);
		const periods = await api.financePeriods(target.id);
		for (const row of after.contributions) {
			const period = periods.find((candidate) => candidate.id === row.targetPeriodId);
			expect(period).toBeTruthy();
			expect(period!.startsOn <= row.dueOn && period!.endsOn >= row.dueOn).toBe(true);
		}
	});

	it('contribution twin: resume ensures missing periods before generating rows', async () => {
		const { api, advance, now } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const target = await api.financePlanCreate(personal.id, {
			name: 'Savings goal',
			scheduleType: 'fixed',
			startsOn: monthStart(-1),
			endsOn: dayKey(400)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(personal.id, {
			name: 'Savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 50_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: todayInJakarta()
		});
		const paused = await api.financeLinkUpdate(link.id, { status: 'paused' }, link.version);
		expect(await api.financePeriods(plan.id)).toHaveLength(1);

		advance(70 * 86_400_000);
		const laterToday = dayKey(0, now());
		expect(await api.financePeriods(plan.id)).toHaveLength(1);
		await api.financeLinkUpdate(link.id, { status: 'active' }, paused.version);

		const periods = await api.financePeriods(plan.id);
		expect(periods.length).toBeGreaterThan(1);
		expect(periods.some((row) => row.startsOn <= laterToday && row.endsOn >= laterToday)).toBe(
			true
		);
		const rows = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(rows.contributions.length).toBeGreaterThan(1);
		expect(rows.contributions.some((row) => row.dueOn > laterToday)).toBe(true);
	});

	it('contribution twin: archiving a target plan pauses links and rejects new ones', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'weekly',
			mode: 'transfer',
			startsOn: dayKey(-28)
		});
		await api.financeEnsurePeriods(plan.id, dayKey(40));
		const before = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(before.contributions.some((row) => row.dueOn > today)).toBe(true);

		await api.financePlanArchive(target.id);
		const links = await api.financeLinks(plan.id);
		expect(links.find((row) => row.id === link.id)).toMatchObject({
			status: 'paused',
			version: link.version + 1
		});
		const after = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(after.contributions.some((row) => row.dueOn > today)).toBe(false);
		expect(after.contributions.every((row) => row.linkStatus === 'paused')).toBe(true);

		await expect(
			api.financeLinkCreate(plan.id, {
				purpose: 'plan_funding',
				targetPlanId: target.id,
				sourceAccountId: bank.id,
				targetAccountId: savings.id,
				amountMinor: 100_000,
				cadence: 'monthly',
				mode: 'transfer',
				startsOn: today
			})
		).rejects.toMatchObject({ status: 404 });
	});

	it('contribution twin: archived target plan refuses past-due settlement', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'weekly',
			mode: 'transfer',
			startsOn: dayKey(-28)
		});
		await api.financeEnsurePeriods(plan.id, dayKey(40));
		const before = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		const past = before.contributions.filter(
			(row) => row.status === 'planned' && row.dueOn <= today
		);
		expect(past.length).toBeGreaterThan(0);

		await api.financePlanArchive(target.id);
		const archivedLink = (await api.financeLinks(plan.id)).find((row) => row.id === link.id)!;
		expect(archivedLink.status).toBe('paused');

		await expect(api.financeContributionConfirm(past[0].id)).rejects.toMatchObject({
			status: 409,
			message: 'the target plan is archived'
		});
		const after = await api.financeContributions(personal.id, {
			linkId: link.id,
			limit: 200
		});
		expect(after.contributions.find((row) => row.id === past[0].id)).toMatchObject({
			status: 'planned'
		});
		expect((await api.financeLinks(plan.id)).find((row) => row.id === link.id)).toMatchObject({
			status: 'paused',
			version: archivedLink.version
		});
		const personalAccounts = await api.financeAccounts(personal.id);
		const familyAccounts = await api.financeAccounts(family.id);
		expect(personalAccounts.find((row) => row.id === bank.id)!.balanceMinor).toBe(1_000_000);
		expect(familyAccounts.find((row) => row.id === savings.id)!.balanceMinor).toBe(0);
		expect((await api.financeLedger(personal.id, { kind: 'transfer' })).entries).toHaveLength(0);
	});

	it('contribution twin: reactivating a link after target-plan archive is rejected', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: todayInJakarta()
		});
		await api.financePlanArchive(target.id);
		const paused = (await api.financeLinks(plan.id)).find((row) => row.id === link.id)!;
		expect(paused.status).toBe('paused');

		await expect(
			api.financeLinkUpdate(link.id, { status: 'active' }, paused.version)
		).rejects.toMatchObject({
			status: 409,
			message: "the link's plan or workspace is archived"
		});
		expect((await api.financeLinks(plan.id)).find((row) => row.id === link.id)).toMatchObject({
			status: 'paused',
			version: paused.version
		});
	});

	it('overview keeps confirmed plan-funding history after unlink', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const target = await api.financePlanCreate(family.id, {
			name: 'Family Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(family.id, {
			name: 'Family savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 75_000,
			cadence: 'one_off',
			mode: 'transfer',
			startsOn: today
		});
		const due = (await api.financeContributions(personal.id, { linkId: link.id })).contributions[0];
		await api.financeContributionConfirm(due.id);
		const before = (await api.financeOverview(family.id)).plans.find(
			(row) => row.planId === target.id
		)!;
		expect(before).toMatchObject({ fundedMinor: 75_000, expectedMinor: 75_000 });
		await api.financeLinkUnlink(link.id);
		const after = (await api.financeOverview(family.id)).plans.find(
			(row) => row.planId === target.id
		)!;
		// The link is gone, but confirmed history still counts.
		expect(after).toMatchObject({ fundedMinor: 75_000, expectedMinor: 75_000 });
	});

	it('link update: amount is CAS-guarded and rewrites planned rows', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Personal' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-1)
		});
		const target = await api.financePlanCreate(workspace.id, {
			name: 'Savings goal',
			scheduleType: 'fixed',
			startsOn: monthStart(-3),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(workspace.id, {
			name: 'Savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 100_000,
			cadence: 'monthly',
			mode: 'transfer',
			startsOn: todayInJakarta()
		});
		await expect(api.financeLinkUpdate(link.id, { amountMinor: 150_000 })).rejects.toMatchObject({
			status: 428
		});
		const updated = await api.financeLinkUpdate(link.id, { amountMinor: 150_000 }, link.version);
		expect(updated).toMatchObject({ amountMinor: 150_000, version: link.version + 1 });
		await expect(
			api.financeLinkUpdate(link.id, { amountMinor: 200_000 }, link.version)
		).rejects.toMatchObject({ status: 409, details: { currentVersion: updated.version } });
		const rows = await api.financeContributions(workspace.id, { linkId: link.id });
		expect(rows.contributions.every((row) => row.amountMinor === 150_000)).toBe(true);
		await expect(
			api.financeLinkUpdate(link.id, { amountMinor: 0 }, updated.version)
		).rejects.toMatchObject({ status: 400 });
	});

	it('link create validation: source/target plan windows and asset accounts', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Personal' });
		const source = await api.financePlanCreate(workspace.id, {
			name: 'Source year',
			scheduleType: 'fixed',
			startsOn: dayKey(-60),
			endsOn: dayKey(60)
		});
		const ended = await api.financePlanCreate(workspace.id, {
			name: 'Ended target',
			scheduleType: 'fixed',
			startsOn: dayKey(-60),
			endsOn: dayKey(-1)
		});
		const target = await api.financePlanCreate(workspace.id, {
			name: 'Open target',
			scheduleType: 'fixed',
			startsOn: dayKey(-60),
			endsOn: dayKey(365)
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const savings = await api.financeAccountCreate(workspace.id, {
			name: 'Savings',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const card = await api.financeAccountCreate(workspace.id, {
			name: 'Card',
			type: 'credit_card',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		const base = {
			purpose: 'plan_funding' as const,
			sourceAccountId: bank.id,
			targetAccountId: savings.id,
			amountMinor: 10_000,
			cadence: 'monthly' as const,
			mode: 'transfer' as const,
			startsOn: today
		};
		await expect(
			api.financeLinkCreate(source.id, { ...base, targetPlanId: ended.id })
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financeLinkCreate(source.id, {
				...base,
				targetPlanId: target.id,
				startsOn: dayKey(-61)
			})
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financeLinkCreate(source.id, {
				...base,
				targetPlanId: target.id,
				startsOn: dayKey(61)
			})
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financeLinkCreate(source.id, { ...base, targetPlanId: target.id, endsOn: dayKey(-1) })
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financeLinkCreate(source.id, { ...base, targetPlanId: target.id, startsOn: 'not-a-date' })
		).rejects.toMatchObject({ status: 400 });
		await expect(api.financeLinkCreate(source.id, { ...base })).rejects.toMatchObject({
			status: 400
		});
		await expect(
			api.financeLinkCreate(source.id, {
				...base,
				targetPlanId: 'twin-fin-plan-missing'
			})
		).rejects.toMatchObject({ status: 404 });
		await expect(
			api.financeLinkCreate(source.id, {
				...base,
				targetPlanId: target.id,
				sourceAccountId: card.id
			})
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financeLinkCreate(source.id, {
				...base,
				targetPlanId: target.id,
				targetAccountId: undefined
			})
		).rejects.toMatchObject({ status: 400 });
		const valid = await api.financeLinkCreate(source.id, { ...base, targetPlanId: target.id });
		expect(valid).toMatchObject({ status: 'active', targetPlanId: target.id });
	});

	it('workspace contribution: anonymous target view and ledger identity', async () => {
		const { api } = twin();
		const personal = await api.financeWorkspaceCreate({ name: 'Personal' });
		const family = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(personal.id, {
			name: 'Personal Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		const bank = await api.financeAccountCreate(personal.id, {
			name: 'Personal bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const operating = await api.financeAccountCreate(family.id, {
			name: 'Family operating',
			type: 'bank',
			openingBalanceMinor: 0
		});
		const today = todayInJakarta();
		await expect(
			api.financeLinkCreate(plan.id, {
				purpose: 'workspace_contribution',
				targetWorkspaceId: family.id,
				sourceAccountId: bank.id,
				targetAccountId: operating.id,
				amountMinor: 30_000,
				cadence: 'one_off',
				mode: 'envelope',
				startsOn: today
			})
		).rejects.toMatchObject({ status: 400 });
		const link = await api.financeLinkCreate(plan.id, {
			purpose: 'workspace_contribution',
			targetWorkspaceId: family.id,
			sourceAccountId: bank.id,
			targetAccountId: operating.id,
			amountMinor: 30_000,
			cadence: 'one_off',
			mode: 'transfer',
			startsOn: today,
			anonymous: true
		});
		await api.createUser('bob', ['finance:read', 'finance:contribution.read']);
		const bob = api.as('bob');
		const invite = await api.financeInviteCreate(family.id, 'bob', 'member');
		await bob.financeInviteAccept(invite.id);
		const sourceView = (await api.financeContributions(personal.id, { linkId: link.id }))
			.contributions[0];
		expect(sourceView.createdBy).toBeTruthy();
		const targetView = (await bob.financeContributions(family.id, { linkId: link.id }))
			.contributions[0];
		expect(targetView).toMatchObject({ anonymous: true, createdBy: null });
		const confirmed = await api.financeContributionConfirm(targetView.id);
		expect(confirmed.status).toBe('confirmed');
		const sourceEntry = (await api.financeLedger(personal.id, { kind: 'transfer' })).entries.find(
			(row) => row.contributionId === confirmed.id
		)!;
		const targetEntry = (await api.financeLedger(family.id, { kind: 'transfer' })).entries.find(
			(row) => row.contributionId === confirmed.id
		)!;
		expect(sourceEntry.createdBy).toBeTruthy();
		expect(targetEntry.createdBy).toBeNull();
		expect(sourceEntry.amountMinor).toBe(-30_000);
		expect(targetEntry.amountMinor).toBe(30_000);
		const accounts = await api.financeAccounts(personal.id);
		expect(accounts.find((row) => row.id === bank.id)!.balanceMinor).toBe(970_000);
		const familyAccounts = await api.financeAccounts(family.id);
		expect(familyAccounts.find((row) => row.id === operating.id)!.balanceMinor).toBe(30_000);
		const overview = await api.financeOverview(family.id);
		expect(overview).toMatchObject({ expectedMinor: 30_000, actualMinor: 30_000, activeLinks: 1 });
	});

	it('analysis twin: accrual, cash/debt and workspace rollup', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const target = await api.financePlanCreate(workspace.id, {
			name: 'Vacation',
			scheduleType: 'fixed',
			startsOn: monthStart(0),
			endsOn: dayKey(365)
		});
		const groceries = await api.financeCategoryCreate(plan.id, {
			name: 'Groceries',
			recurring: true
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		await api.financeAccountCreate(workspace.id, {
			name: 'Card',
			type: 'credit_card',
			openingBalanceMinor: -100_000
		});
		const loan = await api.financeAccountCreate(workspace.id, {
			name: 'Loan',
			type: 'loan',
			openingBalanceMinor: -600_000,
			interestRateBps: 1200
		});
		const periods = await api.financePeriods(plan.id);
		const current = periods.find((row) => row.status === 'current')!;
		await api.financePlannedIncomeUpdate(current.id, 1_000_000, current.version);
		await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: groceries.id,
			amountMinor: 400_000
		});
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: loan.id,
			amountMinor: 50_000
		});
		const today = todayInJakarta();
		await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Market',
			occurredOn: today,
			items: [{ categoryId: groceries.id, name: 'Food', quantity: 1, unitPriceMinor: 250_000 }]
		});
		await api.financeIncomeCreate(workspace.id, {
			accountId: bank.id,
			amountMinor: 200_000,
			occurredOn: today,
			clientId: 'aaaaaaaa-0000-0000-0000-000000000070'
		});
		await api.financeLinkCreate(plan.id, {
			purpose: 'plan_funding',
			targetPlanId: target.id,
			amountMinor: 100_000,
			cadence: 'one_off',
			mode: 'envelope',
			startsOn: today
		});
		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		expect(analysis.accrual).toMatchObject({
			expenseBudgetMinor: 400_000,
			spentMinor: 250_000,
			budgetRemainingMinor: 150_000,
			plannedSavingsMinor: 100_000,
			allocatedMinor: 550_000,
			unallocatedMinor: 450_000,
			debtCommitmentsMinor: 50_000
		});
		expect(analysis.cash).toMatchObject({
			cashAvailableMinor: 950_000,
			cardDueMinor: 100_000,
			loanDueMinor: 50_000,
			debtDueMinor: 150_000,
			cashAfterDebtMinor: 800_000
		});
		expect(analysis.income).toMatchObject({ earnedMinor: 200_000, memberContributionsMinor: 0 });
		expect(analysis.categories[0]).toMatchObject({
			categoryId: groceries.id,
			budgetMinor: 400_000,
			spentMinor: 250_000,
			remainingMinor: 150_000
		});
		expect(analysis.loans[0]).toMatchObject({ outstandingMinor: 600_000, paymentMinor: 50_000 });
		expect(analysis.loans[0].schedule[0].interestMinor).toBe(6_000);
		const workspaceAnalysis = await api.financeWorkspaceAnalysis(workspace.id);
		expect(workspaceAnalysis).toMatchObject({
			cash: { cashAvailableMinor: 950_000, cashAfterDebtMinor: 800_000 },
			income: { earnedMinor: 200_000, memberContributionsMinor: 0 }
		});
		expect(workspaceAnalysis.plans.find((row) => row.planId === plan.id)).toMatchObject({
			spentMinor: 250_000,
			budgetRemainingMinor: 150_000
		});
	});

	it('analysis twin: debt-line presence — zero pays nothing, absent pays the outstanding', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const other = await api.financePlanCreate(workspace.id, {
			name: 'Side Plan',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const zeroLoan = await api.financeAccountCreate(workspace.id, {
			name: 'Zeroed Loan',
			type: 'loan',
			openingBalanceMinor: -500_000,
			interestRateBps: 1200
		});
		const absentLoan = await api.financeAccountCreate(workspace.id, {
			name: 'Absent Loan',
			type: 'loan',
			openingBalanceMinor: -700_000,
			interestRateBps: 1200
		});
		const untouchedLoan = await api.financeAccountCreate(workspace.id, {
			name: 'Untouched Loan',
			type: 'loan',
			openingBalanceMinor: -100_000,
			interestRateBps: 1200
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		const otherCurrent = (await api.financePeriods(other.id)).find(
			(row) => row.status === 'current'
		)!;
		// PRESENT zero = pay nothing this period.
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: zeroLoan.id,
			amountMinor: 0
		});
		// The other plan's current period contributes real payments.
		await api.financeBudgetLineCreate(otherCurrent.id, {
			kind: 'debt_payment',
			accountId: zeroLoan.id,
			amountMinor: 30_000
		});
		await api.financeBudgetLineCreate(otherCurrent.id, {
			kind: 'debt_payment',
			accountId: absentLoan.id,
			amountMinor: 20_000
		});

		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		const zero = analysis.loans.find((row) => row.accountId === zeroLoan.id)!;
		expect(zero).toMatchObject({
			paymentMinor: 0,
			monthsRemaining: null,
			truncated: false,
			schedule: []
		});
		// ABSENT = the whole outstanding balance is due.
		const absent = analysis.loans.find((row) => row.accountId === absentLoan.id)!;
		expect(absent.paymentMinor).toBe(700_000);
		expect(absent.schedule.length).toBeGreaterThan(0);
		expect(absent.truncated).toBe(false);
		const untouched = analysis.loans.find((row) => row.accountId === untouchedLoan.id)!;
		expect(untouched.paymentMinor).toBe(100_000);
		expect(analysis.cash.loanDueMinor).toBe(800_000); // 0 + 700k + 100k

		const otherAnalysis = await api.financePlanAnalysis(other.id, otherCurrent.id);
		expect(otherAnalysis.cash.loanDueMinor).toBe(150_000); // 30k + 20k + 100k
		const rollup = await api.financeWorkspaceAnalysis(workspace.id);
		// Current-period debt lines SUM across plans; untouched stays absent.
		expect(rollup.cash.loanDueMinor).toBe(150_000); // (0+30k) + 20k + 100k
		expect(rollup.plans.find((row) => row.planId === other.id)).toMatchObject({
			debtCommitmentsMinor: 50_000,
			plannedSavingsMinor: 0,
			allocatedMinor: 50_000
		});
	});

	it('analysis twin: future/ended plans keep rollup rows but add no current-month debt', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const future = await api.financePlanCreate(workspace.id, {
			name: 'Next Month',
			scheduleType: 'fixed',
			startsOn: dayKey(5),
			endsOn: dayKey(10)
		});
		const ended = await api.financePlanCreate(workspace.id, {
			name: 'Last Month',
			scheduleType: 'fixed',
			startsOn: dayKey(-10),
			endsOn: dayKey(-5)
		});
		const loan = await api.financeAccountCreate(workspace.id, {
			name: 'Shared Loan',
			type: 'loan',
			openingBalanceMinor: -300_000,
			interestRateBps: 1200
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		const [futurePeriod] = await api.financePeriods(future.id);
		const [endedPeriod] = await api.financePeriods(ended.id);
		expect(futurePeriod.status).toBe('upcoming');
		expect(endedPeriod.status).toBe('past');
		// The SAME loan carries a line in each plan: only the CURRENT period's
		// line may resolve this month's due. A latest-period fallback would
		// add 100k + 50k here.
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: loan.id,
			amountMinor: 120_000
		});
		await api.financeBudgetLineCreate(futurePeriod.id, {
			kind: 'debt_payment',
			accountId: loan.id,
			amountMinor: 100_000
		});
		await api.financeBudgetLineCreate(endedPeriod.id, {
			kind: 'debt_payment',
			accountId: loan.id,
			amountMinor: 50_000
		});

		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		expect(analysis.cash.loanDueMinor).toBe(120_000);
		const rollup = await api.financeWorkspaceAnalysis(workspace.id);
		expect(rollup.cash.loanDueMinor).toBe(120_000);
		const futureRow = rollup.plans.find((row) => row.planId === future.id)!;
		expect(futureRow).toMatchObject({
			periodId: futurePeriod.id,
			periodStartsOn: futurePeriod.startsOn,
			periodEndsOn: futurePeriod.endsOn,
			debtCommitmentsMinor: 100_000
		});
		const endedRow = rollup.plans.find((row) => row.planId === ended.id)!;
		expect(endedRow).toMatchObject({
			periodId: endedPeriod.id,
			periodStartsOn: endedPeriod.startsOn,
			periodEndsOn: endedPeriod.endsOn,
			debtCommitmentsMinor: 50_000
		});
	});

	it('analysis twin: a present payment caps at the outstanding balance', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const capped = await api.financeAccountCreate(workspace.id, {
			name: 'Capped Loan',
			type: 'loan',
			openingBalanceMinor: -500_000,
			interestRateBps: 1200
		});
		// Positive balance: the loan is overpaid, so no outstanding debt remains.
		const overpaid = await api.financeAccountCreate(workspace.id, {
			name: 'Overpaid Loan',
			type: 'loan',
			openingBalanceMinor: 100_000,
			interestRateBps: 1200
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: capped.id,
			amountMinor: 600_000
		});
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: overpaid.id,
			amountMinor: 50_000
		});

		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		const cappedRow = analysis.loans.find((row) => row.accountId === capped.id)!;
		expect(cappedRow).toMatchObject({
			outstandingMinor: 500_000,
			paymentMinor: 500_000,
			truncated: false
		});
		expect(cappedRow.schedule[cappedRow.schedule.length - 1].closingMinor).toBe(0);
		const overpaidRow = analysis.loans.find((row) => row.accountId === overpaid.id)!;
		expect(overpaidRow).toMatchObject({
			outstandingMinor: -100_000,
			paymentMinor: 0,
			monthsRemaining: null,
			truncated: false,
			schedule: []
		});
		expect(analysis.cash.loanDueMinor).toBe(500_000);
		const rollup = await api.financeWorkspaceAnalysis(workspace.id);
		expect(rollup.cash.loanDueMinor).toBe(500_000);
	});

	it('analysis twin: an absent line on an overpaid loan resolves to 0', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		await api.financeAccountCreate(workspace.id, {
			name: 'Main Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		// Positive balance: the loan is overpaid, so outstanding is negative.
		const overpaid = await api.financeAccountCreate(workspace.id, {
			name: 'Overpaid Loan',
			type: 'loan',
			openingBalanceMinor: 100_000,
			interestRateBps: 1200
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		// NO debt_payment line: the ABSENT-line fallback is the (negative)
		// outstanding balance, which must still resolve to a 0 payment.
		const budget = await api.financeBudget(current.id);
		expect(budget.lines.filter((line) => line.accountId === overpaid.id)).toHaveLength(0);

		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		expect(analysis.loans).toHaveLength(1);
		expect(analysis.loans[0]).toMatchObject({
			accountId: overpaid.id,
			outstandingMinor: -100_000,
			paymentMinor: 0,
			monthsRemaining: null,
			truncated: false,
			schedule: []
		});
		// cashAfterDebt is not inflated by a negative payment.
		expect(analysis.cash).toMatchObject({
			cashAvailableMinor: 1_000_000,
			loanDueMinor: 0,
			debtDueMinor: 0,
			cashAfterDebtMinor: 1_000_000
		});

		const rollup = await api.financeWorkspaceAnalysis(workspace.id);
		expect(rollup.cash).toMatchObject({
			cashAvailableMinor: 1_000_000,
			loanDueMinor: 0,
			debtDueMinor: 0,
			cashAfterDebtMinor: 1_000_000
		});
	});

	it('analysis twin: interest-only payment is one negative-amortization row', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const underwater = await api.financeAccountCreate(workspace.id, {
			name: 'Underwater',
			type: 'loan',
			openingBalanceMinor: -1_000_000,
			interestRateBps: 1200
		});
		const interestOnly = await api.financeAccountCreate(workspace.id, {
			name: 'Interest Only',
			type: 'loan',
			openingBalanceMinor: -800_000,
			interestRateBps: 1200
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: underwater.id,
			amountMinor: 5_000 // monthly interest is 10_000
		});
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: interestOnly.id,
			amountMinor: 8_000 // exactly the monthly interest
		});
		const analysis = await api.financePlanAnalysis(plan.id, current.id);

		const negative = analysis.loans.find((row) => row.accountId === underwater.id)!;
		expect(negative.schedule).toHaveLength(1);
		expect(negative.schedule[0]).toEqual({
			number: 1,
			openingMinor: 1_000_000,
			paymentMinor: 5_000,
			principalMinor: -5_000,
			interestMinor: 10_000,
			closingMinor: 1_005_000
		});
		expect(negative.monthsRemaining).toBeNull();
		expect(negative.truncated).toBe(false);

		const flat = analysis.loans.find((row) => row.accountId === interestOnly.id)!;
		expect(flat.schedule).toHaveLength(1);
		expect(flat.schedule[0]).toMatchObject({
			principalMinor: 0,
			interestMinor: 8_000,
			closingMinor: 800_000
		});
		expect(flat.monthsRemaining).toBeNull();
	});

	it('analysis twin: a schedule that outlives 600 rows is flagged truncated', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const loan = await api.financeAccountCreate(workspace.id, {
			name: 'Slow Loan',
			type: 'loan',
			openingBalanceMinor: -1_000_000,
			interestRateBps: 0
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		await api.financeBudgetLineCreate(current.id, {
			kind: 'debt_payment',
			accountId: loan.id,
			amountMinor: 100
		});
		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		const row = analysis.loans.find((item) => item.accountId === loan.id)!;
		expect(row.schedule).toHaveLength(600);
		expect(row.truncated).toBe(true);
		expect(row.monthsRemaining).toBeNull();
		expect(row.schedule[599].closingMinor).toBe(940_000);
	});

	it('analysis twin: spent sums item amounts and category rows reconcile', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const budgeted = await api.financeCategoryCreate(plan.id, { name: 'A Budgeted' });
		const unbudgeted = await api.financeCategoryCreate(plan.id, { name: 'B Unbudgeted' });
		const big = await api.financeCategoryCreate(plan.id, { name: 'C Big Spender' });
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const current = (await api.financePeriods(plan.id)).find((row) => row.status === 'current')!;
		await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: budgeted.id,
			amountMinor: 100_000
		});
		await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: big.id,
			amountMinor: 100_000
		});
		await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Mixed basket',
			occurredOn: todayInJakarta(),
			items: [
				{ categoryId: budgeted.id, name: 'A item', quantity: 2, unitPriceMinor: 10_000 },
				{ categoryId: big.id, name: 'C item', quantity: 1, unitPriceMinor: 60_000 },
				{ categoryId: unbudgeted.id, name: 'B item', quantity: 1, unitPriceMinor: 25_000 }
			]
		});
		const analysis = await api.financePlanAnalysis(plan.id, current.id);
		expect(analysis.accrual.spentMinor).toBe(105_000);
		expect(analysis.accrual.budgetRemainingMinor).toBe(95_000);
		expect(analysis.categories.map((row) => row.name)).toEqual([
			'C Big Spender',
			'A Budgeted',
			'B Unbudgeted'
		]);
		expect(analysis.categories.reduce((sum, row) => sum + row.spentMinor, 0)).toBe(105_000);
		expect(analysis.categories.find((row) => row.categoryId === unbudgeted.id)).toMatchObject({
			budgetMinor: 0,
			spentMinor: 25_000,
			remainingMinor: -25_000,
			unbudgeted: true
		});
	});

	it('analysis twin: the item sum wins over a divergent basket total', () => {
		const basket = {
			totalMinor: 999_999,
			items: [{ amountMinor: 10_000 }, { amountMinor: 60_000 }, { amountMinor: 25_000 }]
		};
		expect(financeExpenseItemSum(basket.items)).toBe(95_000);
		expect(financeExpenseItemSum(basket.items)).not.toBe(basket.totalMinor);
		expect(financeExpenseItemSum([])).toBe(0);
	});

	it('analysis twin: an explicit period wins over the current one', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(-2)
		});
		await api.financeEnsurePeriods(plan.id, todayInJakarta());
		const periods = await api.financePeriods(plan.id);
		const current = periods.find((row) => row.status === 'current')!;
		const earlier = periods[periods.indexOf(current) - 1];
		expect(earlier).toBeTruthy();
		const category = await api.financeCategoryCreate(plan.id, { name: 'Groceries' });
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		await api.financeBudgetLineCreate(earlier.id, {
			kind: 'expense',
			categoryId: category.id,
			amountMinor: 80_000
		});
		await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: category.id,
			amountMinor: 40_000
		});
		await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Earlier market',
			occurredOn: earlier.startsOn,
			items: [{ categoryId: category.id, name: 'Food', quantity: 1, unitPriceMinor: 30_000 }]
		});
		const explicit = await api.financePlanAnalysis(plan.id, earlier.id);
		expect(explicit.period.id).toBe(earlier.id);
		expect(explicit.accrual.expenseBudgetMinor).toBe(80_000);
		expect(explicit.accrual.spentMinor).toBe(30_000);
		const currentAnalysis = await api.financePlanAnalysis(plan.id, current.id);
		expect(currentAnalysis.period.id).toBe(current.id);
		expect(currentAnalysis.accrual.expenseBudgetMinor).toBe(40_000);
		expect(currentAnalysis.accrual.spentMinor).toBe(0);
		const implicit = await api.financePlanAnalysis(plan.id);
		expect(implicit.period.id).toBe(current.id);
	});

	it('analysis twin: finance:plan.read alone is not an analysis grant', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		await api.createUser('plan-reader', ['finance:plan.read']);
		const planReader = api.as('plan-reader');
		const invite = await api.financeInviteCreate(workspace.id, 'plan-reader', 'member');
		await planReader.financeInviteAccept(invite.id);
		expect((await planReader.financeWorkspaceGet(workspace.id)).permissions.analysisRead).toBe(
			false
		);
		await expect(planReader.financePlanAnalysis(plan.id)).rejects.toMatchObject({ status: 403 });
		await expect(planReader.financeWorkspaceAnalysis(workspace.id)).rejects.toMatchObject({
			status: 403
		});

		await api.createUser('analyst', ['finance:analysis.read']);
		const analyst = api.as('analyst');
		const analystInvite = await api.financeInviteCreate(workspace.id, 'analyst', 'member');
		await analyst.financeInviteAccept(analystInvite.id);
		expect((await analyst.financeWorkspaceGet(workspace.id)).permissions.analysisRead).toBe(true);
		await expect(analyst.financePlanAnalysis(plan.id)).resolves.toMatchObject({ planId: plan.id });
		await expect(analyst.financeWorkspaceAnalysis(workspace.id)).resolves.toMatchObject({
			workspaceId: workspace.id
		});
	});

	it('a plan-only reader sees the workspace but not the roster', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		await api.createUser('reader', ['finance:plan.read']);
		const reader = api.as('reader');
		const invite = await api.financeInviteCreate(workspace.id, 'reader', 'member');
		await reader.financeInviteAccept(invite.id);

		const detail = await reader.financeWorkspaceGet(workspace.id);
		expect(detail.permissions.planRead).toBe(true);
		expect(detail.permissions.workspaceRead).toBe(false);
		await expect(reader.financeMembers(workspace.id)).rejects.toMatchObject({ status: 403 });
	});

	it('plan/period/budget twin: recurring copy and versioned lines', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: '2027-01-25',
			budgetCopyMode: 'recurring_only'
		});
		const periods = await api.financePeriods(plan.id);
		expect(periods).toHaveLength(1);

		const groceries = await api.financeCategoryCreate(plan.id, {
			name: 'Groceries',
			recurring: true
		});
		await api.financeCategoryCreate(plan.id, { name: 'Transport', recurring: false });
		const january = await api.financePlannedIncomeUpdate(periods[0].id, 1000, periods[0].version);
		const line = await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: groceries.id,
			amountMinor: 400
		});
		let budget = await api.financeBudget(january.id);
		expect(budget).toMatchObject({
			plannedIncomeMinor: 1000,
			allocatedMinor: 400,
			unallocatedMinor: 600
		});

		// Generating February copies the recurring category and income.
		expect(await api.financeEnsurePeriods(plan.id, '2027-03-01')).toBe(1);
		const february = (await api.financePeriods(plan.id))[1];
		budget = await api.financeBudget(february.id);
		expect(budget.plannedIncomeMinor).toBe(1000);
		expect(budget.lines.map((row) => row.category?.name)).toEqual(['Groceries']);

		// Lines are versioned; a stale write conflicts.
		const updated = await api.financeBudgetLineUpdate(line.id, 450, true, line.version);
		expect(updated.version).toBe(line.version + 1);
		await expect(
			api.financeBudgetLineUpdate(line.id, 500, true, line.version)
		).rejects.toMatchObject({
			status: 409
		});
		await api.financeBudgetLineDelete(line.id, updated.version);
		expect((await api.financeBudget(january.id)).lines).toHaveLength(0);
	});

	it('M9 plan targets round-trip and sub-items derive the line total', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const targetDate = monthStart(6);
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0),
			targetMinor: 30_000_000,
			targetDate
		});
		expect(plan).toMatchObject({ targetMinor: 30_000_000, targetDate });
		expect(await api.financePlanGet(plan.id)).toMatchObject({
			targetMinor: 30_000_000,
			targetDate
		});
		const retargeted = await api.financePlanUpdate(
			plan.id,
			{ targetMinor: 45_000_000, targetDate: monthStart(12) },
			plan.version
		);
		expect(retargeted).toMatchObject({
			targetMinor: 45_000_000,
			targetDate: monthStart(12),
			version: plan.version + 1
		});
		// null is not a clear value: like an omitted field it keeps the target.
		const kept = await api.financePlanUpdate(
			plan.id,
			{ targetMinor: null, targetDate: null },
			retargeted.version
		);
		expect(kept).toMatchObject({
			targetMinor: 45_000_000,
			targetDate: monthStart(12),
			version: retargeted.version + 1
		});
		await expect(
			api.financePlanUpdate(plan.id, { targetMinor: -1 }, kept.version)
		).rejects.toMatchObject({ status: 400 });
		await expect(
			api.financePlanUpdate(plan.id, { targetDate: '2027-02-30' }, kept.version)
		).rejects.toMatchObject({ status: 400 });
		// Lumen's pointer patch clears via 0/empty, not JSON null.
		const cleared = await api.financePlanUpdate(
			plan.id,
			{ targetMinor: 0, targetDate: '' },
			kept.version
		);
		expect(cleared).toMatchObject({ targetMinor: null, targetDate: null });

		const transport = await api.financeCategoryCreate(plan.id, {
			name: 'Transport',
			recurring: true
		});
		const period = (await api.financePeriods(plan.id))[0];
		const line = await api.financeBudgetLineCreate(period.id, {
			kind: 'expense',
			categoryId: transport.id,
			amountMinor: 1_500_000
		});
		expect(line.subItems).toEqual([]);

		const fuel = await api.financeBudgetSubItemCreate(period.id, line.id, {
			name: 'Fuel',
			amountMinor: 1_000_000
		});
		expect(fuel).toMatchObject({
			periodId: period.id,
			categoryId: transport.id,
			name: 'Fuel',
			amountMinor: 1_000_000,
			sortOrder: 0,
			version: 1
		});
		expect(fuel.categoryItemId).toEqual(expect.any(String));
		// The first child replaces the free category amount with its sum;
		// the caller preserved 1.5m above only by choosing its children.
		let derived = (await api.financeBudget(period.id)).lines.find((row) => row.id === line.id)!;
		expect(derived.amountMinor).toBe(1_000_000);

		const parking = await api.financeBudgetSubItemCreate(period.id, line.id, {
			name: 'Parking',
			amountMinor: 500_000,
			sortOrder: 1
		});
		expect(parking.categoryItemId).not.toBe(fuel.categoryItemId);
		let budget = await api.financeBudget(period.id);
		derived = budget.lines.find((row) => row.id === line.id)!;
		expect(derived.amountMinor).toBe(1_500_000);
		expect(derived.subItems.map((item) => item.name)).toEqual(['Fuel', 'Parking']);
		expect(derived.version).toBe(line.version + 2);
		expect(budget.allocatedMinor).toBe(1_500_000);

		const updated = await api.financeBudgetSubItemUpdate(parking.id, 400_000, parking.version);
		expect(updated).toMatchObject({ amountMinor: 400_000, version: parking.version + 1 });
		budget = await api.financeBudget(period.id);
		derived = budget.lines.find((row) => row.id === line.id)!;
		expect(derived.amountMinor).toBe(1_400_000);
		// A derived amount is accepted unchanged, and the PATCH response carries
		// the line's current children (not an empty array).
		const patched = await api.financeBudgetLineUpdate(
			line.id,
			derived.amountMinor,
			false,
			derived.version
		);
		expect(patched).toMatchObject({ amountMinor: 1_400_000, recurring: false });
		expect(patched.subItems.map((item) => item.id)).toEqual(
			derived.subItems.map((item) => item.id)
		);
		// While children exist the category amount is read-only.
		await expect(
			api.financeBudgetLineUpdate(line.id, 2_000_000, undefined, derived.version)
		).rejects.toMatchObject({ status: 409 });

		await api.financeBudgetSubItemDelete(parking.id, updated.version);
		budget = await api.financeBudget(period.id);
		derived = budget.lines.find((row) => row.id === line.id)!;
		expect(derived.amountMinor).toBe(1_000_000);
		expect(derived.subItems.map((item) => item.id)).toEqual([fuel.id]);
	});

	it('M9 line delete cascades allocations; re-creating the line starts clean', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: '2027-01-10'
		});
		const transport = await api.financeCategoryCreate(plan.id, {
			name: 'Transport',
			recurring: true
		});
		const january = (await api.financePeriods(plan.id))[0];
		const line = await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: transport.id,
			amountMinor: 1_500_000
		});
		const fuel = await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Fuel',
			amountMinor: 1_000_000
		});
		await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Parking',
			amountMinor: 500_000
		});

		const current = (await api.financeBudget(january.id)).lines[0];
		await expect(api.financeBudgetLineDelete(line.id)).rejects.toMatchObject({ status: 428 });
		await expect(api.financeBudgetLineDelete(line.id, current.version - 1)).rejects.toMatchObject({
			status: 409
		});
		await api.financeBudgetLineDelete(line.id, current.version);
		const emptied = await api.financeBudget(january.id);
		expect(emptied.lines).toEqual([]);
		expect(emptied.allocatedMinor).toBe(0);

		// The catalog is plan-level and survives; a fresh line carries the
		// caller amount with no inherited allocations.
		const recreated = await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: transport.id,
			amountMinor: 250_000
		});
		expect(recreated).toMatchObject({
			amountMinor: 250_000,
			recurring: true,
			subItems: []
		});
		const refuel = await api.financeBudgetSubItemCreate(january.id, recreated.id, {
			name: 'fuel',
			amountMinor: 200_000
		});
		expect(refuel.categoryItemId).toBe(fuel.categoryItemId);
		expect(refuel.name).toBe('Fuel');
		await expect(api.financeBudgetSubItemDelete(refuel.id)).rejects.toMatchObject({ status: 428 });
	});

	it('M9 budget copy carries sub-item allocations into the next period', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: '2027-01-10',
			budgetCopyMode: 'none'
		});
		const transport = await api.financeCategoryCreate(plan.id, {
			name: 'Transport',
			recurring: true
		});
		const january = (await api.financePeriods(plan.id))[0];
		const line = await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: transport.id,
			amountMinor: 1_500_000
		});
		const fuel = await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Fuel',
			amountMinor: 1_000_000
		});
		const parking = await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Parking',
			amountMinor: 500_000
		});

		await api.financeEnsurePeriods(plan.id, '2027-02-28');
		const february = (await api.financePeriods(plan.id))[1];
		expect((await api.financeBudget(february.id)).lines).toHaveLength(0);
		expect(await api.financeCopyLastPeriod(february.id)).toEqual({ created: 1, skipped: 0 });

		const copied = (await api.financeBudget(february.id)).lines[0];
		expect(copied.id).not.toBe(line.id);
		expect(copied.amountMinor).toBe(1_500_000);
		expect(copied.subItems.map((item) => item.name)).toEqual(['Fuel', 'Parking']);
		expect(
			copied.subItems.every(
				(item) => item.periodId === february.id && item.id !== fuel.id && item.id !== parking.id
			)
		).toBe(true);
		expect(copied.subItems.find((item) => item.name === 'Fuel')!.categoryItemId).toBe(
			fuel.categoryItemId
		);

		// The copied allocation and its line total are isolated from January.
		const copiedFuel = copied.subItems.find((item) => item.name === 'Fuel')!;
		await api.financeBudgetSubItemUpdate(copiedFuel.id, 900_000, copiedFuel.version);
		const januaryLine = (await api.financeBudget(january.id)).lines[0];
		expect(januaryLine.amountMinor).toBe(1_500_000);
		expect(januaryLine.subItems.find((item) => item.name === 'Fuel')!.amountMinor).toBe(1_000_000);
	});

	it('M9 expense items link only a sub-item allocated in that category and period', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0)
		});
		const groceries = await api.financeCategoryCreate(plan.id, { name: 'Groceries' });
		const household = await api.financeCategoryCreate(plan.id, { name: 'Household' });
		const current = (await api.financePeriods(plan.id))[0];
		const groceryLine = await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: groceries.id,
			amountMinor: 200_000
		});
		const rice = await api.financeBudgetSubItemCreate(current.id, groceryLine.id, {
			name: 'Rice',
			amountMinor: 200_000
		});
		const householdLine = await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: household.id,
			amountMinor: 50_000
		});
		await api.financeBudgetSubItemCreate(current.id, householdLine.id, {
			name: 'Soap',
			amountMinor: 50_000
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});

		const expense = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Market',
			occurredOn: todayInJakarta(),
			items: [
				{
					categoryId: groceries.id,
					subItemId: rice.categoryItemId,
					name: 'Rice',
					quantity: 1,
					unitPriceMinor: 200_000
				}
			]
		});
		expect(expense.expense.items[0]).toMatchObject({
			subItemId: rice.categoryItemId,
			subItemName: 'Rice'
		});

		// Free text is always legal — even when the category has period
		// allocations — and stores no link (unplanned spending is normal).
		const freeTextRice = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Free-text rice',
			occurredOn: todayInJakarta(),
			items: [
				{
					categoryId: groceries.id,
					name: 'Rice',
					quantity: 1,
					unitPriceMinor: 10_000
				}
			]
		});
		expect(freeTextRice.expense.items[0]).toMatchObject({
			subItemId: null,
			subItemName: null
		});
		const spentBudget = await api.financeBudget(current.id);
		expect(spentBudget.spentMinor).toBe(210_000);
		const gifts = await api.financeCategoryCreate(plan.id, { name: 'Gifts' });
		const giftsLine = await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: gifts.id,
			amountMinor: 0
		});
		const freeText = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Gift',
			occurredOn: todayInJakarta(),
			items: [
				{
					categoryId: gifts.id,
					name: 'Gift wrap',
					quantity: 1,
					unitPriceMinor: 10_000
				}
			]
		});
		expect(freeText.expense.items[0]).toMatchObject({ subItemId: null, subItemName: null });
		// Once that category gains an allocation, a metadata-only PATCH keeps
		// the historical free-text item (history is preserved), and an
		// explicit items patch may also stay free text — only SUPPLIED ids
		// are revalidated.
		await api.financeBudgetSubItemCreate(current.id, giftsLine.id, {
			name: 'Gift wrap',
			amountMinor: 10_000
		});
		const keptFreeText = await api.financeExpenseUpdate(
			freeText.expense.id,
			{ description: 'Gift run' },
			freeText.expense.version
		);
		expect(keptFreeText.items[0]).toMatchObject({ subItemId: null, subItemName: null });
		const replacedFreeText = await api.financeExpenseUpdate(
			freeText.expense.id,
			{
				items: [
					{
						categoryId: gifts.id,
						name: 'Gift wrap',
						quantity: 1,
						unitPriceMinor: 10_000
					}
				]
			},
			keptFreeText.version
		);
		expect(replacedFreeText.items[0]).toMatchObject({ subItemId: null, subItemName: null });

		// A catalog item from another category is not selectable.
		await expect(
			api.financeExpenseCreate({
				planId: plan.id,
				accountId: bank.id,
				description: 'Wrong category',
				occurredOn: todayInJakarta(),
				items: [
					{
						categoryId: household.id,
						subItemId: rice.categoryItemId,
						name: 'Soap',
						quantity: 1,
						unitPriceMinor: 50_000
					}
				]
			})
		).rejects.toMatchObject({ status: 400 });

		// The same catalog name allocated in ANOTHER period is not selectable
		// in this one.
		await api.financeEnsurePeriods(plan.id, monthStart(1));
		const next = (await api.financePeriods(plan.id))[1];
		const nextLine = await api.financeBudgetLineCreate(next.id, {
			kind: 'expense',
			categoryId: groceries.id,
			amountMinor: 100_000
		});
		const bus = await api.financeBudgetSubItemCreate(next.id, nextLine.id, {
			name: 'Bus',
			amountMinor: 100_000
		});
		await expect(
			api.financeExpenseCreate({
				planId: plan.id,
				accountId: bank.id,
				description: 'Wrong period',
				occurredOn: todayInJakarta(),
				items: [
					{
						categoryId: groceries.id,
						subItemId: bus.categoryItemId,
						name: 'Bus',
						quantity: 1,
						unitPriceMinor: 100_000
					}
				]
			})
		).rejects.toMatchObject({ status: 400 });

		const updated = await api.financeExpenseUpdate(
			expense.expense.id,
			{
				items: [
					{
						categoryId: groceries.id,
						subItemId: rice.categoryItemId,
						name: 'Rice',
						quantity: 1,
						unitPriceMinor: 150_000
					}
				]
			},
			expense.expense.version
		);
		expect(updated.items[0]).toMatchObject({
			subItemId: rice.categoryItemId,
			subItemName: 'Rice',
			unitPriceMinor: 150_000
		});
		await expect(
			api.financeExpenseUpdate(
				expense.expense.id,
				{
					items: [
						{
							categoryId: household.id,
							subItemId: rice.categoryItemId,
							name: 'Soap',
							quantity: 1,
							unitPriceMinor: 50_000
						}
					]
				},
				updated.version
			)
		).rejects.toMatchObject({ status: 400 });

		// A description-only PATCH keeps the existing item links (lumen's
		// update reconstructs items with subItemId intact).
		const described = await api.financeExpenseUpdate(
			expense.expense.id,
			{ description: 'Market run' },
			updated.version
		);
		expect(described.description).toBe('Market run');
		expect(described.items).toHaveLength(1);
		expect(described.items[0]).toMatchObject({
			subItemId: rice.categoryItemId,
			subItemName: 'Rice',
			amountMinor: 150_000
		});
	});

	it('M9 historical expense links survive allocation deletion; item patches stay strict', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0),
			budgetCopyMode: 'none'
		});
		const groceries = await api.financeCategoryCreate(plan.id, { name: 'Groceries' });
		const current = (await api.financePeriods(plan.id))[0];
		const line = await api.financeBudgetLineCreate(current.id, {
			kind: 'expense',
			categoryId: groceries.id,
			amountMinor: 0
		});
		const rice = await api.financeBudgetSubItemCreate(current.id, line.id, {
			name: 'Rice',
			amountMinor: 200_000
		});
		const bread = await api.financeBudgetSubItemCreate(current.id, line.id, {
			name: 'Bread',
			amountMinor: 100_000,
			sortOrder: 1
		});
		const bank = await api.financeAccountCreate(workspace.id, {
			name: 'Bank',
			type: 'bank',
			openingBalanceMinor: 1_000_000
		});
		const expense = await api.financeExpenseCreate({
			planId: plan.id,
			accountId: bank.id,
			description: 'Market',
			occurredOn: todayInJakarta(),
			items: [
				{
					categoryId: groceries.id,
					subItemId: rice.categoryItemId,
					name: 'Rice',
					quantity: 1,
					unitPriceMinor: 200_000
				}
			]
		});
		const riceRow = (await api.financeBudget(current.id)).lines[0].subItems.find(
			(row) => row.id === rice.id
		)!;
		await api.financeBudgetSubItemDelete(rice.id, riceRow.version);

		// The link is historical now; a metadata-only PATCH keeps it.
		const described = await api.financeExpenseUpdate(
			expense.expense.id,
			{ description: 'Market run' },
			expense.expense.version
		);
		expect(described.description).toBe('Market run');
		expect(described.items[0]).toMatchObject({
			subItemId: rice.categoryItemId,
			subItemName: 'Rice'
		});

		// An explicit items patch stays strict about a SUPPLIED id: the
		// deleted allocation cannot be re-linked. Free text, however, is
		// always legal and simply drops the link.
		await expect(
			api.financeExpenseUpdate(
				expense.expense.id,
				{
					items: [
						{
							categoryId: groceries.id,
							subItemId: rice.categoryItemId,
							name: 'Rice',
							quantity: 1,
							unitPriceMinor: 200_000
						}
					]
				},
				described.version
			)
		).rejects.toMatchObject({ status: 400 });
		const freed = await api.financeExpenseUpdate(
			expense.expense.id,
			{
				items: [
					{
						categoryId: groceries.id,
						name: 'Rice',
						quantity: 1,
						unitPriceMinor: 200_000
					}
				]
			},
			described.version
		);
		expect(freed.items[0]).toMatchObject({ subItemId: null, subItemName: null });

		// A live allocation is still accepted.
		const relinked = await api.financeExpenseUpdate(
			expense.expense.id,
			{
				items: [
					{
						categoryId: groceries.id,
						subItemId: bread.categoryItemId,
						name: 'Bread',
						quantity: 1,
						unitPriceMinor: 100_000
					}
				]
			},
			freed.version
		);
		expect(relinked.items[0]).toMatchObject({
			subItemId: bread.categoryItemId,
			subItemName: 'Bread'
		});

		// A period move through a metadata-only PATCH preserves history too;
		// an items patch in the target period revalidates (nothing copied).
		await api.financeEnsurePeriods(plan.id, monthStart(1));
		const next = (await api.financePeriods(plan.id))[1];
		const moved = await api.financeExpenseUpdate(
			expense.expense.id,
			{ occurredOn: monthStart(1) },
			relinked.version
		);
		expect(moved).toMatchObject({ periodId: next.id, occurredOn: monthStart(1) });
		expect(moved.items[0]).toMatchObject({ subItemId: bread.categoryItemId });
		await expect(
			api.financeExpenseUpdate(
				expense.expense.id,
				{
					items: [
						{
							categoryId: groceries.id,
							subItemId: bread.categoryItemId,
							name: 'Bread',
							quantity: 1,
							unitPriceMinor: 100_000
						}
					]
				},
				moved.version
			)
		).rejects.toMatchObject({ status: 400 });

		// A malformed sub-item id is a bad REQUEST (400), never a 404.
		await expect(
			api.financeExpenseCreate({
				planId: plan.id,
				accountId: bank.id,
				description: 'Malformed',
				occurredOn: todayInJakarta(),
				items: [
					{
						categoryId: groceries.id,
						subItemId: 'not-a-catalog-item',
						name: 'Rice',
						quantity: 1,
						unitPriceMinor: 1
					}
				]
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('M9 copy re-derives the line amount from the cloned allocations', async () => {
		const { api } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const plan = await api.financePlanCreate(workspace.id, {
			name: 'Family Monthly',
			scheduleType: 'recurring',
			recurrence: 'monthly',
			startsOn: monthStart(0),
			budgetCopyMode: 'none'
		});
		const transport = await api.financeCategoryCreate(plan.id, { name: 'Transport' });
		const gifts = await api.financeCategoryCreate(plan.id, { name: 'Gifts' });
		const january = (await api.financePeriods(plan.id))[0];
		const line = await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: transport.id,
			amountMinor: 0
		});
		await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Fuel',
			amountMinor: 1_000_000
		});
		await api.financeBudgetSubItemCreate(january.id, line.id, {
			name: 'Parking',
			amountMinor: 500_000,
			sortOrder: 1
		});
		await api.financeBudgetLineCreate(january.id, {
			kind: 'expense',
			categoryId: gifts.id,
			amountMinor: 250_000
		});

		await api.financeEnsurePeriods(plan.id, monthStart(1));
		const february = (await api.financePeriods(plan.id))[1];
		expect(await api.financeCopyLastPeriod(february.id)).toEqual({ created: 2, skipped: 0 });

		const budget = await api.financeBudget(february.id);
		const copied = budget.lines.find((row) => row.categoryId === transport.id)!;
		expect(copied.amountMinor).toBe(1_500_000);
		expect(copied.amountMinor).toBe(
			copied.subItems.reduce((sum, item) => sum + item.amountMinor, 0)
		);
		// The re-derive is lumen's copyBudgetSubitemsTx: it rebuilds the target
		// line from its allocations and bumps the copy's first version.
		expect(copied.version).toBe(2);
		// A line without allocations keeps the copied amount and version.
		const copiedGifts = budget.lines.find((row) => row.categoryId === gifts.id)!;
		expect(copiedGifts).toMatchObject({ amountMinor: 250_000, version: 1, subItems: [] });
		// The source period is untouched.
		const source = (await api.financeBudget(january.id)).lines.find((row) => row.id === line.id)!;
		expect(source.amountMinor).toBe(1_500_000);
	});

	it('invite TTL: the expired accept is 410 and consumes the row', async () => {
		const { api, advance } = twin();
		const workspace = await api.financeWorkspaceCreate({ name: 'Family' });
		const invite = await api.financeInviteCreate(workspace.id, 'sarah', 'member');
		advance(8 * 86_400_000);
		const sarah = api.as('sarah');
		await expect(sarah.financeInviteAccept(invite.id)).rejects.toMatchObject({ status: 410 });
		await expect(sarah.financeInviteAccept(invite.id)).rejects.toMatchObject({ status: 404 });
	});
});
