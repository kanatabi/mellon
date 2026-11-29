import {
	AdminApiError,
	PHOTOS_PAGE_SIZE,
	POSTS_PAGE_SIZE,
	type AdminApi,
	type Paged
} from './types.ts';
import { slugify } from '../slug.ts';
import type {
	EstateRow,
	AdminPhoto,
	FinanceMeta,
	NotificationItem,
	NotificationPage,
	NotificationQuery,
	PostDetailAdmin,
	PostSummaryAdmin,
	SecretMeta,
	SecretPath,
	SecretPayload,
	FinanceInvite,
	FinanceAccount,
	FinanceAccountCreate,
	FinanceAccountPatch,
	FinanceBudget,
	FinanceBudgetLine,
	FinanceBudgetSubItem,
	FinanceBudgetSubItemInput,
	FinanceContribution,
	FinanceContributionQuery,
	FinanceLink,
	FinanceLinkCadence,
	FinanceLinkCreate,
	FinanceLinkPatch,
	FinanceLoanAnalysis,
	FinanceLoanInstallment,
	FinanceDebtPaymentCreate,
	FinanceExpense,
	FinanceExpenseCreate,
	FinanceExpenseItem,
	FinanceExpensePatch,
	FinanceExpenseQuery,
	FinanceExpenseResult,
	FinanceIncomeCreate,
	FinanceLedgerEntry,
	FinanceLedgerQuery,
	FinanceTransferCreate,
	FinanceBudgetLineInput,
	FinanceCategory,
	FinanceCategoryInput,
	FinanceMember,
	FinancePeriod,
	FinancePerson,
	FinancePermissions,
	FinancePlan,
	FinancePlanCreate,
	FinancePlanPatch,
	FinanceRole,
	FinanceWorkspace,
	TaskActivity,
	TaskComment,
	TaskCreateInput,
	TaskDetail,
	TaskInvite,
	TaskItem,
	TaskMember,
	TaskPatchInput,
	TaskPriority,
	TaskProject,
	TaskRole,
	TaskStats,
	TaskSubtask,
	TaskWorkspace
} from './types.ts';

/**
 * In-process mock of the AdminApi — the Phase A source of truth for the UI
 * contract. Shape fidelity notes: content keeps ```mermaid fences (Route B),
 * secrets mirror Bao's KV-v2 {data, metadata} payloads, writes are CAS-checked
 * exactly like lumen's §8/§9 will be. Photo uploads store the Blob undecoded —
 * the twin cannot probe dimensions (placeholder dims stand in); lumen's
 * server-side probe is the only truth.
 */

const now = () => new Date().toISOString();

const MERMAID_POST = `# The shape of a useful queue

Backpressure is a promise. When the promise breaks, the queue is the evidence.

\`\`\`mermaid
sequenceDiagram
    producer->>broker: publish (with timeout)
    broker-->>producer: ack or slow down
    consumer->>broker: poll
\`\`\`

## The three budgets

1. **Memory** — unbounded is just a crash on a timer
2. **Latency** — the queue's p99 is *your* p99
3. **Fairness** -who eats first when everyone is hungry?

- [x] measure drain rate
- [ ] set a redwater alert that fires before pain

| budget | instrument | fires when |
| --- | --- | --- |
| memory | queue_depth | sustained growth |
| latency | oldest_message_age | > SLO |

![Night market steam under a single bulb](https://picsum.photos/seed/night-market/700/900)
`;

const DRAFT_POST = `# Queues, unacked (draft)

Notes toward the next post. Still thinking about exactly-once as a *claim*.

![Night market steam under a single bulb](https://picsum.photos/seed/night-market/700/900)
`;

type StoredPost = PostDetailAdmin;

function seedPosts(): StoredPost[] {
	const pub: PostDetailAdmin = {
		slug: 'shape-of-a-useful-queue',
		title: 'The shape of a useful queue',
		subtitle: 'Backpressure, fairness, and the promises hidden between producers and consumers',
		preview: '',
		date: '2024-05-14',
		tags: ['distributed-systems', 'queues', 'backpressure'],
		content: MERMAID_POST,
		thumbnail: null,
		status: 'published',
		readTime: 8,
		rev: 3,
		createdAt: '2024-04-28T15:03:00Z',
		publishedAt: '2024-05-14T09:12:00Z',
		updatedAt: '2024-05-14T09:12:00Z'
	};
	const draft: PostDetailAdmin = {
		slug: 'queues-unacked',
		title: 'Queues, unacked',
		subtitle: 'working notes on exactly-once claims',
		preview: '',
		date: now().slice(0, 10),
		tags: ['queues'],
		content: DRAFT_POST,
		thumbnail: null,
		status: 'draft',
		readTime: 2,
		rev: 1,
		createdAt: '2026-11-07T22:40:00Z',
		publishedAt: null,
		updatedAt: now()
	};
	// third state, seeded so the UNPUBLISHED skin is exercisable from first boot
	const retired: PostDetailAdmin = {
		slug: 'latency-as-product-decision',
		title: 'When latency becomes a product decision',
		subtitle: 'a sequence diagram of promises, taken off the shelf',
		preview: 'Latency budgets are promises; someone has to sign.',
		date: '2024-02-02',
		tags: ['latency', 'product'],
		content: '# When latency becomes a product decision\n\nRetired pending a rewrite.\n',
		thumbnail: null,
		status: 'unpublished',
		readTime: 6,
		rev: 5,
		createdAt: '2024-01-20T08:00:00Z',
		publishedAt: '2024-02-02T11:30:00Z',
		updatedAt: '2026-10-19T17:25:00Z'
	};
	return [structuredClone(pub), structuredClone(draft), structuredClone(retired)];
}

const PHOTOS: AdminPhoto[] = [
	{
		id: 'p1',
		src: 'https://picsum.photos/seed/alpine-dawn/900/560',
		alt: 'Alpine ridge at dawn, fog in the valley',
		width: 900,
		height: 560,
		exif: {
			takenAt: '2024-04-01T05:39:00Z',
			camera: 'Fujifilm X100VI',
			lens: '23mm f2',
			shutter: '1/250',
			iso: 640,
			aperture: 2.8
		},
		gallery: true, // curated: theme + public
		collection: 'landscapes',
		createdAt: '2024-04-01T05:41:00Z'
	},
	{
		id: 'p2',
		src: 'https://picsum.photos/seed/night-market/700/900',
		alt: 'Night market steam under a single bulb',
		width: 700,
		height: 900,
		exif: null, // pre-capture era: the panel's honest empty state
		gallery: false, // companion image for an article — not for the Gallery page
		collection: 'street',
		createdAt: '2024-04-06T21:03:00Z'
	},
	{
		id: 'p3',
		src: 'https://picsum.photos/seed/harbor-fog/1200/800',
		alt: 'Fog over the fishing harbour at first light',
		width: 1200,
		height: 800,
		exif: null,
		gallery: true,
		collection: null, // in the Gallery, yet uncategorized
		createdAt: '2024-06-11T04:20:00Z'
	}
];

/** Collection vocabulary — admin-internal curation groups (owner decision
 *  2026-11-08: the blog ignores them; public = gallery=true, all themes). */
const COLLECTIONS = ['landscapes', 'street'];

/** Bao-shaped: app/env → payload versions, newest last. THREE apps ship in
 *  the twin (lumen + earendil + mellon) — "apps are DATA" was the corpus
 *  before it was the API (PLAN-SECRETS-CONTROL §2.2-1). Unified-vault round
 *  (lumen role split, 2026-11-13): lumen carries shared + staging AND
 *  production rows side by side — shared holds the cluster-wide values
 *  every env reads through; the mellon rows mirror the dual-upstream wiring
 *  (same image, two envs: ADMIN_URL shared, CMS_URL per env). */
const APP_SLUG = /^[a-z][a-z0-9-]{1,31}$/;
const ENV_SLUG = /^[a-z][a-z0-9-]{0,31}$/;
const DEFAULT_ENVS = ['dev', 'staging', 'production'];
/** pin write-lock per app/env (D1, redefined 2026-11-13: pin is a LOCK —
 *  pinned path refuses CAS writes until unpin). Absence is the honest unpinned. */
const PINNED: Record<string, number> = {};

const SECRETS: Record<string, SecretPayload[]> = {
	'lumen/staging': [
		{
			data: {
				API_BASE: 'http://lumen-http-server.lumen.svc.cluster.local',
				DB_HOST: 'lumen-pg-postgres.db.svc.cluster.local',
				DB_USER: 'lumen_staging'
			},
			createdTime: '2026-11-07T10:00:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		},
		{
			data: {
				API_BASE: 'http://lumen-http-server.lumen.svc.cluster.local',
				DB_HOST: 'lumen-pg-postgres.db.svc.cluster.local',
				DB_USER: 'lumen_staging',
				MEILI_URL: 'http://meilisearch.search.svc.cluster.local:7700'
			},
			createdTime: '2026-11-08T08:30:00Z',
			version: 2,
			destroyed: false,
			deletionTime: null
		}
	],
	'lumen/production': [
		{
			data: {
				API_BASE: 'http://lumen-http-server.lumen.svc.cluster.local',
				DB_HOST: 'lumen-pg-postgres.db.svc.cluster.local',
				DB_USER: 'lumen_production',
				MEILI_URL: 'http://meilisearch.search.svc.cluster.local:7700'
			},
			createdTime: '2026-11-12T09:40:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	],
	// the unified-vault shared path: cluster-wide values every env reads
	// through — the driftcheck sweep feeds it to the matrix like any other
	// app/env row (the ↓ marker is the shape trailing its widest sibling)
	'lumen/shared': [
		{
			data: {
				DB_HOST: 'lumen-pg-postgres.db.svc.cluster.local',
				MEILI_URL: 'http://meilisearch.search.svc.cluster.local:7700'
			},
			createdTime: '2026-11-12T09:30:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	],
	// mellon's own wiring, vault-side (dual-upstream round): the SAME image
	// runs both portals — ADMIN_URL is estate-wide (shared), CMS_URL is
	// per-env truth. ES reads both paths; nothing here leaves GitOps.
	'mellon/shared': [
		{
			data: {
				ADMIN_URL: 'http://lumen-admin.lumen.svc.cluster.local'
			},
			createdTime: '2026-11-13T06:00:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	],
	'mellon/staging': [
		{
			data: {
				CMS_URL: 'http://lumen-staging.lumen.svc.cluster.local'
			},
			createdTime: '2026-11-13T06:05:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	],
	'mellon/production': [
		{
			data: {
				CMS_URL: 'http://lumen-http-server.lumen.svc.cluster.local'
			},
			createdTime: '2026-11-13T06:10:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	],
	'earendil/staging': [
		{
			data: {
				API_BASE: '/api',
				PUBLIC_SITE_URL: 'https://staging.gofar.id'
			},
			createdTime: '2026-10-30T12:00:00Z',
			version: 1,
			destroyed: false,
			deletionTime: null
		}
	]
};

const clone = <T>(v: T): T => structuredClone(v);

/**
 * The tasks twin's calendar helpers. Lumen computes "today"/"this week" from
 * the X-Client-Timezone header; the twin mirrors that with Intl (no new
 * dependency) by comparing LOCAL DAY KEYS — the same calendar boundaries
 * lumen's dayBounds/mondayStart draw, without carrying instants across DST.
 */
interface ZoneParts {
	year: number;
	month: number;
	day: number;
	weekday: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** An unknown/empty IANA name falls back to UTC, lumen's rule (C5). */
function safeZone(timeZone?: string): string {
	if (!timeZone) return 'UTC';
	try {
		new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
		return timeZone;
	} catch {
		return 'UTC';
	}
}

function zoneParts(ms: number, timeZone: string): ZoneParts {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		weekday: 'short',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(new Date(ms));
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
	return {
		year: Number(get('year')),
		month: Number(get('month')),
		day: Number(get('day')),
		weekday: WEEKDAYS.indexOf(get('weekday'))
	};
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function zoneDayKey(ms: number, timeZone: string): string {
	const p = zoneParts(ms, timeZone);
	return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** The Monday-start local week's first day, as a comparable day key. */
function mondayKey(ms: number, timeZone: string): string {
	const p = zoneParts(ms, timeZone);
	const shift = p.weekday === 0 ? 6 : p.weekday - 1; // Sunday closes the week
	const monday = new Date(Date.UTC(p.year, p.month - 1, p.day - shift));
	return `${monday.getUTCFullYear()}-${pad2(monday.getUTCMonth() + 1)}-${pad2(monday.getUTCDate())}`;
}

/** The tasks service escapes interpolated names into the notification's
 *  sanitized-HTML body; titles stay plain text (lumen's split). */
function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function utf8Length(value: string): number {
	return new TextEncoder().encode(value).length;
}

/** The twin's stored rows — wire shapes plus the flags lumen keeps private
 *  (deleted_at, the membership roster) so live reads can filter honestly. */
interface TwinTaskProject {
	id: string;
	name: string;
	creatorId: string | null;
	completedAt: string | null;
	deletedAt: string | null;
	createdAt: string;
	updatedAt: string;
	members: TaskMember[];
}

interface TwinTask {
	id: string;
	projectId: string;
	creatorId: string | null;
	assignedTo: string | null;
	title: string;
	notes: string;
	priority: TaskPriority;
	dueAt: string | null;
	done: boolean;
	doneAt: string | null;
	deletedAt: string | null;
	createdAt: string;
	updatedAt: string;
}

interface TwinSubtask {
	id: string;
	taskId: string;
	title: string;
	done: boolean;
	createdAt: string;
}

interface TwinComment {
	id: string;
	taskId: string;
	authorId: string | null;
	body: string;
	createdAt: string;
}

interface TwinActivity {
	id: number;
	taskId: string;
	actorId: string | null;
	verb: string;
	detail: string;
	createdAt: string;
}

interface TwinInvite {
	id: string;
	projectId: string;
	inviterId: string;
	inviteeId: string;
	expiresAt: string;
	createdAt: string;
}

interface TwinNotification {
	id: string;
	userId: string;
	app: string;
	type: string;
	title: string;
	body: string;
	payload: Record<string, unknown>;
	readAt: string | null;
	expiresAt: string;
	createdAt: string;
}

interface TwinFinanceMember {
	userId: string;
	role: FinanceRole;
	invitedBy: string | null;
	joinedAt: string;
}

interface TwinFinanceWorkspace {
	id: string;
	name: string;
	defaultCurrency: string;
	timezone: string;
	version: number;
	createdAt: string;
	archivedAt: string | null;
	members: TwinFinanceMember[];
	invites: FinanceInvite[];
	plans: TwinFinancePlan[];
	accounts: FinanceAccount[];
	ledger: FinanceLedgerEntry[];
	expenses: FinanceExpense[];
}

interface TwinFinancePlan extends FinancePlan {
	periods: TwinFinancePeriod[];
	categories: FinanceCategory[];
}

interface TwinFinancePeriod extends FinancePeriod {
	lines: FinanceBudgetLine[];
}

/** The plan-level detail-name catalog. Rows are created by the budget flow
 *  (one per category/name), never by a category-settings CRUD. */
interface TwinFinanceCategoryItem {
	id: string;
	categoryId: string;
	name: string;
}

type TwinFinanceLink = FinanceLink & { createdBy: string };

/** TECH_SPEC §5.8: the spent truth is the ITEM ledger, never the basket's
 *  denormalized total. Exported so the twin suite can hand it a basket whose
 *  totalMinor disagrees with its items and prove the analysis cannot pass on
 *  the total. */
export const financeExpenseItemSum = (
	items: readonly Pick<FinanceExpenseItem, 'amountMinor'>[]
): number => items.reduce((sum, item) => sum + item.amountMinor, 0);

export interface MockOptions {
	/** TEST SEAM: the tasks/notifications principal (defaults to 'admin'). */
	actor?: string;
	/** TEST SEAM: the clock in epoch ms (defaults to Date.now) — lets the
	 *  suite walk the invite TTL and the notification expiry without waiting. */
	now?: () => number;
}

/** The test-only twin surface: the AdminApi plus the identity switch the
 *  two-user walk needs (lumen resolves the caller from the bearer; the twin
 *  has no bearer, so tests say who is acting). Never part of AdminApi. */
export interface MockApi extends AdminApi {
	/** TEST-ONLY: the same in-memory state, acting as another user. */
	as(username: string): AdminApi;
}

/** Apply the envelope: clamp the page, slice, and tell the truth about total. */
function paged<T>(all: T[], page: number, pageSize: number): Paged<T> {
	const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
	const p = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);
	return {
		total: all.length,
		items: all.slice((p - 1) * pageSize, p * pageSize),
		page: p,
		pageSize
	};
}

/**
 * Mock-era media bytes: id → Blob. Module-level (the relay route reads it
 * outside the API object) — the same process-lifetime singleton as the
 * fixtures. Phase B replaces this whole path: bytes live in object storage,
 * `src` is the CDN URL, and mellon serves nothing.
 */
export const mediaStore = new Map<string, Blob>();

export function createMockApi(options: MockOptions = {}): MockApi {
	let posts = seedPosts();
	let photos = clone(PHOTOS);
	const secrets: Record<string, SecretPayload[]> = structuredClone(SECRETS);
	let seq = 100;
	// wizard/user state — EMPTY start: the twin begins as an unclaimed estate,
	// so a fresh createMockApi() exercises exactly the sequence lumen's scratch
	// schema runs in TestSetupWizardE2E (per-instance state IS the reset button)
	const users = new Map<
		string,
		{
			id: string;
			name: string;
			email: string;
			scopes: string[];
			mustChange: boolean;
			disabled: boolean;
			createdAt: string;
		}
	>();
	// the PORTAL-MANAGED catalog (the spine ruling: onboarding a scope is a
	// portal action) — seeded exactly like lumen's migration
	const catalog = new Map<string, string>([
		['content:manage', 'the content desks: posts, photos, tags, collections, media'],
		['secrets:admin', 'the whole Bao cockpit: values, pins, app onboarding, the estate matrix'],
		['users:manage', 'user creation, scope assignment, the scope catalog, password resets'],
		['settings:manage', 'portal-level settings (reserved; gated when settings grow)'],
		['finance:read', 'finance: all read surfaces (implies the granular finance reads)'],
		['finance:workspace.read', 'finance: workspace settings and member list'],
		['finance:plan.read', 'finance: plans, periods, budget lines and aggregate progress'],
		['finance:expense.read', 'finance: individual expenses and basket items'],
		['finance:analysis.read', 'finance: analysis, savings, debt and cash views'],
		['finance:contribution.read', 'finance: savings links and contribution history'],
		['finance:plan.write', 'finance: create and edit plans, periods and categories'],
		['finance:budget.write', 'finance: edit budget allocations and debt/card commitments'],
		['finance:expense.write', 'finance: add, edit and delete expenses and basket items'],
		[
			'finance:contribution.write',
			'finance: create and confirm savings and workspace contributions'
		],
		['finance:workspace.manage', 'finance: workspace settings, invites, members and roles']
	]);
	const uid = () => `u-${(seq++).toString(36)}-${btoa(usernameSeed()).slice(0, 6)}`;
	let userSeq = 0;
	const usernameSeed = () => `user-${userSeq++}`;
	const today = () => new Date().toISOString().slice(0, 10);
	const TW = ['malu', 'rore', 'tade', 'pagi', 'kino', 'vela', 'dumi', 'saro'];

	// Tag vocabulary — first-class, seeded from the corpus. A tag exists from
	// creation, used or not; posts may only carry vocabulary names (lumen §8
	// enforces the same; the UI never offers a non-vocab tag). Names key a
	// stamp row (tag-desk round): fixture seeds get stable timestamps derived
	// from creation order; live creates get `now()`.
	const vocab = new Map<string, { createdAt: string; updatedAt: string }>();
	const FIXTURE_T0 = Date.parse('2024-01-06T00:00:00Z');
	let fixtureSeq = 0;
	const fixtureStamp = () => {
		const iso = new Date(FIXTURE_T0 + fixtureSeq++ * 3_600_000).toISOString();
		return { createdAt: iso, updatedAt: iso };
	};
	for (const p of posts) for (const t of p.tags) if (!vocab.has(t)) vocab.set(t, fixtureStamp());
	// The desk's manual promotion set (lumen 0005 `featured`; seeded cloud
	// tags mirror the corpus's curated widget). Deletion frees membership.
	const featuredVocab = new Set<string>();
	for (const p of posts)
		if (p.status === 'published') for (const t of p.tags.slice(0, 2)) featuredVocab.add(t);
	// Collection vocabulary — same eager-creation semantics as tags.
	const collections = new Set<string>(COLLECTIONS);

	const find = (slug: string) => {
		const p = posts.find((x) => x.slug === slug);
		if (!p) throw new AdminApiError(404, `post not found: ${slug}`);
		return p;
	};
	const secretKey = (app: string, env: string) => `${app}/${env}`;
	// The ONE TagCount compiler for the twin: published-corpus counts +
	// featured membership + the vocabulary stamp. Every tag verb routes
	// through it so rows never drift shape between endpoints.
	const tagRow = (name: string) => {
		const stamp = vocab.get(name)!;
		return {
			name,
			posts: posts.filter((p) => p.status === 'published' && p.tags.includes(name)).length,
			featured: featuredVocab.has(name),
			createdAt: stamp.createdAt,
			updatedAt: stamp.updatedAt
		};
	};

	// ---- the tasks + notifications twin (M4.C) ----
	// A coherent two-user workspace, mirroring lumen's M2 semantics: TWO
	// identities (the default caller 'admin', the invitee 'sarah'), ONE
	// seeded project ("Home") with the caller as admin, ONE pending invite,
	// THREE tasks (due today, overdue, done) and the bell's rows. The tasks
	// directory is deliberately separate from the auth `users` map so a
	// fresh twin still starts as an UNCLAIMED estate (the setup-wizard
	// tests pin that); auth-created users fold in on first reference.
	const DAY = 86_400_000;
	const clock = options.now ?? (() => Date.now());
	const tnow = () => new Date(clock()).toISOString();
	interface TwinIdentity {
		id: string;
		username: string;
		/** Display name — the tasks plane's label (never an identity key). */
		name: string;
		/** Optional private contact: a MATCH KEY for the invite search only. */
		email?: string;
	}
	const identities = new Map<string, TwinIdentity>([
		[
			'admin',
			{ id: 'twin-admin', username: 'admin', name: 'Faiz Rahman', email: 'faiz@example.com' }
		],
		[
			'sarah',
			{ id: 'twin-sarah', username: 'sarah', name: 'Sarah Lim', email: 'sarah@example.com' }
		],
		['budi', { id: 'twin-budi', username: 'budi', name: 'Budi Santoso', email: 'budi@example.com' }]
	]);
	const identityFor = (username: string): TwinIdentity => {
		const seeded = identities.get(username);
		if (seeded) return seeded;
		const authUser = users.get(username);
		if (!authUser) throw new AdminApiError(404, `no such user: ${username}`);
		const identity: TwinIdentity = {
			id: authUser.id,
			username,
			name: authUser.name,
			email: authUser.email || undefined
		};
		identities.set(username, identity);
		return identity;
	};
	const identityById = (id: string): TwinIdentity | undefined => {
		for (const identity of identities.values()) if (identity.id === id) return identity;
		for (const [username, row] of users) {
			if (row.id === id) {
				const identity: TwinIdentity = {
					id,
					username,
					name: row.name,
					email: row.email || undefined
				};
				identities.set(username, identity);
				return identity;
			}
		}
		return undefined;
	};
	const usernameOf = (id: string | null): string | null =>
		id ? (identityById(id)?.username ?? null) : null;
	const nameOf = (id: string | null): string | null =>
		id ? (identityById(id)?.name ?? null) : null;

	const seededAt = clock();
	const at = (offsetMs: number) => new Date(seededAt + offsetMs).toISOString();
	/** The seed's due dates are UTC-hour anchored so the "today"/"overdue"
	 *  cards are meaningful at first boot (tests pin the clock + UTC zone). */
	const atUtc = (dayOffset: number, hour: number) => {
		const date = new Date(seededAt);
		date.setUTCHours(hour, 0, 0, 0);
		date.setUTCDate(date.getUTCDate() + dayOffset);
		return date.toISOString();
	};

	const home: TwinTaskProject = {
		id: 'twin-project-home',
		name: 'Home',
		creatorId: 'twin-admin',
		completedAt: null,
		deletedAt: null,
		createdAt: at(-30 * DAY),
		updatedAt: at(-2 * 3_600_000),
		members: [
			{
				userId: 'twin-admin',
				username: 'admin',
				name: 'Faiz Rahman',
				role: 'admin',
				invitedBy: null,
				joinedAt: at(-30 * DAY)
			}
		]
	};
	const taskProjects: TwinTaskProject[] = [home];
	const financeWorkspaces: TwinFinanceWorkspace[] = [];
	const financeCategoryItems: TwinFinanceCategoryItem[] = [];
	const financeLinks: TwinFinanceLink[] = [];
	const financeContributions: FinanceContribution[] = [];
	let financeSeq = 0;
	const taskItems: TwinTask[] = [
		{
			id: 'twin-task-gate',
			projectId: home.id,
			creatorId: 'twin-admin',
			assignedTo: 'twin-admin',
			title: 'Fix the gate',
			notes: '',
			priority: 'high',
			dueAt: atUtc(0, 17),
			done: false,
			doneAt: null,
			deletedAt: null,
			createdAt: at(-3 * DAY),
			updatedAt: at(-3 * 3_600_000)
		},
		{
			id: 'twin-task-paint',
			projectId: home.id,
			creatorId: 'twin-admin',
			assignedTo: null,
			title: 'Buy paint',
			notes: '',
			priority: 'medium',
			dueAt: atUtc(-1, 9),
			done: false,
			doneAt: null,
			deletedAt: null,
			createdAt: at(-2 * DAY),
			updatedAt: at(-2 * DAY)
		},
		{
			id: 'twin-task-plants',
			projectId: home.id,
			creatorId: 'twin-admin',
			assignedTo: 'twin-admin',
			title: 'Water the plants',
			notes: '',
			priority: 'none',
			dueAt: null,
			done: true,
			doneAt: at(-3_600_000),
			deletedAt: null,
			createdAt: at(-5 * DAY),
			updatedAt: at(-3_600_000)
		}
	];
	let taskSubtasks: TwinSubtask[] = [];
	let taskComments: TwinComment[] = [];
	let activitySeq = 1;
	const seedActivity = (taskId: string, verb: string, detail: string, offsetMs: number) => ({
		id: activitySeq++,
		taskId,
		actorId: 'twin-admin',
		verb,
		detail,
		createdAt: at(offsetMs)
	});
	const taskActivityLog: TwinActivity[] = [
		seedActivity('twin-task-gate', 'created', '', -3 * DAY),
		seedActivity('twin-task-gate', 'assigned', 'admin', -3 * DAY + 60_000),
		seedActivity('twin-task-paint', 'created', '', -2 * DAY),
		seedActivity('twin-task-plants', 'created', '', -5 * DAY),
		seedActivity('twin-task-plants', 'assigned', 'admin', -5 * DAY + 60_000),
		seedActivity('twin-task-plants', 'completed', '', -3_600_000)
	];
	let taskInvites: TwinInvite[] = [
		{
			id: 'twin-invite-sarah',
			projectId: home.id,
			inviterId: 'twin-admin',
			inviteeId: 'twin-sarah',
			expiresAt: at(24 * 3_600_000),
			createdAt: at(-3_600_000)
		}
	];
	const notificationRows: TwinNotification[] = [
		{
			id: 'twin-notification-assigned',
			userId: 'twin-admin',
			app: 'tasks',
			type: 'task.assigned',
			title: '📋 Fix the gate',
			body: 'Fix the gate in Home',
			payload: { url: '/tasks?task=twin-task-gate', task: 'twin-task-gate' },
			readAt: null,
			expiresAt: at(30 * DAY),
			createdAt: at(-20 * 60_000)
		},
		{
			id: 'twin-notification-content',
			userId: 'twin-admin',
			app: 'content',
			type: 'content.published',
			title: '📝 New post',
			body: '<b>Hello</b> is live.',
			payload: { url: '/posts/hello' },
			readAt: at(-2 * DAY + 3_600_000),
			expiresAt: at(30 * DAY),
			createdAt: at(-2 * DAY)
		},
		{
			id: 'twin-notification-invite',
			userId: 'twin-sarah',
			app: 'tasks',
			type: 'project.invite',
			title: "📦 You've been invited to Home",
			body: '<b>admin</b> invited you to collaborate — open Tasks to accept.',
			payload: { url: '/tasks', invite: 'twin-invite-sarah' },
			readAt: null,
			expiresAt: at(24 * 3_600_000),
			createdAt: at(-3_600_000)
		}
	];
	let taskSeq = 100;

	// The wire compilers — every verb routes through these so a row's shape
	// can never drift between the workspace, the drawer and the roster.
	const projectRow = (project: TwinTaskProject, role: TaskRole): TaskProject => {
		const live = taskItems.filter((task) => task.projectId === project.id && !task.deletedAt);
		return {
			id: project.id,
			name: project.name,
			role,
			creatorId: project.creatorId,
			completedAt: project.completedAt,
			createdAt: project.createdAt,
			updatedAt: project.updatedAt,
			taskCount: live.length,
			openCount: live.filter((task) => !task.done).length
		};
	};
	const taskRow = (task: TwinTask): TaskItem => {
		const project = taskProjects.find((p) => p.id === task.projectId)!;
		const subtasks = taskSubtasks.filter((subtask) => subtask.taskId === task.id);
		return {
			id: task.id,
			projectId: task.projectId,
			projectName: project.name,
			creatorId: task.creatorId,
			creatorName: nameOf(task.creatorId),
			assignedTo: task.assignedTo,
			assigneeName: nameOf(task.assignedTo),
			title: task.title,
			notes: task.notes,
			priority: task.priority,
			dueAt: task.dueAt,
			done: task.done,
			doneAt: task.doneAt,
			createdAt: task.createdAt,
			updatedAt: task.updatedAt,
			commentCount: taskComments.filter((comment) => comment.taskId === task.id).length,
			subtaskCount: subtasks.length,
			subtaskDone: subtasks.filter((subtask) => subtask.done).length
		};
	};
	const inviteRow = (invite: TwinInvite): TaskInvite => ({
		id: invite.id,
		projectId: invite.projectId,
		projectName: taskProjects.find((p) => p.id === invite.projectId)?.name ?? '',
		inviterId: invite.inviterId,
		inviterName: usernameOf(invite.inviterId) ?? '',
		inviteeId: invite.inviteeId,
		expiresAt: invite.expiresAt,
		createdAt: invite.createdAt
	});
	const notificationRow = (row: TwinNotification): NotificationItem => ({
		id: row.id,
		app: row.app,
		type: row.type,
		title: row.title,
		body: row.body,
		payload: clone(row.payload),
		readAt: row.readAt,
		expiresAt: row.expiresAt,
		createdAt: row.createdAt
	});
	const subtaskRow = (subtask: TwinSubtask): TaskSubtask => ({
		id: subtask.id,
		taskId: subtask.taskId,
		title: subtask.title,
		done: subtask.done,
		createdAt: subtask.createdAt
	});
	const commentRow = (comment: TwinComment): TaskComment => ({
		id: comment.id,
		taskId: comment.taskId,
		authorId: comment.authorId,
		authorName: usernameOf(comment.authorId),
		body: comment.body,
		createdAt: comment.createdAt
	});
	const activityRow = (activity: TwinActivity): TaskActivity => ({
		id: activity.id,
		taskId: activity.taskId,
		actorId: activity.actorId,
		actorName: usernameOf(activity.actorId),
		verb: activity.verb,
		detail: activity.detail,
		createdAt: activity.createdAt
	});
	const writeActivity = (taskId: string, actorId: string | null, verb: string, detail: string) => {
		taskActivityLog.push({
			id: activitySeq++,
			taskId,
			actorId,
			verb,
			detail,
			createdAt: tnow()
		});
	};
	const notify = (
		userId: string,
		input: {
			app: string;
			type: string;
			title: string;
			body: string;
			payload: Record<string, unknown>;
			expiresAt?: string;
		}
	) => {
		notificationRows.push({
			id: `twin-notification-${taskSeq++}`,
			userId,
			app: input.app,
			type: input.type,
			title: input.title,
			body: input.body,
			payload: input.payload,
			readAt: null,
			expiresAt: input.expiresAt ?? new Date(clock() + 30 * DAY).toISOString(),
			createdAt: tnow()
		});
	};
	const notifyAssignment = (task: TwinTask) => {
		if (!task.assignedTo) return;
		const project = taskProjects.find((p) => p.id === task.projectId)!;
		notify(task.assignedTo, {
			app: 'tasks',
			type: 'task.assigned',
			title: `📋 ${task.title}`,
			body: `${escapeHtml(task.title)} in ${escapeHtml(project.name)}`,
			payload: { url: `/tasks?task=${task.id}`, task: task.id }
		});
	};
	const computeStats = (scoped: TwinTask[], timezone?: string): TaskStats => {
		const zone = safeZone(timezone);
		const now = clock();
		const today = zoneDayKey(now, zone);
		const monday = mondayKey(now, zone);
		const stats: TaskStats = { open: 0, dueToday: 0, completedWeek: 0, overdue: 0 };
		for (const task of scoped) {
			if (!task.done) {
				stats.open++;
				if (task.dueAt) {
					const due = zoneDayKey(Date.parse(task.dueAt), zone);
					if (due === today) stats.dueToday++;
					else if (due < today) stats.overdue++;
				}
			} else if (task.doneAt && zoneDayKey(Date.parse(task.doneAt), zone) >= monday) {
				stats.completedWeek++;
			}
		}
		return stats;
	};
	const trimmedName = (what: string, value: string, limit: number): string => {
		const trimmed = String(value ?? '').trim();
		if (!trimmed) throw new AdminApiError(400, `${what} is required`);
		if ([...trimmed].length > limit)
			throw new AdminApiError(400, `${what} must be at most ${limit} characters`);
		return trimmed;
	};
	const validateSize = (what: string, value: string, limit: number) => {
		if (utf8Length(value) > limit)
			throw new AdminApiError(400, `${what} must be at most ${limit} bytes`);
	};
	const validatePriority = (priority: string) => {
		if (!['high', 'medium', 'low', 'none'].includes(priority))
			throw new AdminApiError(400, 'priority must be high, medium, low or none');
	};
	const parseDueAt = (value: string | null | undefined): string | null => {
		if (value === undefined || value === null || value === '') return null;
		const parsed = Date.parse(value);
		if (!Number.isFinite(parsed))
			throw new AdminApiError(400, 'dueAt must be an RFC 3339 timestamp');
		return new Date(parsed).toISOString();
	};
	const sameInstant = (a: string | null, b: string | null): boolean => {
		if (a === null || b === null) return a === b;
		return Date.parse(a) === Date.parse(b);
	};

	// Every task verb resolves the actor through a project membership: the
	// twin's membership IS authorization, exactly like lumen's store. One
	// denial voice (404) for unknown/foreign/soft-deleted; 403 confirms the
	// room but denies the verb (a member trying an admin-only settings verb).
	const build = (actorUsername: string): AdminApi => {
		const actor = identityFor(actorUsername);

		const liveProjects = () =>
			taskProjects.filter(
				(project) => !project.deletedAt && project.members.some((m) => m.userId === actor.id)
			);
		const liveTasks = () => {
			const projectIDs = new Set(liveProjects().map((project) => project.id));
			return taskItems.filter((task) => !task.deletedAt && projectIDs.has(task.projectId));
		};
		const roleOf = (project: TwinTaskProject): TaskRole =>
			project.members.find((member) => member.userId === actor.id)!.role;
		const projectForActor = (projectID: string): TwinTaskProject => {
			const project = taskProjects.find((p) => p.id === projectID && !p.deletedAt);
			if (!project || !project.members.some((m) => m.userId === actor.id))
				throw new AdminApiError(404, 'not found');
			return project;
		};
		const requireProjectAdmin = (project: TwinTaskProject) => {
			if (roleOf(project) !== 'admin') throw new AdminApiError(403, 'forbidden');
		};
		const taskForActor = (taskID: string): TwinTask => {
			const task = taskItems.find((t) => t.id === taskID && !t.deletedAt);
			if (!task) throw new AdminApiError(404, 'not found');
			const project = taskProjects.find((p) => p.id === task.projectId && !p.deletedAt);
			if (!project || !project.members.some((m) => m.userId === actor.id))
				throw new AdminApiError(404, 'not found');
			return task;
		};

		// ---- finance twin (M1): membership is authorization, exactly like
		// lumen's store. Scopes come from the auth user; the seeded 'admin'
		// identity holds the full catalog (the test default). ----
		const actorScopes = (): string[] => users.get(actorUsername)?.scopes ?? [...catalog.keys()];
		const financePermissions = (role: FinanceRole): FinancePermissions => {
			const held = new Set(actorScopes());
			const broad = held.has('finance:read');
			const anyRead =
				broad ||
				held.has('finance:workspace.read') ||
				held.has('finance:plan.read') ||
				held.has('finance:expense.read') ||
				held.has('finance:analysis.read') ||
				held.has('finance:contribution.read');
			return {
				read: anyRead,
				workspaceRead: broad || held.has('finance:workspace.read'),
				planRead: broad || held.has('finance:plan.read'),
				expenseRead: broad || held.has('finance:expense.read'),
				analysisRead: broad || held.has('finance:analysis.read'),
				contributionRead: broad || held.has('finance:contribution.read'),
				planWrite: held.has('finance:plan.write'),
				budgetWrite: held.has('finance:budget.write'),
				expenseWrite: held.has('finance:expense.write'),
				contributionWrite: held.has('finance:contribution.write'),
				workspaceManage: role === 'admin' && held.has('finance:workspace.manage')
			};
		};
		const financeRoleOf = (workspace: TwinFinanceWorkspace): FinanceRole =>
			workspace.members.find((member) => member.userId === actor.id)!.role;
		const financeForActor = (workspaceID: string): TwinFinanceWorkspace => {
			const workspace = financeWorkspaces.find((w) => w.id === workspaceID && !w.archivedAt);
			if (!workspace || !workspace.members.some((m) => m.userId === actor.id))
				throw new AdminApiError(404, 'not found');
			return workspace;
		};
		const financeTimezone = (raw: string | undefined, fallback: string): string => {
			const zone = raw?.trim() || fallback;
			try {
				new Intl.DateTimeFormat('en-US', { timeZone: zone });
			} catch {
				throw new AdminApiError(400, `unknown timezone "${zone}"`);
			}
			return zone;
		};
		const requireFinanceAdmin = (workspace: TwinFinanceWorkspace) => {
			if (
				financeRoleOf(workspace) !== 'admin' ||
				!actorScopes().includes('finance:workspace.manage')
			)
				throw new AdminApiError(403, 'finance:workspace.manage required');
		};
		const requireFinanceRead = (workspace: TwinFinanceWorkspace) => {
			if (!financePermissions(financeRoleOf(workspace)).read)
				throw new AdminApiError(403, 'a finance read scope is required');
		};
		const requireFinanceAnalysisRead = (workspace: TwinFinanceWorkspace) => {
			if (!financePermissions(financeRoleOf(workspace)).analysisRead)
				throw new AdminApiError(403, 'finance:read or finance:analysis.read required');
		};
		const requireFinanceWorkspaceRead = (workspace: TwinFinanceWorkspace) => {
			if (!financePermissions(financeRoleOf(workspace)).workspaceRead)
				throw new AdminApiError(403, 'finance:workspace.read required');
		};
		const financeRow = (workspace: TwinFinanceWorkspace): FinanceWorkspace => {
			const role = financeRoleOf(workspace);
			return {
				id: workspace.id,
				name: workspace.name,
				defaultCurrency: workspace.defaultCurrency,
				timezone: workspace.timezone,
				role,
				version: workspace.version,
				createdAt: workspace.createdAt,
				archivedAt: workspace.archivedAt,
				permissions: financePermissions(role)
			};
		};
		const financeMemberRow = (member: TwinFinanceMember): FinanceMember => {
			const person = identityById(member.userId);
			return {
				userId: member.userId,
				username: person?.username ?? '',
				name: person?.name ?? '',
				role: member.role,
				invitedBy: member.invitedBy,
				joinedAt: member.joinedAt
			};
		};
		const financeAdmins = (workspace: TwinFinanceWorkspace) =>
			workspace.members.filter((member) => member.role === 'admin').length;

		const financeDay = (value: string) => new Date(`${value}T00:00:00Z`);
		const financeKey = (value: Date) => value.toISOString().slice(0, 10);
		const financeDate = (field: string, value: string): string => {
			const parsed = financeDay(value);
			if (
				!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
				Number.isNaN(parsed.getTime()) ||
				financeKey(parsed) !== value
			)
				throw new AdminApiError(400, `${field} must be a date (YYYY-MM-DD)`);
			return value;
		};
		const financeAddMonths = (start: Date, months: number): Date => {
			const year = start.getUTCFullYear();
			const month = start.getUTCMonth() + months;
			const first = new Date(Date.UTC(year, month, 1));
			const lastDay = new Date(
				Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)
			).getUTCDate();
			return new Date(
				Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(start.getUTCDate(), lastDay))
			);
		};
		const financeNextStart = (start: Date, recurrence: FinancePlan['recurrence']): Date => {
			switch (recurrence) {
				case 'weekly':
					return new Date(start.getTime() + 7 * DAY);
				case 'monthly':
					return financeAddMonths(start, 1);
				case 'quarterly':
					return financeAddMonths(start, 3);
				case 'semiannual':
					return financeAddMonths(start, 6);
				case 'yearly':
					return financeAddMonths(start, 12);
				default:
					throw new AdminApiError(400, 'recurrence is required');
			}
		};
		const financeStartAt = (
			anchor: Date,
			recurrence: FinancePlan['recurrence'],
			n: number
		): Date => {
			switch (recurrence) {
				case 'weekly':
					return new Date(anchor.getTime() + n * 7 * DAY);
				case 'monthly':
					return financeAddMonths(anchor, n);
				case 'quarterly':
					return financeAddMonths(anchor, 3 * n);
				case 'semiannual':
					return financeAddMonths(anchor, 6 * n);
				case 'yearly':
					return financeAddMonths(anchor, 12 * n);
				default:
					throw new AdminApiError(400, 'recurrence is required');
			}
		};
		const financePlanForActor = (planID: string) => {
			for (const workspace of financeWorkspaces) {
				if (workspace.archivedAt) continue;
				const plan = workspace.plans.find((row) => row.id === planID && row.status === 'active');
				if (plan && workspace.members.some((member) => member.userId === actor.id))
					return { workspace, plan };
			}
			throw new AdminApiError(404, 'not found');
		};
		/** Lifecycle gates must see ARCHIVED rows too; financePlanForActor only
		 *  resolves live plans (reads and normal writes). */
		const financePlanById = (planID: string): TwinFinancePlan | undefined => {
			for (const workspace of financeWorkspaces) {
				const plan = workspace.plans.find((row) => row.id === planID);
				if (plan) return plan;
			}
			return undefined;
		};
		const financePeriodForActor = (periodID: string) => {
			for (const workspace of financeWorkspaces) {
				if (workspace.archivedAt) continue;
				if (!workspace.members.some((member) => member.userId === actor.id)) continue;
				for (const plan of workspace.plans) {
					if (plan.status !== 'active') continue;
					const period = plan.periods.find((row) => row.id === periodID);
					if (period) return { workspace, plan, period };
				}
			}
			throw new AdminApiError(404, 'not found');
		};
		const financePlanRow = (plan: TwinFinancePlan): FinancePlan => ({
			id: plan.id,
			workspaceId: plan.workspaceId,
			name: plan.name,
			scheduleType: plan.scheduleType,
			recurrence: plan.recurrence,
			startsOn: plan.startsOn,
			endsOn: plan.endsOn,
			currency: plan.currency,
			budgetCopyMode: plan.budgetCopyMode,
			targetMinor: plan.targetMinor,
			targetDate: plan.targetDate,
			status: plan.status,
			version: plan.version,
			createdAt: plan.createdAt
		});
		/** The optional plan funding target (M9): 0/empty clears, matching
		 *  lumen's normalizePlanTarget; negatives and bad dates are 400s. */
		const financePlanTarget = (
			targetMinor: number | null | undefined,
			targetDate: string | null | undefined
		): { targetMinor: number | null; targetDate: string | null } => {
			let minor = targetMinor ?? null;
			if (minor !== null) {
				if (!Number.isInteger(minor) || minor < 0)
					throw new AdminApiError(400, 'target amount must be a non-negative integer');
				if (minor === 0) minor = null;
			}
			let date: string | null = null;
			if (targetDate !== null && targetDate !== undefined && String(targetDate).trim() !== '')
				date = financeDate('target date', targetDate);
			return { targetMinor: minor, targetDate: date };
		};
		/** The one sub-item invariant: the parent line's amount IS the sum of
		 *  its allocations, recomputed on every child write (lumen's
		 *  syncBudgetLineTotalTx), and its version bumps with the write. */
		const financeSyncBudgetLine = (line: FinanceBudgetLine) => {
			line.subItems.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
			line.amountMinor = line.subItems.reduce((sum, item) => sum + item.amountMinor, 0);
			line.version++;
		};
		const financeBudgetLineRow = (line: FinanceBudgetLine): FinanceBudgetLine => ({
			...line,
			subItems: line.subItems.map((item) => ({ ...item }))
		});
		const financeSubItemForActor = (id: string) => {
			for (const workspace of financeWorkspaces) {
				for (const plan of workspace.plans) {
					for (const period of plan.periods) {
						for (const line of period.lines) {
							const item = line.subItems.find((row) => row.id === id);
							if (!item) continue;
							if (!workspace.members.some((member) => member.userId === actor.id))
								throw new AdminApiError(404, 'not found');
							return { period, line, item };
						}
					}
				}
			}
			throw new AdminApiError(404, 'not found');
		};
		/** An expense item's `subItemId` is the CATALOG id and must be
		 *  allocated to the item category in the expense's period. When the
		 *  category HAS allocations, a free-text item (no subItemId) is
		 *  rejected: the allocation is the only truthful detail. With no
		 *  allocations, free-text stays allowed and a subItemId is rejected.
		 *  A malformed id is a bad REQUEST (400), never a missing row (404),
		 *  and whitespace-only ids count as absent (lumen's TrimSpace rule).
		 *  Only NEW links face this rule: a metadata-only PATCH preserves the
		 *  historical links an expense already carries, allocation or not. */
		const financeExpenseSubItem = (
			plan: TwinFinancePlan,
			periodID: string,
			categoryID: string,
			subItemID: string | null | undefined
		): TwinFinanceCategoryItem | null => {
			if (subItemID !== null && subItemID !== undefined && typeof subItemID !== 'string')
				throw new AdminApiError(400, 'item sub-item is malformed');
			const subItemKey = (subItemID ?? '').trim();
			const period = plan.periods.find((row) => row.id === periodID);
			if (!subItemKey) {
				const hasAllocations = period?.lines.some(
					(line) => line.categoryId === categoryID && line.subItems.length > 0
				);
				if (hasAllocations)
					throw new AdminApiError(
						400,
						'item sub-item is required for a category allocated in this period'
					);
				return null;
			}
			const allocated = period?.lines.some(
				(line) =>
					line.categoryId === categoryID &&
					line.subItems.some((item) => item.categoryItemId === subItemKey)
			);
			const catalog = financeCategoryItems.find(
				(row) => row.id === subItemKey && row.categoryId === categoryID
			);
			if (!catalog || !allocated)
				throw new AdminApiError(
					400,
					'item sub-item is not allocated to this category in this period'
				);
			return catalog;
		};
		const financePeriodRow = (period: TwinFinancePeriod, timezone: string): FinancePeriod => {
			const today = zoneDayKey(clock(), safeZone(timezone));
			const status =
				period.endsOn < today ? 'past' : period.startsOn > today ? 'upcoming' : 'current';
			return {
				id: period.id,
				planId: period.planId,
				startsOn: period.startsOn,
				endsOn: period.endsOn,
				plannedIncomeMinor: period.plannedIncomeMinor,
				version: period.version,
				status
			};
		};
		const financeCategoryRow = (category: FinanceCategory): FinanceCategory => ({ ...category });
		/** TECH_SPEC §5.8: spent sums ITEM amounts, never the basket's
		 *  denormalized total — the item rows are the ledger truth. */
		const financeSpentOf = (expenses: FinanceExpense[]): number =>
			expenses.reduce((sum, expense) => sum + financeExpenseItemSum(expense.items), 0);
		/** The twin's ONE loan-payment formula (plan and workspace analysis):
		 *  a loan that is overpaid (positive balance → outstanding <= 0) or
		 *  planned at zero/missing resolves to 0; otherwise the planned amount
		 *  caps at the outstanding balance (lumen: max(outstanding, 0)). */
		const financeLoanPayment = (outstandingMinor: number, plannedMinor: number): number =>
			outstandingMinor <= 0 || plannedMinor <= 0 ? 0 : Math.min(plannedMinor, outstandingMinor);
		/** The derived amortization table, mirroring lumen's loanSchedule:
		 *  a payment that does not cover the month's interest is ONE finite
		 *  negative-amortization row (closing grows); payment 0 has no
		 *  schedule; the normal path caps at 600 rows and flags truncation. */
		const financeLoanSchedule = (
			outstandingMinor: number,
			paymentMinor: number,
			rateBps: number
		): { schedule: FinanceLoanInstallment[]; truncated: boolean } => {
			const schedule: FinanceLoanInstallment[] = [];
			if (outstandingMinor <= 0 || paymentMinor <= 0) return { schedule, truncated: false };
			const monthly = rateBps / 10000 / 12;
			const firstInterest = Math.round(outstandingMinor * monthly);
			if (paymentMinor <= firstInterest) {
				schedule.push({
					number: 1,
					openingMinor: outstandingMinor,
					paymentMinor,
					principalMinor: paymentMinor - firstInterest,
					interestMinor: firstInterest,
					closingMinor: outstandingMinor + firstInterest - paymentMinor
				});
				return { schedule, truncated: false };
			}
			let opening = outstandingMinor;
			for (let n = 1; n <= 600 && opening > 0; n++) {
				const interest = Math.round(opening * monthly);
				const principal = Math.min(paymentMinor - interest, opening);
				const closing = opening - principal;
				schedule.push({
					number: n,
					openingMinor: opening,
					paymentMinor: principal + interest,
					principalMinor: principal,
					interestMinor: interest,
					closingMinor: closing
				});
				opening = closing;
			}
			return { schedule, truncated: opening > 0 };
		};
		const financeBudgetRow = (period: TwinFinancePeriod, timezone: string): FinanceBudget => {
			const allocated = period.lines.reduce((sum, line) => sum + line.amountMinor, 0);
			return {
				period: financePeriodRow(period, timezone),
				lines: period.lines.map(financeBudgetLineRow),
				plannedIncomeMinor: period.plannedIncomeMinor,
				allocatedMinor: allocated,
				unallocatedMinor: period.plannedIncomeMinor - allocated,
				spentMinor: 0,
				plannedSavingsMinor: 0,
				fundedMinor: 0,
				savingsExpectedMinor: 0
			};
		};
		const financeCreatePeriod = (
			plan: TwinFinancePlan,
			start: Date,
			end: Date
		): TwinFinancePeriod => ({
			id: `twin-fin-per-${financeSeq++}`,
			planId: plan.id,
			startsOn: financeKey(start),
			endsOn: financeKey(end),
			plannedIncomeMinor: 0,
			version: 1,
			status: 'upcoming',
			lines: []
		});
		const financeCopyInto = (
			plan: TwinFinancePlan,
			from: TwinFinancePeriod,
			to: TwinFinancePeriod,
			mergeOnly: boolean
		): { created: number; skipped: number } => {
			if (!mergeOnly && plan.budgetCopyMode === 'none') return { created: 0, skipped: 0 };
			if (!mergeOnly || to.plannedIncomeMinor === 0)
				to.plannedIncomeMinor = from.plannedIncomeMinor;
			let created = 0;
			let skipped = 0;
			for (const line of from.lines) {
				if (!mergeOnly && plan.budgetCopyMode === 'recurring_only') {
					if (line.kind === 'expense') {
						const category = plan.categories.find((row) => row.id === line.categoryId);
						if (!category?.recurring) continue;
					} else if (!line.recurring) continue;
				}
				const exists = to.lines.some(
					(row) =>
						row.kind === line.kind &&
						row.categoryId === line.categoryId &&
						row.accountId === line.accountId
				);
				if (exists) {
					skipped++;
					continue;
				}
				const copy: FinanceBudgetLine = {
					...line,
					id: `twin-fin-line-${financeSeq++}`,
					periodId: to.id,
					version: 1,
					subItems: line.subItems.map((item) => ({
						...item,
						id: `twin-fin-sub-${financeSeq++}`,
						periodId: to.id,
						version: 1
					}))
				};
				// Re-derive from the TARGET allocations, never the source line's
				// copied amount (lumen's copyBudgetSubitemsTx does the same): a
				// source edited between the line copy and its allocations must
				// not poison the new period. The bump also invalidates a client
				// holding the copy's first version.
				if (copy.subItems.length > 0) financeSyncBudgetLine(copy);
				to.lines.push(copy);
				created++;
			}
			return { created, skipped };
		};
		/** Latest period containing `dueOn` (lumen orders target lookups by
		 *  starts_on DESC, so overlapping windows resolve to the newest). */
		const financePeriodContaining = (plan: TwinFinancePlan | undefined, dueOn: string) => {
			let found: TwinFinancePeriod | undefined;
			if (!plan) return found;
			for (const period of plan.periods) {
				if (period.startsOn <= dueOn && period.endsOn >= dueOn) found = period;
			}
			return found;
		};
		/** Rows generated before the target plan had periods carry NULL and
		 *  would undercount the target budget forever — lumen backfills them
		 *  inside EnsurePeriods (backfillContributionTargetPeriodsTx). */
		const financeBackfillTargetPeriods = (plan: TwinFinancePlan) => {
			for (const row of financeContributions) {
				if (row.targetPlanId !== plan.id || row.targetPeriodId !== null) continue;
				const period = financePeriodContaining(plan, row.dueOn);
				if (period) row.targetPeriodId = period.id;
			}
		};
		const financeEnsurePlanPeriods = (
			plan: TwinFinancePlan,
			workspace: TwinFinanceWorkspace,
			throughKey: string
		): number => {
			if (plan.scheduleType !== 'recurring' || !plan.recurrence) {
				financeBackfillTargetPeriods(plan);
				return 0;
			}
			const target = financeDay(throughKey);
			const anchor = financeDay(plan.startsOn);
			let created = 0;
			for (let n = plan.periods.length; ; n++) {
				const start = financeStartAt(anchor, plan.recurrence, n);
				if (start > target) break;
				if (plan.endsOn && financeKey(start) > plan.endsOn) break;
				const next = financeStartAt(anchor, plan.recurrence, n + 1);
				let end = new Date(next.getTime() - DAY);
				if (plan.endsOn && financeKey(end) > plan.endsOn) end = financeDay(plan.endsOn);
				const previous = plan.periods[plan.periods.length - 1];
				const period = financeCreatePeriod(plan, start, end);
				if (previous) financeCopyInto(plan, previous, period, false);
				plan.periods.push(period);
				created++;
			}
			financeBackfillTargetPeriods(plan);
			return created;
		};
		const twinTransfer = (
			workspace: TwinFinanceWorkspace,
			from: FinanceAccount,
			to: FinanceAccount,
			amount: number,
			occurredOn: string,
			description: string,
			clientId?: string
		): FinanceLedgerEntry[] => {
			const transferId = `twin-fin-transfer-${financeSeq++}`;
			const date = occurredOn || zoneDayKey(clock(), workspace.timezone);
			const source: FinanceLedgerEntry = {
				id: `twin-fin-led-${financeSeq++}`,
				workspaceId: workspace.id,
				accountId: from.id,
				kind: 'transfer',
				amountMinor: -amount,
				currency: from.currency,
				occurredOn: date,
				description,
				expenseId: null,
				planId: null,
				contributionId: null,
				transferId,
				counterAccountId: to.id,
				clientId: clientId ?? null,
				createdBy: actor.id,
				createdAt: tnow()
			};
			const target: FinanceLedgerEntry = {
				...source,
				id: `twin-fin-led-${financeSeq++}`,
				accountId: to.id,
				amountMinor: amount,
				currency: to.currency,
				counterAccountId: from.id,
				clientId: null
			};
			workspace.ledger.push(source, target);
			from.balanceMinor -= amount;
			to.balanceMinor += amount;
			return [source, target];
		};
		const today2 = (workspace: TwinFinanceWorkspace) =>
			zoneDayKey(clock(), safeZone(workspace.timezone));
		const requireFinanceWrite = (scope: string) => {
			if (!actorScopes().includes(scope)) throw new AdminApiError(403, `${scope} required`);
		};
		const financeAccountForActor = (accountID: string) => {
			for (const workspace of financeWorkspaces) {
				if (workspace.archivedAt) continue;
				if (!workspace.members.some((member) => member.userId === actor.id)) continue;
				const account = workspace.accounts.find((row) => row.id === accountID && !row.archivedAt);
				if (account) return { workspace, account };
			}
			throw new AdminApiError(404, 'not found');
		};
		const financeWorkspaceOfPlan = (planID: string) => {
			for (const workspace of financeWorkspaces) {
				if (workspace.archivedAt) continue;
				const plan = workspace.plans.find((row) => row.id === planID && row.status === 'active');
				if (plan) return { workspace, plan };
			}
			throw new AdminApiError(404, 'not found');
		};
		const financeCadenceDates = (
			startsOn: string,
			cadence: FinanceLinkCadence,
			endsOn: string | null,
			through: string
		): string[] => {
			const start = financeDay(startsOn);
			const out: string[] = [];
			for (let n = 0; n < 5000; n++) {
				let due: Date;
				switch (cadence) {
					case 'one_off':
						if (n > 0) return out;
						due = start;
						break;
					case 'weekly':
						due = new Date(start.getTime() + n * 7 * DAY);
						break;
					case 'monthly':
						due = financeAddMonths(start, n);
						break;
					case 'quarterly':
						due = financeAddMonths(start, 3 * n);
						break;
					case 'semiannual':
						due = financeAddMonths(start, 6 * n);
						break;
					case 'yearly':
						due = financeAddMonths(start, 12 * n);
						break;
					default:
						return out;
				}
				const key = financeKey(due);
				if (key > through) return out;
				if (endsOn && key > endsOn) return out;
				out.push(key);
				if (cadence === 'one_off') return out;
			}
			return out;
		};
		/** Opaque keyset cursor for the contribution list — mirrors lumen's
		 *  base64`(dueOn, id)` pair so a page can resume strictly after the last
		 *  row without offset drift. */
		const financeContributionCursor = (row: FinanceContribution): string =>
			btoa(`${row.dueOn}|${row.id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		const parseFinanceContributionCursor = (raw: string): { dueOn: string; id: string } => {
			try {
				const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
				const decoded = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
				const [dueOn, id, extra] = decoded.split('|');
				if (
					extra !== undefined ||
					!dueOn ||
					!id ||
					!/^\d{4}-\d{2}-\d{2}$/.test(dueOn) ||
					Number.isNaN(financeDay(dueOn).getTime())
				)
					throw new Error('bad cursor');
				return { dueOn, id };
			} catch {
				throw new AdminApiError(400, 'invalid cursor');
			}
		};
		/** Pause/complete/unlink cancel only FUTURE planned rows; overdue rows
		 *  stay settle-able and confirmed history is never touched. */
		const financeCancelFuturePlanned = (link: TwinFinanceLink, workspace: TwinFinanceWorkspace) => {
			const today = today2(workspace);
			for (let i = financeContributions.length - 1; i >= 0; i--) {
				const row = financeContributions[i];
				if (row.linkId !== link.id) continue;
				if (row.status === 'planned' && row.dueOn > today) {
					financeContributions.splice(i, 1);
					continue;
				}
				row.linkStatus = link.status;
			}
		};
		const financeEnsureContributions = (sourcePlanID: string) => {
			const source = financeWorkspaceOfPlan(sourcePlanID);
			const through = source.plan.periods.reduce(
				(max, period) => (period.endsOn > max ? period.endsOn : max),
				''
			);
			if (!through) return;
			for (const link of financeLinks) {
				if (link.sourcePlanId !== sourcePlanID || link.status !== 'active') continue;
				for (const dueOn of financeCadenceDates(
					link.startsOn,
					link.cadence,
					link.endsOn,
					through
				)) {
					if (financeContributions.some((row) => row.linkId === link.id && row.dueOn === dueOn))
						continue;
					const sourcePeriod = source.plan.periods.find(
						(period) => period.startsOn <= dueOn && period.endsOn >= dueOn
					);
					if (!sourcePeriod) continue;
					let targetPeriod: TwinFinancePeriod | undefined;
					if (link.targetPlanId) {
						try {
							targetPeriod = financePeriodContaining(
								financeWorkspaceOfPlan(link.targetPlanId).plan,
								dueOn
							);
						} catch {
							targetPeriod = undefined;
						}
					}
					financeContributions.push({
						id: `twin-fin-con-${financeSeq++}`,
						linkId: link.id,
						purpose: link.purpose,
						sourcePlanId: link.sourcePlanId,
						sourcePlanName: link.sourcePlanName,
						sourceWorkspaceId: link.sourceWorkspaceId,
						sourceWorkspaceName: link.sourceWorkspaceName,
						targetPlanId: link.targetPlanId,
						targetPlanName: link.targetPlanName,
						targetWorkspaceId: link.targetWorkspaceId,
						targetWorkspaceName: link.targetWorkspaceName,
						sourcePeriodId: sourcePeriod.id,
						targetPeriodId: targetPeriod?.id ?? null,
						dueOn,
						amountMinor: link.amountMinor,
						currency: link.currency,
						status: 'planned',
						confirmedAt: null,
						createdBy: link.createdBy,
						anonymous: link.anonymous,
						mode: link.mode,
						cadence: link.cadence,
						linkStatus: link.status
					});
				}
			}
		};
		const financeContributionRow = (row: FinanceContribution): FinanceContribution => {
			const sourceWorkspace = financeWorkspaces.find((w) => w.id === row.sourceWorkspaceId);
			const visible =
				!row.anonymous ||
				row.sourceWorkspaceId === row.targetWorkspaceId ||
				(sourceWorkspace?.members.some((member) => member.userId === actor.id) ?? false);
			return { ...row, createdBy: visible ? row.createdBy : null };
		};
		const financeContributionForActor = (id: string) => {
			const row = financeContributions.find((item) => item.id === id);
			if (!row) throw new AdminApiError(404, 'not found');
			const source = financeWorkspaces.find((w) => w.id === row.sourceWorkspaceId && !w.archivedAt);
			const target = financeWorkspaces.find((w) => w.id === row.targetWorkspaceId && !w.archivedAt);
			const sourceMember = source?.members.some((member) => member.userId === actor.id) ?? false;
			const targetMember = target?.members.some((member) => member.userId === actor.id) ?? false;
			if (!sourceMember && !targetMember) throw new AdminApiError(404, 'not found');
			return { row, source, target, sourceMember, targetMember };
		};

		return {
			async login(username, password) {
				if (!username || !password) throw new AdminApiError(401, 'credentials required');
				// mock accepts anything non-empty; lumen actually checks. scopes +
				// mustChange mirror the multi-user row semantics (the legacy
				// permissive login reads as a comfortable admin, as it has since
				// before users existed)
				const u = users.get(username);
				return {
					token: `mock.${seq++}.${btoa(username).slice(0, 8)}`,
					expiresIn: 60 * 60 * 12,
					scopes: u ? [...u.scopes] : [...catalog.keys()],
					mustChange: u?.mustChange ?? false,
					disabled: u?.disabled ?? false
				};
			},

			// ---- setup wizard + user administration (lumen mirror, 2026-11-11) ----
			async setupStatus() {
				return { unclaimed: users.size === 0 };
			},
			async registerFirstAdmin(username, password) {
				if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username))
					throw new AdminApiError(
						400,
						'username must be 2-32 chars: lowercase letters, digits, dot, dash, underscore'
					);
				if (password.length < 10)
					throw new AdminApiError(400, 'password must be at least 10 characters');
				if (users.size > 0) throw new AdminApiError(410, 'setup already completed');
				const id = uid();
				users.set(username, {
					id,
					name: username,
					email: '',
					scopes: [...catalog.keys()],
					mustChange: false,
					disabled: false,
					createdAt: today()
				});
				return {
					token: `mock.${seq++}.${btoa(username).slice(0, 8)}`,
					expiresIn: 60 * 60 * 12,
					scopes: [...catalog.keys()],
					mustChange: false,
					disabled: false
				};
			},
			async whoami() {
				// the twin has no bearer plumbing; first admin answers, as the
				// server would for the account the wizard just minted for
				const [username, u] = [...users.entries()][0] ?? [];
				if (!username) throw new AdminApiError(401, 'unauthorized');
				return {
					username,
					id: u.id,
					scopes: [...u.scopes],
					mustChange: u.mustChange,
					disabled: u.disabled,
					name: u.name,
					email: u.email
				};
			},
			async profile() {
				const [username, u] = [...users.entries()][0] ?? [];
				if (!username) throw new AdminApiError(401, 'unauthorized');
				return {
					id: u.id,
					username,
					name: u.name,
					email: u.email,
					scopes: [...u.scopes],
					mustChange: u.mustChange,
					disabled: u.disabled,
					createdAt: u.createdAt
				};
			},
			async updateProfile(name, email) {
				const [username, u] = [...users.entries()][0] ?? [];
				if (!username) throw new AdminApiError(401, 'unauthorized');
				name = name.trim();
				if (!name || [...name].length > 80)
					throw new AdminApiError(400, 'display name must be 1-80 characters');
				const normalized = email.trim().toLowerCase();
				if (normalized) {
					if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized))
						throw new AdminApiError(400, 'enter a valid email address');
					for (const [other, row] of users) {
						if (other !== username && row.email === normalized)
							throw new AdminApiError(409, 'email already in use');
					}
				}
				u.name = name;
				u.email = normalized;
				return {
					id: u.id,
					username,
					name: u.name,
					email: u.email,
					scopes: [...u.scopes],
					mustChange: u.mustChange,
					disabled: u.disabled,
					createdAt: u.createdAt
				};
			},
			async changePassword(current, next) {
				if (!current) throw new AdminApiError(401, 'invalid credentials');
				if (next.length < 10)
					throw new AdminApiError(400, 'password must be at least 10 characters');
				if (current === next)
					throw new AdminApiError(400, 'the new password must differ from the current one');
				const who = [...users.keys()][0];
				const u = users.get(who);
				if (u) u.mustChange = false;
			},
			async listUsers() {
				return [...users.entries()].map(([username, u]) => ({
					...u,
					username,
					scopes: [...u.scopes]
				}));
			},
			async createUser(username, granted) {
				if (users.has(username)) throw new AdminApiError(409, 'username taken');
				if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username))
					throw new AdminApiError(
						400,
						'username must be 2-32 chars: lowercase letters, digits, dot, dash, underscore'
					);
				// the catalog is the assignable vocabulary — the FK's twin
				for (const sc of granted) {
					if (!catalog.has(sc)) throw new AdminApiError(400, `unknown scope: ${sc}`);
				}
				// lumen GENERATES the temp server-side (syllable form, once in the
				// response); the twin forges the same shape without pretending to
				// the crypto entropy — what matters to callers is the contract
				const temp =
					Array.from({ length: 4 }, (_, i) => TW[(seq + i * 3) % TW.length]).join('-') +
					'-' +
					String(1000 + ((seq * 7919) % 9000));
				const id = uid();
				users.set(username, {
					id,
					name: username,
					email: '',
					scopes: [...granted],
					mustChange: true,
					disabled: false,
					createdAt: today()
				});
				return {
					username,
					id,
					name: username,
					email: '',
					scopes: [...granted],
					mustChange: true,
					disabled: false,
					createdAt: today(),
					tempPassword: temp
				};
			},
			async updateUserScopes(username, granted) {
				const u = users.get(username);
				if (!u) throw new AdminApiError(404, 'no such user');
				for (const sc of granted) {
					if (!catalog.has(sc)) throw new AdminApiError(400, `unknown scope: ${sc}`);
				}
				u.scopes = [...granted];
				return { username, scopes: [...u.scopes], tokenVersion: seq++ };
			},
			async revokeSessions(username) {
				const u = users.get(username);
				if (!u) throw new AdminApiError(404, 'no such user');
				// the revocation lever, mirrored (the twin has no real tokens to
				// kill — the bump is the contract, not the mechanism)
				return { username, scopes: [...u.scopes], tokenVersion: seq++ };
			},
			async forcePasswordChange(username) {
				const u = users.get(username);
				if (!u) throw new AdminApiError(404, 'no such user');
				u.mustChange = true;
				return { username, mustChange: true };
			},
			async setUserDisabled(username, disabled) {
				const u = users.get(username);
				if (!u) throw new AdminApiError(404, 'no such user');
				u.disabled = disabled;
				return { username, scopes: [...u.scopes], tokenVersion: disabled ? seq++ : 0 };
			},
			async deleteUser(username) {
				if (!users.delete(username)) throw new AdminApiError(404, 'no such user');
			},
			async listScopes() {
				return [...catalog.entries()].map(([scope, description]) => ({ scope, description }));
			},
			async addScope(scope, description) {
				if (!/^[a-z]+:[a-z]+$/.test(scope))
					throw new AdminApiError(400, 'scope must be <domain>:<verb>, lowercase');
				if (!description.trim())
					throw new AdminApiError(400, 'scope must be <domain>:<verb>, lowercase');
				catalog.set(scope, description);
				return { scope, description };
			},
			async deleteScope(scope) {
				const holders = [...users.values()].filter((u) => u.scopes.includes(scope)).length;
				if (holders > 0)
					throw new AdminApiError(
						409,
						`scope still assigned to ${holders} user(s) — unassign first`
					);
				if (!catalog.delete(scope)) throw new AdminApiError(404, 'no such scope');
			},
			async resetUserPassword(username) {
				const u = users.get(username);
				if (!u) throw new AdminApiError(404, 'no such user');
				u.mustChange = true;
				return { tempPassword: `reset-${seq++}-temp-word-0000` };
			},
			async logout() {
				// mock era: nothing verifies tokens, so there is nothing to revoke —
				// resolves; Phase B this bumps lumen's token_version for real
			},

			// ---- the passkey round (C1): the mock's in-memory passkey ----
			async authMethods() {
				return { methods: ['password', 'passkey'] };
			},
			async passkeyLoginBegin() {
				// a mock "challenge": the browser never parses it for truth —
				// the real ceremony is lumen's; the mock returns a stable shape
				return {
					state: 'mock-passkey-login-state',
					options: { publicKey: { challenge: 'bW9jaw', rpId: 'mock' } }
				};
			},
			async passkeyLoginFinish() {
				// the mock's roster has no WebAuthn rows — the ceremony is
				// lumen's; the mock grants the FIRST mock user if one exists
				const first = users.entries().next();
				if (first.done) throw new AdminApiError(401, 'invalid credentials');
				const [username, row] = first.value;
				return {
					token: `mock-passkey-token-${username}`,
					expiresIn: 3600,
					scopes: row.scopes,
					mustChange: row.mustChange,
					disabled: row.disabled
				};
			},
			async passkeyRegisterBegin() {
				return {
					state: 'mock-passkey-register-state',
					options: { publicKey: { challenge: 'bW9jaw', rpId: 'mock' } }
				};
			},
			async passkeyRegisterFinish(_state, label) {
				return {
					passkey: {
						id: `mock-passkey-${label || 'default'}`,
						label: label || 'passkey',
						createdAt: 'mock'
					}
				};
			},
			async passkeys() {
				return {
					passkeys: [
						{ id: 'mock-passkey-1', label: 'mock passkey', createdAt: 'mock', lastUsedAt: '' }
					]
				};
			},
			async passkeyDelete() {
				// the mock's roster is static; the real verb hits lumen's row
			},

			async listPosts({ status, tag, from, to, sort = 'updated', dir = 'desc', page } = {}) {
				const sum = (p: PostDetailAdmin): PostSummaryAdmin => ({
					slug: p.slug,
					title: p.title,
					subtitle: p.subtitle,
					status: p.status,
					createdAt: p.createdAt,
					publishedAt: p.publishedAt,
					updatedAt: p.updatedAt,
					rev: p.rev
				});
				const filtered = posts
					.filter(
						(p) =>
							(!status || p.status === status) &&
							// OR semantics on tags, mirroring the public list contract
							(!tag?.length || p.tags.some((t) => tag.includes(t))) &&
							// inclusive editorial-date window (ISO compares lexicographically)
							(!from || p.date >= from) &&
							(!to || p.date <= to)
					)
					.sort((a, b) => {
						const key = (p: PostDetailAdmin) =>
							sort === 'title'
								? p.title.toLowerCase()
								: sort === 'created'
									? p.createdAt
									: sort === 'published'
										? (p.publishedAt ?? '') // never-published sink to the tail
										: p.updatedAt;
						const cmp = key(a).localeCompare(key(b));
						return dir === 'asc' ? cmp : -cmp;
					})
					.map(sum);
				return paged(filtered, page ?? 1, POSTS_PAGE_SIZE);
			},

			async getPost(slug) {
				return clone(find(slug));
			},

			async createPost(draft) {
				if (posts.some((p) => p.slug === draft.slug))
					throw new AdminApiError(409, `slug exists: ${draft.slug}`);
				const created: PostDetailAdmin = {
					...clone(draft),
					status: 'draft',
					readTime: Math.max(1, Math.round(draft.content.split(/\s+/).length / 200)),
					rev: 1,
					createdAt: now(),
					publishedAt: null,
					updatedAt: now()
				};
				posts.push(created);
				return clone(created);
			},

			async updatePost(slug, draft, rev) {
				const p = find(slug);
				// CAS: optimistic lock, exactly like lumen §8's rev-checked PUT.
				if (p.rev !== rev)
					throw new AdminApiError(409, `conflict: expected rev ${rev}, current ${p.rev}`);
				Object.assign(p, clone(draft), { rev: p.rev + 1, updatedAt: now() });
				p.readTime = Math.max(1, Math.round(draft.content.split(/\s+/).length / 200));
				return clone(p);
			},

			async publishPost(slug) {
				const p = find(slug);
				// the §2 unit of work, mocked: preview default + status flip. Reachable
				// from draft or unpublished ONLY — the §4 state machine has no other
				// inbound edge and none out of published back to draft.
				if (p.status === 'published') return clone(p); // idempotent republish
				if (!p.preview)
					p.preview =
						p.content
							.replace(/^#.*$/m, '')
							.trim()
							.split(/\n\s*\n/)[0] ?? '';
				p.status = 'published';
				p.publishedAt = now();
				p.rev += 1;
				p.updatedAt = now();
				return clone(p);
			},

			async unpublishPost(slug) {
				const p = find(slug);
				// §4 state machine: published → unpublished (terminal-ish). A post
				// never travels back to draft once it has shipped.
				if (p.status !== 'published')
					throw new AdminApiError(409, `only a published post can be unpublished (is ${p.status})`);
				p.status = 'unpublished';
				p.rev += 1;
				p.updatedAt = now();
				return clone(p);
			},

			async deletePost(slug) {
				posts = posts.filter((p) => p.slug !== slug);
			},

			async listPhotos({
				collections,
				gallery,
				from,
				to,
				sort = 'created',
				dir = 'desc',
				page
			} = {}) {
				const filtered = photos
					.filter(
						(p) =>
							(!collections?.length ||
								collections.some((c) =>
									c === 'uncategorized' ? p.collection === null : p.collection === c
								)) &&
							(gallery === undefined || p.gallery === gallery) &&
							// inclusive window on the day portion (ISO compares lexicographically)
							(!from || p.createdAt.slice(0, 10) >= from) &&
							(!to || p.createdAt.slice(0, 10) <= to)
					)
					.sort((a, b) => {
						const key = (p: AdminPhoto) =>
							sort === 'title'
								? p.alt.toLowerCase()
								: sort === 'collection'
									? (p.collection ?? '')
									: p.createdAt;
						const cmp = key(a).localeCompare(key(b));
						return dir === 'asc' ? cmp : -cmp;
					});
				const env = paged(filtered, page ?? 1, PHOTOS_PAGE_SIZE);
				return { ...env, items: env.items.map(clone) };
			},

			async addPhoto(p) {
				// the relay's shape is a LIVE-transport verb: the twin has no upstream
				// to stream into, so a body arriving here is a routing bug
				if ('body' in p) throw new AdminApiError(501, 'stream forwarding is a relay concern');
				// bytes land verbatim (the Blob, undecoded) — the twin cannot probe
				// dimensions, so the placeholder dims stand in; lumen's decode is
				// the only truth the panel ever reads in real mode.
				// The exif field: the twin stores what the client captured — the
				// ALLOWLIST lives in lumen (the twin is the wire's SHAPE, not its
				// policy; the panel reads it identically either way).
				const id = `m${seq++}`;
				mediaStore.set(id, p.file);
				const created: AdminPhoto = {
					id,
					src: `/api/media/${id}`,
					alt: p.name.replace(/\.[^.]+$/, ''),
					width: 1600,
					height: 1200,
					exif: p.exif ?? null,
					// fresh captures start private & uncategorized — curation is deliberate
					gallery: false,
					collection: null,
					createdAt: now()
				};
				photos = [created, ...photos];
				return clone(created);
			},

			async updatePhoto(id, patch) {
				const p = photos.find((x) => x.id === id);
				if (!p) throw new AdminApiError(404, `photo not found: ${id}`);
				if (patch.alt !== undefined) p.alt = patch.alt;
				if (patch.gallery !== undefined) p.gallery = patch.gallery;
				if (patch.collection !== undefined) {
					if (patch.collection !== null && !collections.has(patch.collection))
						throw new AdminApiError(400, `unknown collection: ${patch.collection}`);
					p.collection = patch.collection;
				}
				return clone(p);
			},

			async getPhoto(id) {
				const p = photos.find((x) => x.id === id);
				if (!p) throw new AdminApiError(404, `photo not found: ${id}`);
				return clone(p);
			},

			async listPhotoReferences(id) {
				const p = photos.find((x) => x.id === id);
				if (!p) throw new AdminApiError(404, `photo not found: ${id}`);
				// the honest Phase-A stand-in for lumen's content scan: substring
				// over raw markdown — embeds keep src verbatim by doctrine
				return posts
					.filter((post) => post.content.includes(p.src))
					.map((post) => ({ slug: post.slug, title: post.title }));
			},

			async deletePhoto(id) {
				const i = photos.findIndex((x) => x.id === id);
				if (i === -1) throw new AdminApiError(404, `photo not found: ${id}`);
				photos.splice(i, 1);
				// mediaStore bytes deliberately KEPT — the GC-window semantics of
				// Phase B (object survives until lifecycle sweep) made tangible
			},

			async listCollections() {
				return [...collections]
					.map((name) => ({ name, photos: photos.filter((p) => p.collection === name).length }))
					.sort((a, b) => b.photos - a.photos || a.name.localeCompare(b.name));
			},

			async createCollection(raw) {
				const name = slugify(String(raw ?? '')).slice(0, 32);
				if (!name) throw new AdminApiError(400, 'collection name has no letters or digits');
				if (collections.has(name)) throw new AdminApiError(409, `collection exists: ${name}`);
				collections.add(name);
				return { name, photos: 0 };
			},

			async listTags() {
				// Every vocabulary name appears — unused tags at 0, `featured`
				// carried for the desk (the PUBLIC widget's posts>0 rule lives in
				// lumen's read; the desk shows the whole truth either way).
				return [...vocab.keys()]
					.map(tagRow)
					.sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name));
			},

			async listNewestTags() {
				// lumen `?order=newest`: created_at DESC, mirrors the wire shape 1:1.
				return [...vocab.keys()].map(tagRow).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
			},

			async searchTags(qRaw, page, pageSize) {
				// The lumen engine is fuzzy; the twin approximates it case-insensitively:
				// prefix matches rank first, then contains matches, names stable-sorted
				// within each rank tier. total = full match count, honest paging.
				const needle = String(qRaw ?? '')
					.trim()
					.toLowerCase();
				const prefixes: string[] = [];
				const contains: string[] = [];
				for (const name of vocab.keys()) {
					const k = name.toLowerCase();
					if (k.startsWith(needle)) prefixes.push(name);
					else if (k.includes(needle)) contains.push(name);
				}
				const byName = (a: string, b: string) => a.localeCompare(b);
				const ranked = [...prefixes.sort(byName), ...contains.sort(byName)].map(tagRow);
				return paged(ranked, page ?? 1, pageSize ?? 30);
			},

			async bulkFeatureTags(names, featured) {
				// One call promotes/un-promotes a SET; the number is rows that
				// ACTUALLY changed (unknown names move nothing, lumen counts them out).
				let updated = 0;
				for (const n of names) {
					const stamp = vocab.get(n);
					if (!stamp || featuredVocab.has(n) === featured) continue;
					if (featured) featuredVocab.add(n);
					else featuredVocab.delete(n);
					stamp.updatedAt = now();
					updated++;
				}
				return updated;
			},

			async createTag(raw) {
				const name = slugify(String(raw ?? '')).slice(0, 32);
				if (!name) throw new AdminApiError(400, 'tag name has no letters or digits');
				if (vocab.has(name)) throw new AdminApiError(409, `tag exists: ${name}`);
				const iso = now();
				vocab.set(name, { createdAt: iso, updatedAt: iso });
				return tagRow(name);
			},

			async updateTag(name, patch) {
				if (!vocab.has(name)) throw new AdminApiError(404, 'vocabulary row not found');
				let cur = name;
				const stamp = vocab.get(name)!;
				let dirty = false;
				if (patch.name !== undefined) {
					const next = slugify(String(patch.name)).slice(0, 32);
					if (!next) throw new AdminApiError(400, 'tag name has no letters or digits');
					if (next !== cur && vocab.has(next)) throw new AdminApiError(409, `tag exists: ${next}`);
					if (next !== cur) {
						// rename PROPAGATES (id-keyed FKs in lumen; here: rewrite the tag lists)
						for (const p of posts) p.tags = p.tags.map((t) => (t === cur ? next : t));
						vocab.delete(cur);
						if (featuredVocab.delete(cur)) featuredVocab.add(next);
						vocab.set(next, stamp); // the stamp survives the rename
						cur = next;
						dirty = true;
					}
				}
				if (patch.featured !== undefined) {
					if (featuredVocab.has(cur) !== patch.featured) dirty = true;
					if (patch.featured) featuredVocab.add(cur);
					else featuredVocab.delete(cur);
				}
				if (dirty) stamp.updatedAt = now();
				return tagRow(cur);
			},

			async deleteTag(name) {
				if (!vocab.has(name)) throw new AdminApiError(404, 'vocabulary row not found');
				const used = posts.filter((p) => p.tags.includes(name)).length;
				if (used > 0)
					throw new AdminApiError(409, `tag is in use — ${used} posts still reference it`);
				vocab.delete(name);
				featuredVocab.delete(name);
			},

			async search(qRaw) {
				const q = String(qRaw ?? '')
					.trim()
					.toLowerCase();
				if (!q) return { posts: [], photos: [], tags: [] };
				const matched = posts
					.filter((p) => `${p.title} ${p.subtitle} ${p.tags.join(' ')}`.toLowerCase().includes(q))
					.slice(0, 8)
					.map((p): PostSummaryAdmin => ({
						slug: p.slug,
						title: p.title,
						subtitle: p.subtitle,
						status: p.status,
						createdAt: p.createdAt,
						publishedAt: p.publishedAt,
						updatedAt: p.updatedAt,
						rev: p.rev
					}));
				// photos match on alt + collection — the curation vocabulary people
				// actually remember; Meilisearch fuzziness arrives with lumen (§4)
				const pics = photos
					.filter((p) => `${p.alt} ${p.collection ?? ''}`.toLowerCase().includes(q))
					.slice(0, 8)
					.map(clone);
				// tags are a VOCABULARY prefix match (name lookup, not relevance
				// search) — lumen serves it from Postgres, not Meilisearch
				const tagHits = [...vocab.keys()]
					.filter((t) => t.startsWith(q))
					.sort()
					.slice(0, 8)
					.map(tagRow); // same counting rule as listTags: published corpus
				return { posts: matched, photos: pics, tags: tagHits };
			},

			async listSecretPaths(): Promise<SecretPath[]> {
				return Object.keys(secrets).map((k) => {
					const [app, env] = k.split('/');
					return { app, env };
				});
			},

			async readSecret(app, env, version) {
				const list = secrets[secretKey(app, env)];
				if (!list) return null;
				const v = version ?? list[list.length - 1].version;
				const found = list.find((s) => s.version === v);
				return found ? clone(found) : null;
			},

			async secretMeta(app, env): Promise<SecretMeta | null> {
				const list = secrets[secretKey(app, env)];
				if (!list) return null;
				return {
					currentVersion: list[list.length - 1].version,
					pinnedVersion: PINNED[secretKey(app, env)] ?? null,
					versions: list.map((s) => ({
						version: s.version,
						createdTime: s.createdTime,
						destroyed: s.destroyed
					}))
				};
			},

			async writeSecret(app, env, data, cas) {
				const key = secretKey(app, env);
				// PIN WRITE-LOCK (lumen 230783b — "pin is a lock"): a pinned path
				// refuses CAS writes BEFORE anything else, and the copy below is
				// WIRE CONTRACT TEXT asserted at byte level on the lumen side —
				// the twin mirrors it verbatim. A refused save writes NOTHING:
				// no bump here, no mirror fan-out.
				const pinned = PINNED[key];
				if (pinned !== undefined)
					throw new AdminApiError(403, `pinned at v${pinned} — unpin first`);
				const list = (secrets[key] ??= []);
				const current = list.length ? list[list.length - 1].version : 0;
				if (cas !== current)
					throw new AdminApiError(409, `CAS failed: expected ${cas}, current ${current}`);
				const created: SecretPayload = {
					data: clone(data),
					createdTime: now(),
					version: current + 1,
					destroyed: false,
					deletionTime: null
				};
				list.push(created);
				// KEY-SET MIRROR (§2.1): reconcile every sibling env's shape to
				// the saved set — adds land EMPTY (values are per-env), removes
				// propagate, existing sibling values survive. Reconcile (not
				// delta-vs-old-head): an interrupted mirror heals on the next
				// write. The twin is the BEHAVIOR baseline lumen is held to —
				// the invariant lives here as much as the shapes do.
				const savedKeys = Object.keys(data);
				for (const k of Object.keys(secrets)) {
					if (!k.startsWith(`${app}/`) || k === key) continue;
					const sibList = secrets[k];
					const sib = sibList[sibList.length - 1];
					const adds = savedKeys.filter((x) => !(x in sib.data));
					const removes = Object.keys(sib.data).filter((x) => !savedKeys.includes(x));
					if (!adds.length && !removes.length) continue;
					const next = clone(sib.data);
					for (const a of adds) next[a] = '';
					for (const r of removes) delete next[r];
					sibList.push({
						data: next,
						createdTime: now(),
						version: sib.version + 1,
						destroyed: false,
						deletionTime: null
					});
				}
				return created.version;
			},

			async onboardApp(app, envs) {
				if (!APP_SLUG.test(app)) throw new AdminApiError(400, 'app fails slug shape validation');
				const list = envs?.length ? envs : DEFAULT_ENVS;
				for (const e of list)
					if (!ENV_SLUG.test(e)) throw new AdminApiError(400, 'env fails slug shape validation');
				const uniq = [...new Set(list)];
				if (Object.keys(secrets).some((k) => k.startsWith(`${app}/`)))
					throw new AdminApiError(409, 'app namespace already exists');
				for (const e of uniq)
					secrets[`${app}/${e}`] = [
						{
							data: {},
							createdTime: now(),
							version: 1,
							destroyed: false,
							deletionTime: null
						}
					];
				return { app, envs: uniq };
			},

			async addEnv(app, env) {
				if (!APP_SLUG.test(app) || !ENV_SLUG.test(env))
					throw new AdminApiError(400, 'app/env fails slug shape validation');
				const k = secretKey(app, env);
				if (secrets[k]) throw new AdminApiError(409, 'env already exists for this app');
				const siblings = Object.keys(secrets).filter((x) => x.startsWith(`${app}/`));
				if (!siblings.length) throw new AdminApiError(404, 'app has no envs — onboard it first');
				const union = [
					...new Set(siblings.flatMap((x) => Object.keys(secrets[x].at(-1)!.data)))
				].sort();
				secrets[k] = [
					{
						data: Object.fromEntries(union.map((key) => [key, ''])),
						createdTime: now(),
						version: 1,
						destroyed: false,
						deletionTime: null
					}
				];
				return { app, env };
			},

			async pinSecret(app, env, version) {
				const list = secrets[secretKey(app, env)];
				if (!list) throw new AdminApiError(404, 'secret path not found');
				const live = list.find((p) => p.version === version && !p.destroyed);
				if (!version || !live)
					throw new AdminApiError(404, 'pin version is not a live version of this secret');
				PINNED[secretKey(app, env)] = version;
				return { pinnedVersion: version };
			},

			async unpinSecret(app, env) {
				const k = secretKey(app, env);
				if (!secrets[k]) throw new AdminApiError(404, 'secret path not found');
				delete PINNED[k];
			},

			async estateSummary(): Promise<EstateRow[]> {
				return Object.keys(secrets).map((k) => {
					const [app, env] = k.split('/');
					const head = secrets[k].at(-1)!;
					return {
						app,
						env,
						version: head.version,
						pinnedVersion: PINNED[k] ?? null,
						keys: Object.keys(head.data).length,
						emptyKeys: Object.values(head.data).filter((v) => v === '').length
					};
				});
			},

			// ---- tasks workspace (lumen internal/tasks, M2 semantics) ----
			async tasksWorkspace({ view, projectId, timezone }) {
				if (view !== 'today' && view !== 'upcoming' && view !== 'all')
					throw new AdminApiError(400, 'view must be today, upcoming or all');

				const projects = liveProjects().map((project) => projectRow(project, roleOf(project)));
				// The project filter is itself membership-checked (a foreign id is
				// not-found, never an empty list) and narrows the TASKS only:
				// lumen computes the cards over the whole membership.
				let scoped = liveTasks();
				if (projectId) {
					const project = projectForActor(projectId);
					scoped = scoped.filter((task) => task.projectId === project.id);
				}

				const today = zoneDayKey(clock(), safeZone(timezone));
				const filtered = scoped.filter((task) => {
					if (view === 'all') return true;
					if (!task.dueAt) return false;
					const due = zoneDayKey(Date.parse(task.dueAt), safeZone(timezone));
					if (view === 'upcoming') return due > today;
					// today: due inside the local day, OR overdue while still open
					// (a done task due in the past must not flood "My day").
					return due === today || (!task.done && due < today);
				});
				filtered.sort(
					(a, b) =>
						(a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') ||
						a.createdAt.localeCompare(b.createdAt) ||
						a.id.localeCompare(b.id)
				);
				return {
					projects,
					tasks: filtered.map(taskRow),
					stats: computeStats(liveTasks(), timezone)
				} satisfies TaskWorkspace;
			},

			async taskStats(timezone) {
				return computeStats(liveTasks(), timezone);
			},

			async taskProjectCreate(name) {
				const created: TwinTaskProject = {
					id: `twin-project-${taskSeq++}`,
					name: trimmedName('name', name, 100),
					creatorId: actor.id,
					completedAt: null,
					deletedAt: null,
					createdAt: tnow(),
					updatedAt: tnow(),
					members: [
						{
							userId: actor.id,
							username: actor.username,
							name: actor.name,
							role: 'admin',
							invitedBy: null,
							joinedAt: tnow()
						}
					]
				};
				taskProjects.push(created);
				return projectRow(created, 'admin');
			},

			async taskProjectRename(id, name) {
				const project = projectForActor(id);
				requireProjectAdmin(project);
				project.name = trimmedName('name', name, 100);
				project.updatedAt = tnow();
			},

			async taskProjectComplete(id, completed) {
				const project = projectForActor(id);
				requireProjectAdmin(project);
				// COALESCE on the way in: repeated completes keep the ORIGINAL
				// instant; `false` reopens (clears the flag).
				project.completedAt = completed ? (project.completedAt ?? tnow()) : null;
				project.updatedAt = tnow();
				return completed;
			},

			async taskProjectDelete(id) {
				const project = projectForActor(id);
				requireProjectAdmin(project);
				// SOFT delete (C4): every live read filters the flag.
				project.deletedAt = tnow();
				project.updatedAt = tnow();
			},

			async taskMembers(id) {
				const project = projectForActor(id);
				return [...project.members]
					.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.userId.localeCompare(b.userId))
					.map((member) => ({ ...member }));
			},

			async taskMemberRole(id, userId, role) {
				const project = projectForActor(id);
				requireProjectAdmin(project);
				if (role !== 'admin' && role !== 'member')
					throw new AdminApiError(400, 'role must be admin or member');
				const target = project.members.find((member) => member.userId === userId);
				if (!target) throw new AdminApiError(404, 'not found');
				if (target.role === role) return;
				if (target.role === 'admin' && role === 'member') {
					const admins = project.members.filter((member) => member.role === 'admin').length;
					// A project must always keep one admin (C2) — 409, the same
					// invariant the last-admin removal carries.
					if (admins <= 1) throw new AdminApiError(409, 'conflict');
				}
				target.role = role;
			},

			async taskMemberRemove(id, userId) {
				const project = projectForActor(id);
				requireProjectAdmin(project);
				const target = project.members.find((member) => member.userId === userId);
				if (!target) throw new AdminApiError(404, 'not found');
				if (target.role === 'admin') {
					const admins = project.members.filter((member) => member.role === 'admin').length;
					if (admins <= 1) throw new AdminApiError(409, 'conflict');
				}
				project.members = project.members.filter((member) => member.userId !== userId);
				// Removal UNASSIGNS that member's tasks in this project in the
				// same transaction — an assignee is always a member (C3).
				for (const task of taskItems) {
					if (task.projectId === project.id && task.assignedTo === userId) {
						task.assignedTo = null;
						task.updatedAt = tnow();
					}
				}
			},

			async taskInviteCreate(projectId, username) {
				const project = projectForActor(projectId);
				requireProjectAdmin(project);
				const inviteeName = String(username ?? '')
					.trim()
					.replace(/^@/, '');
				if (!inviteeName) throw new AdminApiError(400, 'username is required');
				let invitee: { id: string; username: string };
				try {
					invitee = identityFor(inviteeName);
				} catch {
					// A mistyped invitee is the caller's copy being wrong (400),
					// not a hidden estate resource (lumen maps its 404 here).
					throw new AdminApiError(400, `unknown username "${inviteeName}"`);
				}
				if (project.members.some((member) => member.userId === invitee.id))
					throw new AdminApiError(409, 'already a member');
				if (
					taskInvites.some(
						(invite) => invite.projectId === project.id && invite.inviteeId === invitee.id
					)
				)
					// The pending-invite unique index is the backstop; expired rows
					// stay until consumed (no purge), so they block a re-invite too.
					throw new AdminApiError(409, 'a pending invite already exists');
				const created: TwinInvite = {
					id: `twin-invite-${taskSeq++}`,
					projectId: project.id,
					inviterId: actor.id,
					inviteeId: invitee.id,
					expiresAt: new Date(clock() + 24 * 3_600_000).toISOString(),
					createdAt: tnow()
				};
				taskInvites.push(created);
				notify(invitee.id, {
					app: 'tasks',
					type: 'project.invite',
					title: `📦 You've been invited to ${project.name}`,
					body: `<b>${escapeHtml(actor.username)}</b> invited you to collaborate — open Tasks to accept.`,
					payload: { url: '/tasks', invite: created.id },
					expiresAt: created.expiresAt
				});
				return inviteRow(created);
			},

			async taskInviteeSearch(projectId, query) {
				const project = projectForActor(projectId);
				requireProjectAdmin(project);
				const q = String(query ?? '')
					.trim()
					.toLowerCase()
					.replace(/^@/, '');
				if (!q) return [];
				// auth-created accounts fold into the directory on first search
				for (const [username, row] of users) {
					if (!identities.has(username))
						identities.set(username, {
							id: row.id,
							username,
							name: row.name,
							email: row.email || undefined
						});
				}
				const now = tnow();
				const rows = [...identities.values()].filter((identity) => {
					if (identity.id === actor.id) return false;
					if (users.get(identity.username)?.disabled) return false;
					if (project.members.some((member) => member.userId === identity.id)) return false;
					if (
						taskInvites.some(
							(invite) =>
								invite.projectId === project.id &&
								invite.inviteeId === identity.id &&
								invite.expiresAt > now
						)
					)
						return false;
					return (
						identity.username.toLowerCase().startsWith(q) ||
						identity.name.toLowerCase().startsWith(q) ||
						(identity.email ?? '') === q
					);
				});
				const rank = (identity: TwinIdentity) =>
					identity.username.toLowerCase() === q
						? 0
						: identity.username.toLowerCase().startsWith(q)
							? 1
							: 2;
				return rows
					.sort((a, b) => rank(a) - rank(b) || a.username.localeCompare(b.username))
					.slice(0, 8)
					.map(({ username, name }) => ({ username, name }));
			},

			async taskInvites() {
				const now = clock();
				return taskInvites
					.filter(
						(invite) =>
							invite.inviteeId === actor.id &&
							Date.parse(invite.expiresAt) > now &&
							taskProjects.some((p) => p.id === invite.projectId && !p.deletedAt)
					)
					.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
					.map(inviteRow);
			},

			async taskInviteAccept(id) {
				const invite = taskInvites.find((row) => row.id === id && row.inviteeId === actor.id);
				if (!invite) throw new AdminApiError(404, 'not found');
				const project = taskProjects.find((p) => p.id === invite.projectId);
				if (!project || project.deletedAt) {
					taskInvites = taskInvites.filter((row) => row.id !== invite.id);
					throw new AdminApiError(404, 'not found');
				}
				// The expiry is FINAL: the row is consumed on the way out, so the
				// retry is a plain 404 and no purge job is needed.
				if (Date.parse(invite.expiresAt) <= clock()) {
					taskInvites = taskInvites.filter((row) => row.id !== invite.id);
					throw new AdminApiError(410, 'this invite expired — ask to be re-invited');
				}
				taskInvites = taskInvites.filter((row) => row.id !== invite.id);
				if (!project.members.some((member) => member.userId === actor.id)) {
					project.members.push({
						userId: actor.id,
						username: actor.username,
						name: actor.name,
						role: 'member',
						invitedBy: invite.inviterId,
						joinedAt: tnow()
					});
				}
				return inviteRow(invite);
			},

			async taskInviteDecline(id) {
				const before = taskInvites.length;
				taskInvites = taskInvites.filter(
					(invite) => !(invite.id === id && invite.inviteeId === actor.id)
				);
				if (taskInvites.length === before) throw new AdminApiError(404, 'not found');
			},

			async taskInviteRevoke(projectId, inviteId) {
				const project = projectForActor(projectId);
				requireProjectAdmin(project);
				const before = taskInvites.length;
				taskInvites = taskInvites.filter(
					(invite) => !(invite.id === inviteId && invite.projectId === project.id)
				);
				if (taskInvites.length === before) throw new AdminApiError(404, 'not found');
			},

			async taskCreate(input: TaskCreateInput) {
				const project = projectForActor(input.projectId);
				const title = trimmedName('title', input.title, 200);
				const notes = input.notes ?? '';
				validateSize('notes', notes, 16 * 1024);
				const priority = input.priority ?? 'none';
				validatePriority(priority);
				const dueAt = parseDueAt(input.dueAt);
				if (input.assignedTo !== undefined && input.assignedTo !== null && !input.assignedTo.trim())
					throw new AdminApiError(400, 'assignedTo must be a user id or null');
				let assigneeName: string | null = null;
				if (input.assignedTo) {
					const member = project.members.find((m) => m.userId === input.assignedTo);
					if (!member) throw new AdminApiError(409, 'the assignee must be a project member');
					assigneeName = member.username;
				}
				const created: TwinTask = {
					id: `twin-task-${taskSeq++}`,
					projectId: project.id,
					creatorId: actor.id,
					assignedTo: input.assignedTo ?? null,
					title,
					notes,
					priority,
					dueAt,
					done: false,
					doneAt: null,
					deletedAt: null,
					createdAt: tnow(),
					updatedAt: tnow()
				};
				taskItems.push(created);
				writeActivity(created.id, actor.id, 'created', '');
				if (created.assignedTo) {
					writeActivity(created.id, actor.id, 'assigned', assigneeName ?? '');
					if (created.assignedTo !== actor.id) notifyAssignment(created);
				}
				return taskRow(created);
			},

			async taskGet(id) {
				const task = taskForActor(id);
				return {
					task: taskRow(task),
					subtasks: taskSubtasks
						.filter((subtask) => subtask.taskId === task.id)
						.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
						.map(subtaskRow),
					comments: taskComments
						.filter((comment) => comment.taskId === task.id)
						.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
						.map(commentRow),
					activity: taskActivityLog
						.filter((activity) => activity.taskId === task.id)
						.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
						.map(activityRow)
				} satisfies TaskDetail;
			},

			async taskUpdate(id, patch: TaskPatchInput) {
				const task = taskForActor(id);
				const project = taskProjects.find((p) => p.id === task.projectId)!;

				// Validate and stage EVERY present field before writing any (a
				// rejected assignee must not leave a half-applied title).
				let nextTitle = task.title;
				let nextNotes = task.notes;
				let nextPriority = task.priority;
				let nextDueAt = task.dueAt;
				if (patch.title !== undefined) nextTitle = trimmedName('title', patch.title, 200);
				if (patch.notes !== undefined) {
					nextNotes = patch.notes;
					validateSize('notes', nextNotes, 16 * 1024);
				}
				if (patch.priority !== undefined) {
					validatePriority(patch.priority);
					nextPriority = patch.priority;
				}
				if (patch.dueAt !== undefined) nextDueAt = parseDueAt(patch.dueAt);
				if (patch.assignedTo !== undefined && patch.assignedTo !== null && !patch.assignedTo.trim())
					throw new AdminApiError(400, 'assignedTo must be a user id or null');
				const assigneeChanged =
					patch.assignedTo !== undefined && patch.assignedTo !== task.assignedTo;
				let assigneeName: string | null = null;
				if (assigneeChanged && patch.assignedTo) {
					const member = project.members.find((m) => m.userId === patch.assignedTo);
					if (!member) throw new AdminApiError(409, 'the assignee must be a project member');
					assigneeName = member.username;
				}

				const changed: string[] = [];
				if (nextTitle !== task.title) changed.push('title');
				if (nextNotes !== task.notes) changed.push('notes');
				if (nextPriority !== task.priority) changed.push('priority');
				if (!sameInstant(nextDueAt, task.dueAt)) changed.push('dueAt');
				task.title = nextTitle;
				task.notes = nextNotes;
				task.priority = nextPriority;
				task.dueAt = nextDueAt;
				if (assigneeChanged) task.assignedTo = patch.assignedTo ?? null;
				task.updatedAt = tnow();
				if (changed.length) writeActivity(task.id, actor.id, 'updated', changed.join(', '));
				if (assigneeChanged)
					writeActivity(task.id, actor.id, 'assigned', assigneeName ?? 'unassigned');
				if (assigneeChanged && task.assignedTo && task.assignedTo !== actor.id)
					notifyAssignment(task);
				return taskRow(task);
			},

			async taskToggle(id) {
				const task = taskForActor(id);
				task.done = !task.done;
				task.doneAt = task.done ? tnow() : null;
				task.updatedAt = tnow();
				writeActivity(task.id, actor.id, task.done ? 'completed' : 'reopened', '');
				return taskRow(task);
			},

			async taskDelete(id) {
				const task = taskForActor(id);
				task.deletedAt = tnow();
				task.updatedAt = tnow();
				writeActivity(task.id, actor.id, 'deleted', '');
			},

			async taskSubtaskCreate(taskId, title) {
				const task = taskForActor(taskId);
				const created: TwinSubtask = {
					id: `twin-subtask-${taskSeq++}`,
					taskId: task.id,
					title: trimmedName('title', title, 200),
					done: false,
					createdAt: tnow()
				};
				taskSubtasks.push(created);
				return subtaskRow(created);
			},

			async taskSubtaskUpdate(taskId, subtaskId, patch) {
				taskForActor(taskId);
				const subtask = taskSubtasks.find((row) => row.id === subtaskId && row.taskId === taskId);
				if (!subtask) throw new AdminApiError(404, 'not found');
				if (patch.title !== undefined) subtask.title = trimmedName('title', patch.title, 200);
				if (patch.done !== undefined) subtask.done = patch.done;
				return subtaskRow(subtask);
			},

			async taskSubtaskDelete(taskId, subtaskId) {
				taskForActor(taskId);
				const before = taskSubtasks.length;
				taskSubtasks = taskSubtasks.filter(
					(row) => !(row.id === subtaskId && row.taskId === taskId)
				);
				if (taskSubtasks.length === before) throw new AdminApiError(404, 'not found');
			},

			async taskCommentCreate(taskId, body) {
				const task = taskForActor(taskId);
				const trimmed = String(body ?? '').trim();
				if (!trimmed) throw new AdminApiError(400, 'comment body is required');
				validateSize('comment body', trimmed, 8 * 1024);
				const created: TwinComment = {
					id: `twin-comment-${taskSeq++}`,
					taskId: task.id,
					authorId: actor.id,
					body: trimmed,
					createdAt: tnow()
				};
				taskComments.push(created);
				writeActivity(task.id, actor.id, 'commented', '');
				return commentRow(created);
			},

			async taskCommentDelete(taskId, commentId) {
				const task = taskForActor(taskId);
				const project = taskProjects.find((p) => p.id === task.projectId)!;
				const comment = taskComments.find((row) => row.id === commentId && row.taskId === task.id);
				if (!comment) throw new AdminApiError(404, 'not found');
				// The author-or-project-admin rule; a deleted author (null) can
				// only be cleaned up by an admin — history has no owner to defend it.
				if (comment.authorId !== actor.id && roleOf(project) !== 'admin')
					throw new AdminApiError(403, 'forbidden');
				taskComments = taskComments.filter((row) => row.id !== comment.id);
			},

			// ---- finance (lumen internal/finance, M0 wire) ----
			async financeMeta() {
				return { app: 'finance', apiVersion: 'v1', defaultCurrency: 'IDR' } satisfies FinanceMeta;
			},

			async financeWorkspaces() {
				return financeWorkspaces
					.filter((w) => !w.archivedAt && w.members.some((member) => member.userId === actor.id))
					.map(financeRow);
			},

			async financeWorkspaceCreate(input) {
				if (!actorScopes().includes('finance:workspace.manage'))
					throw new AdminApiError(403, 'finance:workspace.manage required');
				const currency = (input.defaultCurrency ?? 'IDR').toUpperCase();
				if (currency !== 'IDR') throw new AdminApiError(400, 'only IDR is supported in MVP');
				const workspace: TwinFinanceWorkspace = {
					id: `twin-ws-${financeSeq++}`,
					name: trimmedName('workspace name', input.name, 80),
					defaultCurrency: currency,
					timezone: financeTimezone(input.timezone, 'Asia/Jakarta'),
					version: 1,
					createdAt: tnow(),
					archivedAt: null,
					members: [{ userId: actor.id, role: 'admin', invitedBy: null, joinedAt: tnow() }],
					invites: [],
					plans: [],
					accounts: [],
					ledger: [],
					expenses: []
				};
				financeWorkspaces.push(workspace);
				return financeRow(workspace);
			},

			async financeWorkspaceGet(id) {
				const workspace = financeForActor(id);
				requireFinanceRead(workspace);
				return financeRow(workspace);
			},

			async financeWorkspaceUpdate(id, patch, expectedVersion) {
				const workspace = financeForActor(id);
				requireFinanceAdmin(workspace);
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (workspace.version !== expectedVersion)
					throw new AdminApiError(
						409,
						`version conflict — reload and retry (current ${workspace.version})`
					);
				if (patch.name !== undefined)
					workspace.name = trimmedName('workspace name', patch.name, 80);
				if (patch.defaultCurrency !== undefined) {
					const currency = patch.defaultCurrency.toUpperCase();
					if (currency !== 'IDR') throw new AdminApiError(400, 'only IDR is supported in MVP');
					workspace.defaultCurrency = currency;
				}
				if (patch.timezone !== undefined)
					workspace.timezone = financeTimezone(patch.timezone, workspace.timezone);
				workspace.version++;
				return financeRow(workspace);
			},

			async financeWorkspaceArchive(id) {
				const workspace = financeForActor(id);
				requireFinanceAdmin(workspace);
				workspace.archivedAt = tnow();
				workspace.version++;
			},

			async financeMembers(id) {
				const workspace = financeForActor(id);
				requireFinanceWorkspaceRead(workspace);
				return workspace.members.map(financeMemberRow);
			},

			async financePeople(workspaceID, query) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				const term = String(query ?? '')
					.trim()
					.replace(/^@/, '')
					.toLowerCase();
				if (!term) return [] as FinancePerson[];
				return [...identities.values()]
					.filter(
						(person) =>
							!workspace.members.some((member) => member.userId === person.id) &&
							(person.username.toLowerCase().startsWith(term) ||
								person.name.toLowerCase().startsWith(term))
					)
					.slice(0, 8)
					.map((person) => ({ id: person.id, username: person.username, name: person.name }));
			},

			async financeInviteCreate(workspaceID, username, role = 'member') {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				if (role !== 'admin' && role !== 'member')
					throw new AdminApiError(400, 'role must be admin or member');
				let invitee: TwinIdentity;
				try {
					invitee = identityFor(
						String(username ?? '')
							.trim()
							.replace(/^@/, '')
					);
				} catch {
					throw new AdminApiError(400, `unknown username "${username}"`);
				}
				if (workspace.members.some((member) => member.userId === invitee.id))
					throw new AdminApiError(409, 'already a member');
				const existing = workspace.invites.find((invite) => invite.inviteeId === invitee.id);
				if (existing) {
					existing.role = role;
					existing.expiresAt = new Date(clock() + 7 * DAY).toISOString();
					existing.createdAt = tnow();
					return existing;
				}
				const invite: FinanceInvite = {
					id: `twin-fin-inv-${financeSeq++}`,
					workspaceId: workspace.id,
					workspaceName: workspace.name,
					inviterId: actor.id,
					inviterName: actor.name,
					inviteeId: invitee.id,
					role,
					expiresAt: new Date(clock() + 7 * DAY).toISOString(),
					createdAt: tnow()
				};
				workspace.invites.push(invite);
				return invite;
			},

			async financeInvites() {
				const out: FinanceInvite[] = [];
				for (const workspace of financeWorkspaces) {
					if (workspace.archivedAt) continue;
					for (const invite of workspace.invites) {
						if (invite.inviteeId === actor.id && Date.parse(invite.expiresAt) > clock())
							out.push(invite);
					}
				}
				return out;
			},

			async financeInviteAccept(id) {
				for (const workspace of financeWorkspaces) {
					if (workspace.archivedAt) continue;
					const index = workspace.invites.findIndex((invite) => invite.id === id);
					if (index < 0) continue;
					const invite = workspace.invites[index];
					if (invite.inviteeId !== actor.id) throw new AdminApiError(404, 'not found');
					if (Date.parse(invite.expiresAt) <= clock()) {
						workspace.invites.splice(index, 1);
						throw new AdminApiError(410, 'this invite expired — ask to be re-invited');
					}
					workspace.invites.splice(index, 1);
					workspace.members.push({
						userId: actor.id,
						role: invite.role,
						invitedBy: invite.inviterId,
						joinedAt: tnow()
					});
					return invite;
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeInviteDecline(id) {
				for (const workspace of financeWorkspaces) {
					const index = workspace.invites.findIndex(
						(invite) => invite.id === id && invite.inviteeId === actor.id
					);
					if (index >= 0) {
						const expired = Date.parse(workspace.invites[index].expiresAt) <= clock();
						workspace.invites.splice(index, 1);
						if (expired) throw new AdminApiError(410, 'this invite expired — ask to be re-invited');
						return;
					}
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeInviteRevoke(workspaceID, inviteID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				const index = workspace.invites.findIndex((invite) => invite.id === inviteID);
				if (index < 0) throw new AdminApiError(404, 'not found');
				workspace.invites.splice(index, 1);
			},

			async financeMemberRole(workspaceID, userID, role) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				if (role !== 'admin' && role !== 'member')
					throw new AdminApiError(400, 'role must be admin or member');
				const member = workspace.members.find((row) => row.userId === userID);
				if (!member) throw new AdminApiError(404, 'not found');
				if (member.role === 'admin' && role === 'member' && financeAdmins(workspace) <= 1)
					throw new AdminApiError(409, 'the last admin cannot be demoted');
				member.role = role;
				return financeMemberRow(member);
			},

			async financeMemberRemove(workspaceID, userID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				const index = workspace.members.findIndex((member) => member.userId === userID);
				if (index < 0) throw new AdminApiError(404, 'not found');
				if (workspace.members[index].role === 'admin' && financeAdmins(workspace) <= 1)
					throw new AdminApiError(409, 'the last admin cannot leave');
				workspace.members.splice(index, 1);
			},

			async financePlans(workspaceID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				return workspace.plans.filter((plan) => plan.status === 'active').map(financePlanRow);
			},

			async financePlanCreate(workspaceID, input: FinancePlanCreate) {
				const workspace = financeForActor(workspaceID);
				requireFinanceWrite('finance:plan.write');
				const start = financeDay(input.startsOn);
				const end = input.endsOn ? financeDay(input.endsOn) : null;
				if (input.scheduleType === 'fixed' && !end)
					throw new AdminApiError(400, 'a fixed plan needs an end date');
				if (input.scheduleType === 'recurring' && !input.recurrence)
					throw new AdminApiError(400, 'recurrence is required');
				const target = financePlanTarget(input.targetMinor, input.targetDate);
				const plan: TwinFinancePlan = {
					id: `twin-fin-plan-${financeSeq++}`,
					workspaceId: workspace.id,
					name: trimmedName('plan name', input.name, 80),
					scheduleType: input.scheduleType,
					recurrence: input.scheduleType === 'recurring' ? (input.recurrence ?? null) : null,
					startsOn: input.startsOn,
					endsOn: input.endsOn ?? null,
					currency: 'IDR',
					budgetCopyMode: input.budgetCopyMode ?? 'none',
					targetMinor: target.targetMinor,
					targetDate: target.targetDate,
					status: 'active',
					version: 1,
					createdAt: tnow(),
					periods: [],
					categories: []
				};
				if (plan.scheduleType === 'fixed') {
					plan.periods.push(financeCreatePeriod(plan, start, end!));
				} else {
					if (!plan.recurrence) throw new AdminApiError(400, 'recurrence is required');
					const next = financeNextStart(start, plan.recurrence);
					let periodEnd = new Date(next.getTime() - DAY);
					if (end && end < periodEnd) periodEnd = end;
					plan.periods.push(financeCreatePeriod(plan, start, periodEnd));
				}
				workspace.plans.push(plan);
				return financePlanRow(plan);
			},

			async financePlanGet(id) {
				const { plan } = financePlanForActor(id);
				return financePlanRow(plan);
			},

			async financePlanUpdate(id, patch: FinancePlanPatch, expectedVersion) {
				const { plan } = financePlanForActor(id);
				requireFinanceWrite('finance:plan.write');
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (plan.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${plan.version})`, undefined, {
						currentVersion: plan.version
					});
				if (patch.name !== undefined) plan.name = trimmedName('plan name', patch.name, 80);
				if (patch.budgetCopyMode !== undefined) plan.budgetCopyMode = patch.budgetCopyMode;
				if (patch.currency !== undefined) plan.currency = patch.currency.toUpperCase();
				// Lumen's patch pointers cannot distinguish null from absent:
				// 0 clears the amount, an empty string clears the date.
				if (patch.targetMinor !== undefined || patch.targetDate !== undefined) {
					const target = financePlanTarget(
						patch.targetMinor === undefined || patch.targetMinor === null
							? plan.targetMinor
							: patch.targetMinor,
						patch.targetDate === undefined || patch.targetDate === null
							? plan.targetDate
							: patch.targetDate
					);
					plan.targetMinor = target.targetMinor;
					plan.targetDate = target.targetDate;
				}
				plan.version++;
				return financePlanRow(plan);
			},

			async financePlanArchive(id) {
				const { plan } = financePlanForActor(id);
				requireFinanceWrite('finance:plan.write');
				plan.status = 'archived';
				plan.version++;
				// Archive pauses affected links and cancels only their FUTURE
				// planned rows; past-due rows and confirmed history stay. A
				// target-plan archive pauses targeting links too.
				for (const link of financeLinks) {
					if (link.status !== 'active') continue;
					if (link.sourcePlanId !== plan.id && link.targetPlanId !== plan.id) continue;
					link.status = 'paused';
					link.version++;
					link.updatedAt = tnow();
					const sourceWorkspace = financeWorkspaces.find(
						(workspace) => workspace.id === link.sourceWorkspaceId
					);
					if (sourceWorkspace) financeCancelFuturePlanned(link, sourceWorkspace);
				}
			},

			async financePeriods(planID) {
				const { workspace, plan } = financePlanForActor(planID);
				return plan.periods.map((period) => financePeriodRow(period, workspace.timezone));
			},

			async financeEnsurePeriods(planID, through) {
				const { workspace, plan } = financePlanForActor(planID);
				requireFinanceWrite('finance:plan.write');
				if (plan.scheduleType === 'recurring' && !plan.recurrence)
					throw new AdminApiError(400, 'recurrence is required');
				const target = through
					? financeDay(through)
					: financeDay(zoneDayKey(clock(), safeZone(workspace.timezone)));
				const created = financeEnsurePlanPeriods(plan, workspace, financeKey(target));
				// Lumen's EnsurePeriods tops up the sourced links' planned rows in
				// the same unit of work; a target-plan ensure is a no-op here (its
				// rows were backfilled above).
				financeEnsureContributions(plan.id);
				return created;
			},

			async financeBudget(periodID) {
				const { workspace, period } = financePeriodForActor(periodID);
				requireFinanceRead(workspace);
				const row = financeBudgetRow(period, workspace.timezone);
				const sourced = financeContributions.filter(
					(item) => item.sourcePeriodId === period.id && item.status !== 'skipped'
				);
				const targeted = financeContributions.filter((item) => item.targetPeriodId === period.id);
				row.plannedSavingsMinor = sourced.reduce((sum, item) => sum + item.amountMinor, 0);
				// TECH_SPEC §5.8: allocated = expense/debt lines + planned savings.
				row.allocatedMinor += row.plannedSavingsMinor;
				row.unallocatedMinor = row.plannedIncomeMinor - row.allocatedMinor;
				row.fundedMinor = targeted
					.filter((item) => item.status === 'confirmed')
					.reduce((sum, item) => sum + item.amountMinor, 0);
				row.savingsExpectedMinor = targeted
					.filter((item) => item.status !== 'skipped')
					.reduce((sum, item) => sum + item.amountMinor, 0);
				return row;
			},

			async financePlannedIncomeUpdate(periodID, amountMinor, expectedVersion) {
				const { period } = financePeriodForActor(periodID);
				requireFinanceWrite('finance:budget.write');
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (period.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${period.version})`, undefined, {
						currentVersion: period.version
					});
				if (amountMinor < 0) throw new AdminApiError(400, 'amount cannot be negative');
				period.plannedIncomeMinor = amountMinor;
				period.version++;
				return financePeriodRow(period, 'UTC');
			},

			async financeBudgetLineCreate(periodID, input: FinanceBudgetLineInput) {
				const { plan, period } = financePeriodForActor(periodID);
				requireFinanceWrite('finance:budget.write');
				if (input.kind === 'expense') {
					if (!input.categoryId || !plan.categories.some((c) => c.id === input.categoryId))
						throw new AdminApiError(400, 'category does not belong to this plan');
				} else if (!input.accountId) {
					throw new AdminApiError(400, 'an account is required for a debt/card line');
				}
				if (input.amountMinor < 0) throw new AdminApiError(400, 'amount cannot be negative');
				const duplicate = period.lines.find(
					(row) =>
						row.kind === input.kind &&
						row.categoryId === (input.categoryId ?? null) &&
						row.accountId === (input.accountId ?? null)
				);
				if (duplicate)
					throw new AdminApiError(409, 'duplicate or conflicting row', undefined, {
						currentLine: duplicate
					});
				const line: FinanceBudgetLine = {
					id: `twin-fin-line-${financeSeq++}`,
					periodId: period.id,
					kind: input.kind,
					categoryId: input.categoryId ?? null,
					accountId: input.accountId ?? null,
					amountMinor: input.amountMinor,
					recurring: input.recurring ?? true,
					version: 1,
					category: plan.categories.find((c) => c.id === input.categoryId),
					subItems: []
				};
				period.lines.push(line);
				return financeBudgetLineRow(line);
			},

			async financeBudgetLineUpdate(id, amountMinor, recurring, expectedVersion) {
				const { period } = (() => {
					for (const workspace of financeWorkspaces) {
						for (const plan of workspace.plans) {
							for (const period of plan.periods) {
								if (period.lines.some((line) => line.id === id)) {
									if (!workspace.members.some((member) => member.userId === actor.id))
										throw new AdminApiError(404, 'not found');
									return { period };
								}
							}
						}
					}
					throw new AdminApiError(404, 'not found');
				})();
				requireFinanceWrite('finance:budget.write');
				const line = period.lines.find((row) => row.id === id)!;
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (line.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${line.version})`, undefined, {
						currentVersion: line.version
					});
				if (amountMinor < 0) throw new AdminApiError(400, 'amount cannot be negative');
				if (line.subItems.length > 0 && amountMinor !== line.amountMinor)
					throw new AdminApiError(409, 'the category amount is derived from sub-items');
				line.amountMinor = amountMinor;
				if (recurring !== undefined) line.recurring = recurring;
				line.version++;
				return financeBudgetLineRow(line);
			},

			async financeBudgetLineDelete(id, expectedVersion) {
				const { period } = (() => {
					for (const workspace of financeWorkspaces) {
						for (const plan of workspace.plans) {
							for (const period of plan.periods) {
								if (period.lines.some((line) => line.id === id)) {
									if (!workspace.members.some((member) => member.userId === actor.id))
										throw new AdminApiError(404, 'not found');
									return { period };
								}
							}
						}
					}
					throw new AdminApiError(404, 'not found');
				})();
				requireFinanceWrite('finance:budget.write');
				const index = period.lines.findIndex((line) => line.id === id);
				const line = period.lines[index];
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (line.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${line.version})`, undefined, {
						currentVersion: line.version
					});
				// The period allocations die with their line (lumen's cascade);
				// the plan-level catalog rows survive for reuse by a new line.
				period.lines.splice(index, 1);
			},

			async financeBudgetSubItemCreate(periodID, lineID, input: FinanceBudgetSubItemInput) {
				const { period } = financePeriodForActor(periodID);
				requireFinanceWrite('finance:budget.write');
				const line = period.lines.find((row) => row.id === lineID);
				if (!line) throw new AdminApiError(404, 'not found');
				if (line.kind !== 'expense' || !line.categoryId)
					throw new AdminApiError(400, 'sub-items belong to an expense line in this period');
				const amountMinor = input.amountMinor ?? 0;
				if (amountMinor < 0) throw new AdminApiError(400, 'sub-item amount cannot be negative');
				const name = trimmedName('sub-item name', input.name, 80);
				let catalog = financeCategoryItems.find(
					(row) =>
						row.categoryId === line.categoryId && row.name.toLowerCase() === name.toLowerCase()
				);
				if (!catalog) {
					catalog = {
						id: `twin-fin-item-${financeSeq++}`,
						categoryId: line.categoryId,
						name
					};
					financeCategoryItems.push(catalog);
				}
				const catalogID = catalog.id;
				const duplicate = period.lines.some(
					(row) =>
						row.categoryId === line.categoryId &&
						row.subItems.some((item) => item.categoryItemId === catalogID)
				);
				if (duplicate) throw new AdminApiError(409, 'duplicate or conflicting row');
				const item: FinanceBudgetSubItem = {
					id: `twin-fin-sub-${financeSeq++}`,
					periodId: period.id,
					categoryId: line.categoryId,
					categoryItemId: catalog.id,
					// A reused catalog row owns the casing; the caller's spelling
					// only seeds a newly created name.
					name: catalog.name,
					amountMinor,
					sortOrder: input.sortOrder ?? 0,
					version: 1
				};
				line.subItems.push(item);
				financeSyncBudgetLine(line);
				return { ...item };
			},

			async financeBudgetSubItemUpdate(id, amountMinor, expectedVersion) {
				const { line, item } = financeSubItemForActor(id);
				requireFinanceWrite('finance:budget.write');
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (item.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${item.version})`, undefined, {
						currentVersion: item.version
					});
				const amount = amountMinor ?? 0;
				if (amount < 0) throw new AdminApiError(400, 'sub-item amount cannot be negative');
				item.amountMinor = amount;
				item.version++;
				financeSyncBudgetLine(line);
				return { ...item };
			},

			async financeBudgetSubItemDelete(id, expectedVersion) {
				const { line, item } = financeSubItemForActor(id);
				requireFinanceWrite('finance:budget.write');
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (item.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${item.version})`, undefined, {
						currentVersion: item.version
					});
				line.subItems = line.subItems.filter((row) => row.id !== item.id);
				financeSyncBudgetLine(line);
			},

			async financeCopyLastPeriod(periodID) {
				const { plan, period } = financePeriodForActor(periodID);
				requireFinanceWrite('finance:budget.write');
				const index = plan.periods.findIndex((row) => row.id === period.id);
				if (index <= 0) return { created: 0, skipped: 0 };
				return financeCopyInto(plan, plan.periods[index - 1], period, true);
			},

			async financeCategories(planID) {
				const { plan } = financePlanForActor(planID);
				return plan.categories.map(financeCategoryRow);
			},

			async financeCategoryCreate(planID, input: FinanceCategoryInput) {
				const { plan } = financePlanForActor(planID);
				requireFinanceWrite('finance:plan.write');
				const category: FinanceCategory = {
					id: `twin-fin-cat-${financeSeq++}`,
					planId: plan.id,
					name: trimmedName('category name', input.name, 60),
					icon: input.icon ?? '',
					color: input.color ?? '',
					recurring: input.recurring ?? true,
					sortOrder: input.sortOrder ?? 0,
					version: 1
				};
				plan.categories.push(category);
				return financeCategoryRow(category);
			},

			async financeCategoryUpdate(id, input: FinanceCategoryInput, expectedVersion) {
				for (const workspace of financeWorkspaces) {
					for (const plan of workspace.plans) {
						const category = plan.categories.find((row) => row.id === id);
						if (!category) continue;
						if (!workspace.members.some((member) => member.userId === actor.id))
							throw new AdminApiError(404, 'not found');
						requireFinanceWrite('finance:plan.write');
						if (expectedVersion === undefined)
							throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
						if (category.version !== expectedVersion)
							throw new AdminApiError(
								409,
								`version conflict (current ${category.version})`,
								undefined,
								{
									currentVersion: category.version
								}
							);
						category.name = trimmedName('category name', input.name, 60);
						category.icon = input.icon ?? '';
						category.color = input.color ?? '';
						category.recurring = input.recurring ?? true;
						category.sortOrder = input.sortOrder ?? 0;
						category.version++;
						return financeCategoryRow(category);
					}
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeCategoryArchive(id) {
				for (const workspace of financeWorkspaces) {
					for (const plan of workspace.plans) {
						const index = plan.categories.findIndex((row) => row.id === id);
						if (index < 0) continue;
						if (!workspace.members.some((member) => member.userId === actor.id))
							throw new AdminApiError(404, 'not found');
						requireFinanceWrite('finance:plan.write');
						plan.categories.splice(index, 1);
						return;
					}
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeAccounts(workspaceID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				return workspace.accounts
					.filter((account) => !account.archivedAt)
					.map((account) => ({ ...account }));
			},

			async financeAccountGet(id) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					const account = workspace.accounts.find((row) => row.id === id && !row.archivedAt);
					if (account) return { ...account };
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeAccountCreate(workspaceID, input: FinanceAccountCreate) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAdmin(workspace);
				const account: FinanceAccount = {
					id: `twin-fin-acc-${financeSeq++}`,
					workspaceId: workspace.id,
					name: trimmedName('account name', input.name, 60),
					type: input.type,
					currency: (input.currency ?? 'IDR').toUpperCase(),
					openingBalanceMinor: input.openingBalanceMinor ?? 0,
					balanceMinor: input.openingBalanceMinor ?? 0,
					creditLimitMinor: input.creditLimitMinor ?? null,
					statementDay: input.statementDay ?? null,
					dueDay: input.dueDay ?? null,
					interestRateBps: input.interestRateBps ?? null,
					archivedAt: null,
					version: 1,
					createdAt: tnow()
				};
				workspace.accounts.push(account);
				return { ...account };
			},

			async financeAccountUpdate(id, patch: FinanceAccountPatch, expectedVersion) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					const account = workspace.accounts.find((row) => row.id === id);
					if (!account) continue;
					requireFinanceAdmin(workspace);
					if (expectedVersion === undefined)
						throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
					if (account.version !== expectedVersion)
						throw new AdminApiError(
							409,
							`version conflict (current ${account.version})`,
							undefined,
							{
								currentVersion: account.version
							}
						);
					if (
						patch.openingBalanceMinor !== undefined &&
						patch.openingBalanceMinor !== account.openingBalanceMinor &&
						workspace.ledger.some((entry) => entry.accountId === id)
					)
						throw new AdminApiError(
							409,
							'opening balance is locked once the account has ledger entries'
						);
					if (patch.name !== undefined) account.name = trimmedName('account name', patch.name, 60);
					if (patch.openingBalanceMinor !== undefined) {
						const delta = patch.openingBalanceMinor - account.openingBalanceMinor;
						account.openingBalanceMinor = patch.openingBalanceMinor;
						account.balanceMinor += delta;
					}
					if (patch.creditLimitMinor !== undefined)
						account.creditLimitMinor = patch.creditLimitMinor;
					if (patch.statementDay !== undefined) account.statementDay = patch.statementDay;
					if (patch.dueDay !== undefined) account.dueDay = patch.dueDay;
					if (patch.interestRateBps !== undefined) account.interestRateBps = patch.interestRateBps;
					if (patch.archived === true) account.archivedAt = tnow();
					account.version++;
					return { ...account };
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeLedger(workspaceID, query: FinanceLedgerQuery = {}) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				let entries = workspace.ledger;
				if (query.accountId)
					entries = entries.filter((entry) => entry.accountId === query.accountId);
				if (query.kind) entries = entries.filter((entry) => entry.kind === query.kind);
				if (query.from) entries = entries.filter((entry) => entry.occurredOn >= query.from!);
				if (query.to) entries = entries.filter((entry) => entry.occurredOn <= query.to!);
				entries = [...entries].sort(
					(a, b) =>
						b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt)
				);
				const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
				return { entries: entries.slice(0, limit).map((entry) => ({ ...entry })), nextCursor: '' };
			},

			async financeIncomeCreate(workspaceID, input: FinanceIncomeCreate) {
				const workspace = financeForActor(workspaceID);
				requireFinanceWrite('finance:expense.write');
				if (input.clientId) {
					const existing = workspace.ledger.find((row) => row.clientId === input.clientId);
					if (existing) {
						if (existing.kind !== 'income' || existing.accountId !== input.accountId)
							throw new AdminApiError(409, 'clientId already used by another entry');
						return { entry: { ...existing }, replayed: true };
					}
				}
				const account = workspace.accounts.find((row) => row.id === input.accountId);
				if (!account || account.archivedAt) throw new AdminApiError(404, 'not found');
				if (input.amountMinor <= 0) throw new AdminApiError(400, 'income must be positive');
				const entry: FinanceLedgerEntry = {
					id: `twin-fin-led-${financeSeq++}`,
					workspaceId: workspace.id,
					accountId: account.id,
					kind: 'income',
					amountMinor: input.amountMinor,
					currency: account.currency,
					occurredOn: input.occurredOn ?? zoneDayKey(clock(), workspace.timezone),
					description: input.description ?? '',
					expenseId: null,
					planId: null,
					contributionId: null,
					transferId: null,
					counterAccountId: null,
					clientId: input.clientId ?? null,
					createdBy: actor.id,
					createdAt: tnow()
				};
				workspace.ledger.push(entry);
				account.balanceMinor += input.amountMinor;
				return { entry: { ...entry }, replayed: false };
			},

			async financeTransferCreate(workspaceID, input: FinanceTransferCreate) {
				const workspace = financeForActor(workspaceID);
				requireFinanceWrite('finance:expense.write');
				if (input.fromAccountId === input.toAccountId)
					throw new AdminApiError(400, 'source and target must differ');
				const from = workspace.accounts.find(
					(row) => row.id === input.fromAccountId && !row.archivedAt
				);
				const to = workspace.accounts.find(
					(row) => row.id === input.toAccountId && !row.archivedAt
				);
				if (!from || !to) throw new AdminApiError(404, 'not found');
				if (input.amountMinor <= 0) throw new AdminApiError(400, 'transfer must be positive');
				if (input.clientId) {
					const existing = workspace.ledger.find((row) => row.clientId === input.clientId);
					if (existing) {
						if (
							existing.kind !== 'transfer' ||
							existing.accountId !== input.fromAccountId ||
							existing.counterAccountId !== input.toAccountId ||
							!existing.transferId
						)
							throw new AdminApiError(409, 'clientId already used by another entry');
						const entries = workspace.ledger.filter(
							(row) => row.transferId === existing.transferId
						);
						return { entries, replayed: true };
					}
				}
				return {
					entries: twinTransfer(
						workspace,
						from,
						to,
						input.amountMinor,
						input.occurredOn ?? '',
						input.description ?? '',
						input.clientId
					),
					replayed: false
				};
			},

			async financeDebtPaymentCreate(workspaceID, input: FinanceDebtPaymentCreate) {
				const workspace = financeForActor(workspaceID);
				requireFinanceWrite('finance:expense.write');
				const source = workspace.accounts.find(
					(row) => row.id === input.sourceAccountId && !row.archivedAt
				);
				const liability = workspace.accounts.find(
					(row) => row.id === input.liabilityAccountId && !row.archivedAt
				);
				if (!source || !liability) throw new AdminApiError(404, 'not found');
				if (liability.type !== 'credit_card' && liability.type !== 'loan')
					throw new AdminApiError(400, 'target is not a liability');
				const principal = input.principalMinor;
				const interest = input.interestMinor ?? 0;
				if (principal < 0 || interest < 0 || principal + interest <= 0)
					throw new AdminApiError(400, 'a debt payment needs a positive amount');
				if (input.clientId) {
					const existing = workspace.ledger.find((row) => row.clientId === input.clientId);
					if (existing) {
						if (existing.accountId !== input.sourceAccountId)
							throw new AdminApiError(409, 'clientId already used by another entry');
						if (existing.kind === 'transfer') {
							if (existing.counterAccountId !== input.liabilityAccountId || !existing.transferId)
								throw new AdminApiError(409, 'clientId already used by another entry');
							const entries = workspace.ledger.filter(
								(row) => row.transferId === existing.transferId
							);
							return { entries, replayed: true };
						}
						if (existing.kind === 'interest' && principal === 0)
							return { entries: [existing], replayed: true };
						throw new AdminApiError(409, 'clientId already used by another entry');
					}
				}
				const out: FinanceLedgerEntry[] = [];
				if (principal > 0) {
					out.push(
						...twinTransfer(
							workspace,
							source,
							liability,
							principal,
							input.occurredOn ?? '',
							input.description ?? '',
							input.clientId
						)
					);
				}
				if (interest > 0) {
					const entry: FinanceLedgerEntry = {
						id: `twin-fin-led-${financeSeq++}`,
						workspaceId: workspace.id,
						accountId: source.id,
						kind: 'interest',
						amountMinor: -interest,
						currency: source.currency,
						occurredOn: input.occurredOn ?? zoneDayKey(clock(), workspace.timezone),
						description: input.description ?? '',
						expenseId: null,
						planId: null,
						contributionId: null,
						transferId: null,
						counterAccountId: null,
						clientId: principal === 0 ? (input.clientId ?? null) : null,
						createdBy: actor.id,
						createdAt: tnow()
					};
					workspace.ledger.push(entry);
					source.balanceMinor -= interest;
					out.push(entry);
				}
				return { entries: out, replayed: false };
			},

			async financeExpenses(workspaceID, query: FinanceExpenseQuery = {}) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				let rows = workspace.expenses;
				if (query.planId) rows = rows.filter((row) => row.planId === query.planId);
				if (query.periodId) rows = rows.filter((row) => row.periodId === query.periodId);
				if (query.categoryId)
					rows = rows.filter(
						(row) =>
							row.primaryCategoryId === query.categoryId ||
							row.items.some((item) => item.categoryId === query.categoryId)
					);
				if (query.accountId) rows = rows.filter((row) => row.accountId === query.accountId);
				if (query.q)
					rows = rows.filter((row) =>
						row.description.toLowerCase().includes(query.q!.toLowerCase())
					);
				if (query.from) rows = rows.filter((row) => row.occurredOn >= query.from!);
				if (query.to) rows = rows.filter((row) => row.occurredOn <= query.to!);
				rows = [...rows].sort(
					(a, b) =>
						b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt)
				);
				const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
				return { expenses: rows.slice(0, limit).map((row) => ({ ...row })), nextCursor: '' };
			},

			async financePeriodExpenses(periodID) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					if (
						!workspace.plans.some((plan) => plan.periods.some((period) => period.id === periodID))
					)
						continue;
					const rows = workspace.expenses
						.filter((row) => row.periodId === periodID)
						.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
					return { expenses: rows.map((row) => ({ ...row })), nextCursor: '' };
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeExpenseGet(id) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					const row = workspace.expenses.find((expense) => expense.id === id);
					if (row) return { ...row };
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeExpenseCreate(input: FinanceExpenseCreate): Promise<FinanceExpenseResult> {
				const { workspace, plan } = financePlanForActor(input.planId);
				requireFinanceWrite('finance:expense.write');
				const account = workspace.accounts.find(
					(row) => row.id === input.accountId && !row.archivedAt
				);
				if (!plan || !account) throw new AdminApiError(404, 'not found');
				if (!input.items.length) throw new AdminApiError(400, 'an expense needs at least one item');
				if (input.clientId) {
					const existing = workspace.expenses.find((row) => row.clientId === input.clientId);
					if (existing) return { expense: { ...existing }, replayed: true };
				}
				const occurredOn = input.occurredOn ?? today2(workspace);
				const periodID =
					plan.periods.find((p) => p.startsOn <= occurredOn && p.endsOn >= occurredOn)?.id ??
					plan.periods[0]?.id ??
					'';
				const items: FinanceExpenseItem[] = input.items.map((item, index) => {
					const category = plan.categories.find((row) => row.id === item.categoryId);
					if (!category) throw new AdminApiError(400, 'item category does not belong to this plan');
					const subItem = financeExpenseSubItem(plan, periodID, item.categoryId, item.subItemId);
					const amount = Math.round(item.quantity * item.unitPriceMinor);
					return {
						id: `twin-fin-exp-item-${financeSeq++}`,
						expenseId: '',
						categoryId: item.categoryId,
						name: item.name,
						barcode: item.barcode ?? null,
						quantity: item.quantity,
						unitPriceMinor: item.unitPriceMinor,
						amountMinor: amount,
						sortOrder: index,
						categoryName: category.name,
						subItemId: subItem?.id ?? null,
						subItemName: subItem?.name ?? null
					};
				});
				const total = items.reduce((sum, item) => sum + item.amountMinor, 0);
				const expense: FinanceExpense = {
					id: `twin-fin-exp-${financeSeq++}`,
					workspaceId: workspace.id,
					planId: plan.id,
					periodId: periodID,
					accountId: account.id,
					primaryCategoryId: items[0].categoryId,
					description: input.description,
					totalMinor: total,
					itemCount: items.length,
					currency: account.currency,
					occurredOn,
					clientId: input.clientId ?? null,
					createdBy: actor.id,
					version: 1,
					createdAt: tnow(),
					updatedAt: tnow(),
					planName: plan.name,
					primaryCategory: items[0].categoryName,
					accountName: account.name,
					items: items.map((item) => ({ ...item, expenseId: '' }))
				};
				expense.items = expense.items.map((item) => ({ ...item, expenseId: expense.id }));
				workspace.expenses.push(expense);
				const entry: FinanceLedgerEntry = {
					id: `twin-fin-led-${financeSeq++}`,
					workspaceId: workspace.id,
					accountId: account.id,
					kind: 'expense',
					amountMinor: -total,
					currency: account.currency,
					occurredOn: expense.occurredOn,
					description: expense.description,
					expenseId: expense.id,
					planId: plan.id,
					contributionId: null,
					transferId: null,
					counterAccountId: null,
					clientId: input.clientId ?? null,
					createdBy: actor.id,
					createdAt: tnow()
				};
				if (total > 0) {
					workspace.ledger.push(entry);
					account.balanceMinor -= total;
				}
				return { expense: { ...expense }, replayed: false };
			},

			async financeExpenseUpdate(id, patch: FinanceExpensePatch, expectedVersion) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					const expense = workspace.expenses.find((row) => row.id === id);
					if (!expense) continue;
					requireFinanceWrite('finance:expense.write');
					if (expectedVersion === undefined)
						throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
					if (expense.version !== expectedVersion)
						throw new AdminApiError(
							409,
							`version conflict (current ${expense.version})`,
							undefined,
							{
								currentVersion: expense.version
							}
						);
					const oldTotal = expense.totalMinor;
					const oldAccountID = expense.accountId;
					// Validate the whole patch before touching the row: the
					// real store runs this in one transaction, so a rejected
					// sub-item link must leave the expense untouched.
					const nextAccount =
						patch.accountId === undefined
							? undefined
							: workspace.accounts.find((row) => row.id === patch.accountId && !row.archivedAt);
					if (patch.accountId !== undefined && !nextAccount)
						throw new AdminApiError(404, 'not found');
					const nextOccurredOn = patch.occurredOn ?? expense.occurredOn;
					const plan = workspace.plans.find((row) => row.id === expense.planId);
					const nextPeriodID =
						plan?.periods.find((p) => p.startsOn <= nextOccurredOn && p.endsOn >= nextOccurredOn)
							?.id ??
						(patch.items ? plan?.periods[0]?.id : undefined) ??
						expense.periodId;
					const nextItems = patch.items
						? patch.items.map((item, index) => {
								if (!plan) throw new AdminApiError(400, 'plan missing');
								const category = plan.categories.find((row) => row.id === item.categoryId);
								if (!category)
									throw new AdminApiError(400, 'item category does not belong to this plan');
								const subItem = financeExpenseSubItem(
									plan,
									nextPeriodID,
									item.categoryId,
									item.subItemId
								);
								return {
									id: `twin-fin-exp-item-${financeSeq++}`,
									expenseId: expense.id,
									categoryId: item.categoryId,
									name: item.name,
									barcode: item.barcode ?? null,
									quantity: item.quantity,
									unitPriceMinor: item.unitPriceMinor,
									amountMinor: Math.round(item.quantity * item.unitPriceMinor),
									sortOrder: index,
									categoryName: category.name,
									subItemId: subItem?.id ?? null,
									subItemName: subItem?.name ?? null
								};
							})
						: expense.items;
					// No carried-item revalidation here: a metadata-only PATCH
					// preserves the historical links verbatim (lumen's policy),
					// even when the allocation was deleted or the period moves.
					// Only an explicit items patch revalidates (strictly, above).
					if (patch.description !== undefined) expense.description = patch.description;
					if (nextAccount) {
						expense.accountId = nextAccount.id;
						expense.accountName = nextAccount.name;
					}
					expense.occurredOn = nextOccurredOn;
					expense.periodId = nextPeriodID;
					if (patch.items) {
						expense.items = nextItems;
						expense.primaryCategoryId = expense.items[0].categoryId;
						expense.primaryCategory = expense.items[0].categoryName;
						expense.itemCount = expense.items.length;
						expense.totalMinor = expense.items.reduce((sum, item) => sum + item.amountMinor, 0);
					}
					expense.version++;
					expense.updatedAt = tnow();
					const ledger = workspace.ledger.find((row) => row.expenseId === expense.id);
					if (expense.totalMinor === 0) {
						workspace.ledger = workspace.ledger.filter((row) => row.expenseId !== expense.id);
					} else if (ledger) {
						ledger.accountId = expense.accountId;
						ledger.amountMinor = -expense.totalMinor;
						ledger.occurredOn = expense.occurredOn;
						ledger.description = expense.description;
					} else {
						workspace.ledger.push({
							id: `twin-fin-led-${financeSeq++}`,
							workspaceId: workspace.id,
							accountId: expense.accountId,
							kind: 'expense',
							amountMinor: -expense.totalMinor,
							currency: expense.currency,
							occurredOn: expense.occurredOn,
							description: expense.description,
							expenseId: expense.id,
							planId: expense.planId,
							contributionId: null,
							transferId: null,
							counterAccountId: null,
							clientId: null,
							createdBy: actor.id,
							createdAt: tnow()
						});
					}
					const oldAccount = workspace.accounts.find((row) => row.id === oldAccountID);
					const newAccount = workspace.accounts.find((row) => row.id === expense.accountId);
					if (oldAccount && newAccount && oldAccount.id !== newAccount.id) {
						oldAccount.balanceMinor += oldTotal;
						newAccount.balanceMinor -= expense.totalMinor;
					} else if (newAccount) {
						newAccount.balanceMinor += oldTotal - expense.totalMinor;
					}
					return { ...expense };
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeExpenseDelete(id, expectedVersion) {
				for (const workspace of financeWorkspaces) {
					if (!workspace.members.some((member) => member.userId === actor.id)) continue;
					const index = workspace.expenses.findIndex((row) => row.id === id);
					if (index < 0) continue;
					requireFinanceWrite('finance:expense.write');
					const expense = workspace.expenses[index];
					if (expectedVersion === undefined)
						throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
					if (expense.version !== expectedVersion)
						throw new AdminApiError(
							409,
							`version conflict (current ${expense.version})`,
							undefined,
							{
								currentVersion: expense.version
							}
						);
					const account = workspace.accounts.find((row) => row.id === expense.accountId);
					if (account) account.balanceMinor += expense.totalMinor;
					workspace.ledger = workspace.ledger.filter((row) => row.expenseId !== expense.id);
					workspace.expenses.splice(index, 1);
					return;
				}
				throw new AdminApiError(404, 'not found');
			},

			async financeLinks(planID) {
				const { workspace } = financePlanForActor(planID);
				requireFinanceRead(workspace);
				return financeLinks.filter((row) => row.sourcePlanId === planID).map((row) => ({ ...row }));
			},

			async financeLinkCreate(planID, input: FinanceLinkCreate) {
				const { workspace: sourceWorkspace, plan: sourcePlan } = financePlanForActor(planID);
				requireFinanceWrite('finance:contribution.write');
				if (!['plan_funding', 'workspace_contribution'].includes(input.purpose))
					throw new AdminApiError(400, 'unknown link purpose');
				if (
					!['one_off', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'].includes(
						input.cadence
					)
				)
					throw new AdminApiError(400, 'unknown link cadence');
				if (!['envelope', 'transfer'].includes(input.mode))
					throw new AdminApiError(400, 'unknown link mode');
				if (input.amountMinor <= 0) throw new AdminApiError(400, 'a link amount must be positive');
				if (!input.startsOn) throw new AdminApiError(400, 'startsOn is required');
				financeDate('startsOn', input.startsOn);
				if (input.endsOn) {
					financeDate('endsOn', input.endsOn);
					if (input.endsOn < input.startsOn)
						throw new AdminApiError(400, 'endsOn must not be before startsOn');
				}
				if (
					input.startsOn < sourcePlan.startsOn ||
					(sourcePlan.endsOn !== null && input.startsOn > sourcePlan.endsOn)
				)
					throw new AdminApiError(400, 'startsOn is outside the source plan');
				let targetWorkspace: TwinFinanceWorkspace;
				let targetPlan: TwinFinancePlan | null = null;
				if (input.purpose === 'plan_funding') {
					if (!input.targetPlanId) throw new AdminApiError(400, 'plan funding needs a target plan');
					const target = financePlanForActor(input.targetPlanId);
					targetWorkspace = target.workspace;
					targetPlan = target.plan;
					if (targetPlan.id === sourcePlan.id)
						throw new AdminApiError(400, 'a plan cannot fund itself');
					if (targetPlan.endsOn !== null && input.startsOn > targetPlan.endsOn)
						throw new AdminApiError(400, 'the link starts after the target plan ends');
					if (targetPlan.currency !== sourcePlan.currency)
						throw new AdminApiError(400, 'MVP links require the same currency');
				} else {
					if (!input.targetWorkspaceId)
						throw new AdminApiError(400, 'a workspace contribution needs a target workspace');
					targetWorkspace = financeForActor(input.targetWorkspaceId);
					if (targetWorkspace.defaultCurrency !== sourcePlan.currency)
						throw new AdminApiError(400, 'MVP links require the same currency');
					if (input.mode !== 'transfer')
						throw new AdminApiError(400, 'a workspace contribution requires transfer mode');
				}
				let sourceAccount: FinanceAccount | null = null;
				let targetAccount: FinanceAccount | null = null;
				if (input.mode === 'envelope') {
					if (input.sourceAccountId || input.targetAccountId)
						throw new AdminApiError(400, 'envelope links carry no accounts');
				} else {
					if (!input.sourceAccountId || !input.targetAccountId)
						throw new AdminApiError(400, 'transfer links need both accounts');
					sourceAccount = financeAccountForActor(input.sourceAccountId).account;
					targetAccount = financeAccountForActor(input.targetAccountId).account;
					if (
						!sourceWorkspace.accounts.some((row) => row.id === sourceAccount!.id) ||
						['credit_card', 'loan'].includes(sourceAccount.type) ||
						!targetWorkspace.accounts.some((row) => row.id === targetAccount!.id) ||
						['credit_card', 'loan'].includes(targetAccount!.type)
					)
						throw new AdminApiError(400, 'the accounts must be source/target workspace assets');
					if (
						sourceAccount.currency !== sourcePlan.currency ||
						targetAccount.currency !== sourcePlan.currency
					)
						throw new AdminApiError(400, 'MVP links require the same currency');
				}
				if (
					financeLinks.some(
						(row) =>
							row.status === 'active' &&
							row.sourcePlanId === sourcePlan.id &&
							row.purpose === input.purpose &&
							row.cadence === input.cadence &&
							(row.targetPlanId ?? row.targetWorkspaceId) === (targetPlan?.id ?? targetWorkspace.id)
					)
				)
					throw new AdminApiError(409, 'duplicate or conflicting row');
				const link: TwinFinanceLink = {
					id: `twin-fin-link-${financeSeq++}`,
					purpose: input.purpose,
					sourcePlanId: sourcePlan.id,
					sourcePlanName: sourcePlan.name,
					sourceWorkspaceId: sourceWorkspace.id,
					sourceWorkspaceName: sourceWorkspace.name,
					targetPlanId: targetPlan?.id ?? null,
					targetPlanName: targetPlan?.name ?? null,
					targetWorkspaceId: targetWorkspace.id,
					targetWorkspaceName: targetWorkspace.name,
					sourceAccountId: sourceAccount?.id ?? null,
					sourceAccountName: sourceAccount?.name ?? null,
					targetAccountId: targetAccount?.id ?? null,
					targetAccountName: targetAccount?.name ?? null,
					amountMinor: input.amountMinor,
					currency: sourcePlan.currency,
					cadence: input.cadence,
					mode: input.mode,
					anonymous: input.anonymous ?? false,
					autoConfirm: input.autoConfirm ?? false,
					startsOn: input.startsOn,
					endsOn: input.endsOn ?? null,
					status: 'active',
					version: 1,
					createdAt: tnow(),
					updatedAt: tnow(),
					createdBy: actor.id
				};
				const through =
					today2(sourceWorkspace) > input.startsOn ? today2(sourceWorkspace) : input.startsOn;
				financeEnsurePlanPeriods(sourcePlan, sourceWorkspace, through);
				if (targetPlan) financeEnsurePlanPeriods(targetPlan, targetWorkspace, through);
				financeLinks.push(link);
				financeEnsureContributions(sourcePlan.id);
				return { ...link };
			},

			async financeLinkUpdate(id, patch: FinanceLinkPatch, expectedVersion) {
				const link = financeLinks.find((row) => row.id === id);
				if (!link) throw new AdminApiError(404, 'not found');
				// Keep archived workspaces resolvable so the reactivation gate
				// can answer 409 (the live membership path still answers 404).
				const source = financeWorkspaces.find((w) => w.id === link.sourceWorkspaceId);
				const target = financeWorkspaces.find((w) => w.id === link.targetWorkspaceId);
				if (!source?.members.some((member) => member.userId === actor.id))
					throw new AdminApiError(404, 'not found');
				if (link.sourceWorkspaceId !== link.targetWorkspaceId) {
					if (!target?.members.some((member) => member.userId === actor.id))
						throw new AdminApiError(404, 'not found');
				}
				requireFinanceWrite('finance:contribution.write');
				if (expectedVersion === undefined)
					throw new AdminApiError(428, 'If-Match (or expectedVersion) is required');
				if (link.version !== expectedVersion)
					throw new AdminApiError(409, `version conflict (current ${link.version})`, undefined, {
						currentVersion: link.version
					});
				if (link.status === 'unlinked') throw new AdminApiError(409, 'the link is unlinked');
				if (patch.status !== undefined && !['active', 'paused', 'completed'].includes(patch.status))
					throw new AdminApiError(400, 'status must be active, paused or completed');
				// An archived plan/workspace can never become a live endpoint
				// again; reactivation would let the generator emit fresh planned
				// rows into an archived envelope. Validate before mutating.
				if ((patch.status ?? link.status) === 'active') {
					const sourcePlan = financePlanById(link.sourcePlanId);
					const targetPlan = link.targetPlanId ? financePlanById(link.targetPlanId) : undefined;
					if (
						!source ||
						!target ||
						source.archivedAt !== null ||
						target.archivedAt !== null ||
						sourcePlan?.status !== 'active' ||
						(link.targetPlanId !== null && targetPlan?.status !== 'active')
					)
						throw new AdminApiError(409, "the link's plan or workspace is archived");
				}
				if (patch.amountMinor !== undefined) {
					if (patch.amountMinor <= 0)
						throw new AdminApiError(400, 'a link amount must be positive');
					link.amountMinor = patch.amountMinor;
					for (const row of financeContributions) {
						if (row.linkId === link.id && row.status === 'planned')
							row.amountMinor = patch.amountMinor;
					}
				}
				if (patch.anonymous !== undefined) link.anonymous = patch.anonymous;
				if (patch.autoConfirm !== undefined) link.autoConfirm = patch.autoConfirm;
				if (patch.status !== undefined) {
					link.status = patch.status;
					if (patch.status !== 'active') financeCancelFuturePlanned(link, source!);
				}
				link.version++;
				link.updatedAt = tnow();
				if (link.status === 'active') {
					// Resume is a lazy ensure: create every missing source period
					// through the source-workspace local today BEFORE topping up
					// the planned rows (lumen's UpdateLink → EnsurePeriods path).
					const { workspace: sourceWorkspace, plan: sourcePlan } = financePlanForActor(
						link.sourcePlanId
					);
					financeEnsurePlanPeriods(sourcePlan, sourceWorkspace, today2(sourceWorkspace));
					financeEnsureContributions(link.sourcePlanId);
				}
				return { ...link };
			},

			async financeLinkUnlink(id) {
				const link = financeLinks.find((row) => row.id === id);
				if (!link) throw new AdminApiError(404, 'not found');
				const source = financeWorkspaces.find(
					(w) => w.id === link.sourceWorkspaceId && !w.archivedAt
				);
				const target = financeWorkspaces.find(
					(w) => w.id === link.targetWorkspaceId && !w.archivedAt
				);
				if (!source?.members.some((member) => member.userId === actor.id))
					throw new AdminApiError(404, 'not found');
				if (link.sourceWorkspaceId !== link.targetWorkspaceId) {
					if (!target?.members.some((member) => member.userId === actor.id))
						throw new AdminApiError(404, 'not found');
				}
				requireFinanceWrite('finance:contribution.write');
				link.status = 'unlinked';
				link.version++;
				link.updatedAt = tnow();
				financeCancelFuturePlanned(link, source!);
				return { ...link };
			},

			async financeContributions(workspaceID, query: FinanceContributionQuery = {}) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				let rows = financeContributions.filter(
					(row) => row.sourceWorkspaceId === workspaceID || row.targetWorkspaceId === workspaceID
				);
				if (query.role === 'source')
					rows = rows.filter((row) => row.sourceWorkspaceId === workspaceID);
				if (query.role === 'target')
					rows = rows.filter((row) => row.targetWorkspaceId === workspaceID);
				if (query.planId)
					rows = rows.filter(
						(row) => row.sourcePlanId === query.planId || row.targetPlanId === query.planId
					);
				if (query.linkId) rows = rows.filter((row) => row.linkId === query.linkId);
				if (query.status) rows = rows.filter((row) => row.status === query.status);
				if (query.periodId)
					rows = rows.filter(
						(row) => row.sourcePeriodId === query.periodId || row.targetPeriodId === query.periodId
					);
				if (query.from) rows = rows.filter((row) => row.dueOn >= query.from!);
				if (query.to) rows = rows.filter((row) => row.dueOn <= query.to!);
				rows = [...rows].sort((a, b) => b.dueOn.localeCompare(a.dueOn) || b.id.localeCompare(a.id));
				const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
				const cursor = query.cursor ? parseFinanceContributionCursor(query.cursor) : null;
				if (cursor)
					rows = rows.filter(
						(row) =>
							row.dueOn < cursor.dueOn ||
							(row.dueOn === cursor.dueOn && row.id.localeCompare(cursor.id) < 0)
					);
				const page = rows.slice(0, limit);
				return {
					contributions: page.map(financeContributionRow),
					nextCursor:
						rows.length > limit && page.length > 0
							? financeContributionCursor(page[page.length - 1])
							: ''
				};
			},

			async financeContributionConfirm(id) {
				requireFinanceWrite('finance:contribution.write');
				const { row, source, target, sourceMember, targetMember } = financeContributionForActor(id);
				if (!sourceMember || !source) throw new AdminApiError(404, 'not found');
				if (!targetMember) {
					const link = financeLinks.find((item) => item.id === row.linkId);
					// Lost target access: only a still-planned row on an ACTIVE
					// link pauses it (a settled row must not pause history). The
					// pause cancels FUTURE planned rows only; past-due rows keep
					// their settle-ability.
					if (link && link.status === 'active' && row.status === 'planned') {
						link.status = 'paused';
						link.version++;
						link.updatedAt = tnow();
						financeCancelFuturePlanned(link, source);
					}
					throw new AdminApiError(404, 'not found');
				}
				if (row.status !== 'planned')
					throw new AdminApiError(409, 'the contribution is already settled');
				const link = financeLinks.find((item) => item.id === row.linkId);
				if (!link) throw new AdminApiError(404, 'not found');
				// No money may enter an archived target envelope, even for a
				// past-due row: pause an active link and refuse settlement.
				const targetPlan = link.targetPlanId ? financePlanById(link.targetPlanId) : undefined;
				if (link.targetPlanId !== null && targetPlan?.status !== 'active') {
					if (link.status === 'active') {
						link.status = 'paused';
						link.version++;
						link.updatedAt = tnow();
						financeCancelFuturePlanned(link, source);
					}
					throw new AdminApiError(409, 'the target plan is archived');
				}
				// A past-due planned row stays confirmable after pause/complete/
				// unlink; a future one on a non-active link is rejected.
				if (link.status !== 'active' && row.dueOn > today2(source))
					throw new AdminApiError(409, 'the link is not active');
				if (!target) throw new AdminApiError(404, 'not found');
				if (link.mode === 'transfer') {
					if (!link.sourceAccountId || !link.targetAccountId)
						throw new AdminApiError(400, 'transfer accounts are missing');
					const sourceAccount = source.accounts.find((item) => item.id === link.sourceAccountId);
					const targetAccount = target.accounts.find((item) => item.id === link.targetAccountId);
					if (!sourceAccount || !targetAccount) throw new AdminApiError(404, 'not found');
					const transferId = `twin-fin-transfer-${financeSeq++}`;
					const sourceEntry: FinanceLedgerEntry = {
						id: `twin-fin-led-${financeSeq++}`,
						workspaceId: source.id,
						accountId: sourceAccount.id,
						kind: 'transfer',
						amountMinor: -row.amountMinor,
						currency: row.currency,
						occurredOn: row.dueOn,
						description: row.purpose === 'plan_funding' ? 'Plan funding' : 'Contribution',
						expenseId: null,
						planId: row.sourcePlanId,
						contributionId: row.id,
						transferId,
						counterAccountId: targetAccount.id,
						clientId: null,
						createdBy: actor.id,
						createdAt: tnow()
					};
					const targetEntry: FinanceLedgerEntry = {
						...sourceEntry,
						id: `twin-fin-led-${financeSeq++}`,
						workspaceId: target.id,
						accountId: targetAccount.id,
						amountMinor: row.amountMinor,
						planId: row.targetPlanId,
						counterAccountId: sourceAccount.id,
						// Anonymous hides the contributor on the target-facing
						// ledger row; the source row keeps the audit identity.
						createdBy: link.anonymous ? null : sourceEntry.createdBy
					};
					source.ledger.push(sourceEntry);
					target.ledger.push(targetEntry);
					sourceAccount.balanceMinor -= row.amountMinor;
					targetAccount.balanceMinor += row.amountMinor;
				}
				row.status = 'confirmed';
				row.confirmedAt = tnow();
				row.createdBy = link.anonymous && !sourceMember ? null : link.createdBy;
				row.linkStatus = link.status;
				if (!row.targetPeriodId && row.targetPlanId) {
					const targetPlan = target.plans.find((plan) => plan.id === row.targetPlanId);
					row.targetPeriodId = financePeriodContaining(targetPlan, row.dueOn)?.id ?? null;
				}
				return financeContributionRow(row);
			},

			async financeContributionSkip(id) {
				requireFinanceWrite('finance:contribution.write');
				const { row, sourceMember, targetMember } = financeContributionForActor(id);
				if (!sourceMember || !targetMember) throw new AdminApiError(404, 'not found');
				if (row.status !== 'planned')
					throw new AdminApiError(409, 'the contribution is already settled');
				row.status = 'skipped';
				return financeContributionRow(row);
			},

			async financeOverview(workspaceID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceRead(workspace);
				const month = today2(workspace).slice(0, 7);
				const contributions = financeContributions.filter(
					(row) =>
						row.purpose === 'workspace_contribution' &&
						row.targetWorkspaceId === workspaceID &&
						row.dueOn.startsWith(month)
				);
				const plans = workspace.plans
					.filter((plan) => plan.status === 'active')
					.map((plan) => {
						// Confirmed history survives unlink/pause: count every
						// contribution targeting the plan, whatever the link's
						// current lifecycle status.
						const rows = financeContributions.filter((row) => row.targetPlanId === plan.id);
						return {
							planId: plan.id,
							name: plan.name,
							currency: plan.currency,
							fundedMinor: rows
								.filter((row) => row.status === 'confirmed')
								.reduce((sum, row) => sum + row.amountMinor, 0),
							expectedMinor: rows
								.filter((row) => row.status !== 'skipped')
								.reduce((sum, row) => sum + row.amountMinor, 0)
						};
					});
				return {
					workspaceId: workspace.id,
					workspaceName: workspace.name,
					currency: workspace.defaultCurrency,
					timezone: workspace.timezone,
					month,
					expectedMinor: contributions
						.filter((row) => row.status !== 'skipped')
						.reduce((sum, row) => sum + row.amountMinor, 0),
					actualMinor: contributions
						.filter((row) => row.status === 'confirmed')
						.reduce((sum, row) => sum + row.amountMinor, 0),
					activeLinks: financeLinks.filter(
						(row) =>
							row.purpose === 'workspace_contribution' &&
							row.targetWorkspaceId === workspaceID &&
							row.status === 'active'
					).length,
					plans
				};
			},

			async financePlanAnalysis(planID, periodID) {
				const { workspace, plan } = financePlanForActor(planID);
				requireFinanceAnalysisRead(workspace);
				const today = today2(workspace);
				let period: TwinFinancePeriod | undefined;
				if (periodID) {
					period = plan.periods.find((row) => row.id === periodID);
					if (!period) throw new AdminApiError(404, 'not found');
				} else {
					period =
						plan.periods.find((row) => row.startsOn <= today && row.endsOn >= today) ??
						plan.periods[plan.periods.length - 1];
				}
				if (!period) throw new AdminApiError(404, 'not found');
				const budget = financeBudgetRow(period, workspace.timezone);
				const sourced = financeContributions.filter(
					(row) => row.sourcePeriodId === period!.id && row.status !== 'skipped'
				);
				const targeted = financeContributions.filter((row) => row.targetPeriodId === period!.id);
				budget.plannedSavingsMinor = sourced.reduce((sum, row) => sum + row.amountMinor, 0);
				budget.allocatedMinor += budget.plannedSavingsMinor;
				budget.unallocatedMinor = budget.plannedIncomeMinor - budget.allocatedMinor;
				budget.fundedMinor = targeted
					.filter((row) => row.status === 'confirmed')
					.reduce((sum, row) => sum + row.amountMinor, 0);
				budget.savingsExpectedMinor = targeted
					.filter((row) => row.status !== 'skipped')
					.reduce((sum, row) => sum + row.amountMinor, 0);
				const expenseBudget = period.lines
					.filter((line) => line.kind === 'expense')
					.reduce((sum, line) => sum + line.amountMinor, 0);
				const debtCommitments = period.lines
					.filter((line) => line.kind !== 'expense')
					.reduce((sum, line) => sum + line.amountMinor, 0);
				const expenses = workspace.expenses.filter((row) => row.periodId === period.id);
				const spent = financeSpentOf(expenses);
				const categoryBudget = new Map<string, number>();
				const categoryNames = new Map<string, string>();
				for (const line of period.lines) {
					if (line.kind !== 'expense' || !line.categoryId) continue;
					categoryBudget.set(
						line.categoryId,
						(categoryBudget.get(line.categoryId) ?? 0) + line.amountMinor
					);
					const category = plan.categories.find((row) => row.id === line.categoryId);
					if (category) categoryNames.set(category.id, category.name);
				}
				const categorySpent = new Map<string, number>();
				for (const expense of expenses) {
					for (const item of expense.items) {
						categorySpent.set(
							item.categoryId,
							(categorySpent.get(item.categoryId) ?? 0) + item.amountMinor
						);
						categoryNames.set(item.categoryId, item.categoryName);
					}
				}
				const categoryIDs = new Set([...categoryBudget.keys(), ...categorySpent.keys()]);
				const categories = [...categoryIDs]
					.map((id) => {
						const budgetMinor = categoryBudget.get(id) ?? 0;
						const spentMinor = categorySpent.get(id) ?? 0;
						return {
							categoryId: id,
							name: categoryNames.get(id) ?? id,
							budgetMinor,
							spentMinor,
							remainingMinor: budgetMinor - spentMinor,
							unbudgeted: budgetMinor === 0 && spentMinor > 0
						};
					})
					.sort(
						(a, b) =>
							Number(a.unbudgeted) - Number(b.unbudgeted) ||
							b.spentMinor - a.spentMinor ||
							a.name.localeCompare(b.name)
					);
				const debtPayments = new Map<string, number>();
				for (const line of period.lines) {
					if (line.kind === 'debt_payment' && line.accountId)
						debtPayments.set(
							line.accountId,
							(debtPayments.get(line.accountId) ?? 0) + line.amountMinor
						);
				}
				let cashAvailable = 0;
				let cardDue = 0;
				let loanDue = 0;
				const loans: FinanceLoanAnalysis[] = [];
				for (const account of workspace.accounts.filter((row) => !row.archivedAt)) {
					if (['cash', 'bank', 'ewallet'].includes(account.type))
						cashAvailable += account.balanceMinor;
					if (account.type === 'credit_card') cardDue += -account.balanceMinor;
					if (account.type === 'loan') {
						const outstanding = -account.balanceMinor;
						// Presence matters: a PRESENT zero debt line is an
						// explicit "pay nothing this period"; an ABSENT
						// line falls back to the full outstanding balance.
						// Either way the shared formula caps at the
						// outstanding balance — a present line may overpay,
						// and an overpaid loan (positive balance) pays
						// nothing and schedules nothing, line or no line.
						const payment = financeLoanPayment(
							outstanding,
							debtPayments.get(account.id) ?? outstanding
						);
						// Cash and the loan rows agree by construction: the
						// same resolved payment is both due and scheduled.
						loanDue += payment;
						const { schedule, truncated } = financeLoanSchedule(
							outstanding,
							payment,
							account.interestRateBps ?? 0
						);
						loans.push({
							accountId: account.id,
							name: account.name,
							outstandingMinor: outstanding,
							rateBps: account.interestRateBps ?? 0,
							paymentMinor: payment,
							monthsRemaining:
								schedule.length > 0 && schedule[schedule.length - 1].closingMinor === 0
									? schedule.length
									: null,
							truncated,
							schedule
						});
					}
				}
				const earned = workspace.ledger
					.filter(
						(row) =>
							row.kind === 'income' &&
							row.occurredOn >= period!.startsOn &&
							row.occurredOn <= period!.endsOn
					)
					.reduce((sum, row) => sum + row.amountMinor, 0);
				const memberContributions = financeContributions
					.filter(
						(row) =>
							row.status === 'confirmed' &&
							row.purpose === 'workspace_contribution' &&
							row.targetWorkspaceId === workspace.id &&
							row.dueOn >= period!.startsOn &&
							row.dueOn <= period!.endsOn
					)
					.reduce((sum, row) => sum + row.amountMinor, 0);
				const days = Math.max(
					1,
					Math.round(
						(financeDay(period.endsOn).getTime() - financeDay(period.startsOn).getTime()) / DAY
					) + 1
				);
				const elapsed = Math.min(
					days,
					Math.max(
						0,
						Math.round(
							(financeDay(today).getTime() - financeDay(period.startsOn).getTime()) / DAY
						) + 1
					)
				);
				const index = plan.periods.findIndex((row) => row.id === period!.id);
				const previousPeriod = index > 0 ? plan.periods[index - 1] : null;
				const previous = previousPeriod
					? {
							periodId: previousPeriod.id,
							startsOn: previousPeriod.startsOn,
							endsOn: previousPeriod.endsOn,
							expenseBudgetMinor: previousPeriod.lines
								.filter((line) => line.kind === 'expense')
								.reduce((sum, line) => sum + line.amountMinor, 0),
							spentMinor: financeSpentOf(
								workspace.expenses.filter((row) => row.periodId === previousPeriod.id)
							),
							budgetRemainingMinor: 0
						}
					: null;
				if (previous)
					previous.budgetRemainingMinor = previous.expenseBudgetMinor - previous.spentMinor;
				const expectedSpent = expenseBudget > 0 ? Math.round((expenseBudget * elapsed) / days) : 0;
				return {
					planId: plan.id,
					planName: plan.name,
					workspaceId: workspace.id,
					currency: plan.currency,
					period: financePeriodRow(period, workspace.timezone),
					accrual: {
						plannedIncomeMinor: period.plannedIncomeMinor,
						expenseBudgetMinor: expenseBudget,
						spentMinor: spent,
						budgetRemainingMinor: expenseBudget - spent,
						allocatedMinor: budget.allocatedMinor,
						unallocatedMinor: budget.unallocatedMinor,
						plannedSavingsMinor: budget.plannedSavingsMinor,
						fundedMinor: budget.fundedMinor,
						savingsExpectedMinor: budget.savingsExpectedMinor,
						debtCommitmentsMinor: debtCommitments
					},
					cash: {
						cashAvailableMinor: cashAvailable,
						cardDueMinor: cardDue,
						loanDueMinor: loanDue,
						debtDueMinor: cardDue + loanDue,
						cashAfterDebtMinor: cashAvailable - cardDue - loanDue
					},
					income: { earnedMinor: earned, memberContributionsMinor: memberContributions },
					savings: {
						fundedMinor: budget.fundedMinor,
						expectedMinor: budget.savingsExpectedMinor,
						progressPercent:
							budget.savingsExpectedMinor > 0
								? Math.min(
										100,
										Math.round((budget.fundedMinor / budget.savingsExpectedMinor) * 100)
									)
								: 0
					},
					categories,
					pace: {
						dayOfPeriod: elapsed,
						daysInPeriod: days,
						expectedSpentMinor: expectedSpent,
						varianceMinor: spent - expectedSpent
					},
					previous,
					loans
				};
			},

			async financeWorkspaceAnalysis(workspaceID) {
				const workspace = financeForActor(workspaceID);
				requireFinanceAnalysisRead(workspace);
				const today = today2(workspace);
				const month = today.slice(0, 7);
				let cashAvailable = 0;
				let cardDue = 0;
				let loanDue = 0;
				const debtPayments = new Map<string, number>();
				// Current-month debt reads CURRENT periods ONLY: a future or ended
				// plan's latest period must not leak a debt line into this month.
				// The rollup row below still shows that latest period.
				for (const plan of workspace.plans) {
					if (plan.status !== 'active') continue;
					const period = plan.periods.find((row) => row.startsOn <= today && row.endsOn >= today);
					for (const line of period?.lines ?? []) {
						if (line.kind === 'debt_payment' && line.accountId)
							debtPayments.set(
								line.accountId,
								(debtPayments.get(line.accountId) ?? 0) + line.amountMinor
							);
					}
				}
				for (const account of workspace.accounts.filter((row) => !row.archivedAt)) {
					if (['cash', 'bank', 'ewallet'].includes(account.type))
						cashAvailable += account.balanceMinor;
					if (account.type === 'credit_card') cardDue += -account.balanceMinor;
					if (account.type === 'loan') {
						const outstanding = -account.balanceMinor;
						// Same shared formula as the plan analysis: present or
						// absent, an overpaid loan (positive balance) is due 0.
						loanDue += financeLoanPayment(outstanding, debtPayments.get(account.id) ?? outstanding);
					}
				}
				const earned = workspace.ledger
					.filter((row) => row.kind === 'income' && row.occurredOn.startsWith(month))
					.reduce((sum, row) => sum + row.amountMinor, 0);
				const memberContributions = financeContributions
					.filter(
						(row) =>
							row.status === 'confirmed' &&
							row.purpose === 'workspace_contribution' &&
							row.targetWorkspaceId === workspace.id &&
							row.dueOn.startsWith(month)
					)
					.reduce((sum, row) => sum + row.amountMinor, 0);
				let funded = 0;
				let expected = 0;
				const plans = workspace.plans
					.filter((plan) => plan.status === 'active')
					.map((plan) => {
						// The rollup ROW keeps current-or-latest (lumen's rollup
						// selection); only the debt map above is current-only.
						const period =
							plan.periods.find((row) => row.startsOn <= today && row.endsOn >= today) ??
							plan.periods[plan.periods.length - 1];
						if (!period) return null;
						const expenseBudget = period.lines
							.filter((line) => line.kind === 'expense')
							.reduce((sum, line) => sum + line.amountMinor, 0);
						const spent = financeSpentOf(
							workspace.expenses.filter((row) => row.periodId === period.id)
						);
						const planFunded = financeContributions
							.filter((row) => row.targetPeriodId === period.id && row.status === 'confirmed')
							.reduce((sum, row) => sum + row.amountMinor, 0);
						const planExpected = financeContributions
							.filter((row) => row.targetPeriodId === period.id && row.status !== 'skipped')
							.reduce((sum, row) => sum + row.amountMinor, 0);
						funded += planFunded;
						expected += planExpected;
						const debtCommitments = period.lines
							.filter((line) => line.kind !== 'expense')
							.reduce((sum, line) => sum + line.amountMinor, 0);
						const plannedSavings = financeContributions
							.filter((row) => row.sourcePeriodId === period.id && row.status !== 'skipped')
							.reduce((sum, row) => sum + row.amountMinor, 0);
						const allocated =
							period.lines.reduce((sum, line) => sum + line.amountMinor, 0) + plannedSavings;
						return {
							planId: plan.id,
							name: plan.name,
							periodId: period.id,
							periodStartsOn: period.startsOn,
							periodEndsOn: period.endsOn,
							plannedIncomeMinor: period.plannedIncomeMinor,
							expenseBudgetMinor: expenseBudget,
							debtCommitmentsMinor: debtCommitments,
							spentMinor: spent,
							budgetRemainingMinor: expenseBudget - spent,
							allocatedMinor: allocated,
							unallocatedMinor: period.plannedIncomeMinor - allocated,
							plannedSavingsMinor: plannedSavings,
							fundedMinor: planFunded,
							savingsExpectedMinor: planExpected
						};
					})
					.filter((row): row is NonNullable<typeof row> => row !== null);
				const workspaceContributions = financeContributions.filter(
					(row) =>
						row.purpose === 'workspace_contribution' &&
						row.targetWorkspaceId === workspace.id &&
						row.dueOn.startsWith(month)
				);
				const workspaceExpected = workspaceContributions
					.filter((row) => row.status !== 'skipped')
					.reduce((sum, row) => sum + row.amountMinor, 0);
				const workspaceActual = workspaceContributions
					.filter((row) => row.status === 'confirmed')
					.reduce((sum, row) => sum + row.amountMinor, 0);
				return {
					workspaceId: workspace.id,
					workspaceName: workspace.name,
					currency: workspace.defaultCurrency,
					month,
					cash: {
						cashAvailableMinor: cashAvailable,
						cardDueMinor: cardDue,
						loanDueMinor: loanDue,
						debtDueMinor: cardDue + loanDue,
						cashAfterDebtMinor: cashAvailable - cardDue - loanDue
					},
					income: { earnedMinor: earned, memberContributionsMinor: memberContributions },
					savings: {
						fundedMinor: funded,
						expectedMinor: expected,
						progressPercent: expected > 0 ? Math.min(100, Math.round((funded / expected) * 100)) : 0
					},
					workspaceExpectedMinor: workspaceExpected,
					workspaceActualMinor: workspaceActual,
					plans
				};
			},

			// ---- the bell (reads/marks only; the send door is not a portal verb) ----
			async notifications(query: NotificationQuery = {}) {
				const now = clock();
				// The first page's cursor is "now" — the twin's frozen clock makes
				// a row created in the SAME millisecond as the read equal to the
				// cutoff, so the inclusive-by-one-ms default keeps it visible
				// (lumen's request clock always lands after the committed row).
				let before = now + 1;
				if (query.before) {
					const parsed = Date.parse(query.before);
					if (!Number.isFinite(parsed))
						throw new AdminApiError(400, 'before must be an RFC 3339 timestamp');
					before = parsed;
				}
				let limit = query.limit ?? 20;
				if (!Number.isFinite(limit) || limit <= 0) limit = 20;
				if (limit > 100) limit = 100;
				const items = notificationRows
					.filter(
						(row) =>
							row.userId === actor.id &&
							Date.parse(row.expiresAt) > now &&
							Date.parse(row.createdAt) < before &&
							(query.unread !== true || row.readAt === null)
					)
					.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
					.slice(0, limit)
					.map(notificationRow);
				// Only a FULL page can have more behind it (lumen's cursor rule).
				const nextBefore = items.length === limit ? items[items.length - 1].createdAt : null;
				return { items, nextBefore } satisfies NotificationPage;
			},

			async notificationsUnreadCount() {
				const now = clock();
				return notificationRows.filter(
					(row) => row.userId === actor.id && row.readAt === null && Date.parse(row.expiresAt) > now
				).length;
			},

			async notificationMarkRead(id) {
				const row = notificationRows.find(
					(n) => n.id === id && n.userId === actor.id && Date.parse(n.expiresAt) > clock()
				);
				// Foreign, expired, unknown: the ONE denial (existence is not a signal).
				if (!row) throw new AdminApiError(404, 'not found');
				row.readAt = tnow(); // idempotent: a second call simply re-stamps
			},

			async notificationsMarkAllRead() {
				const now = clock();
				let updated = 0;
				for (const row of notificationRows) {
					if (row.userId === actor.id && row.readAt === null && Date.parse(row.expiresAt) > now) {
						row.readAt = tnow();
						updated++;
					}
				}
				return updated;
			}
		};
	};

	return Object.assign(build(options.actor ?? 'admin'), {
		as: (username: string) => build(username)
	});
}

/** Singleton for the session (module state = the "server process"). */
export const mockApi = createMockApi();
