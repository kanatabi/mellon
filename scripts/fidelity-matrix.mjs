#!/usr/bin/env node
/**
 * The portal fidelity matrix — the round's screen census.
 *
 * Every design screen lives in ONE OpenPencil document (`tab-2`,
 * design-mockupUntitled.fig): the desktop screens are frames inside the
 * `Screens` page's sections, the phone/tablet boards live under
 * `Mobile · responsive`, and the kit sheets sit on `Components` and
 * `Foundations`. This script walks those four pages, exports each real
 * screen through the OpenPencil MCP, crops the shadow-padded phone and
 * tablet renders to their TRUE viewport, and writes the machine matrix
 * (`qa/fidelity-matrix.json`) plus its human summary.
 *
 * WHY THE MCP (and not playwright): the mockup is a .fig, not a URL —
 * playwright has nothing to load. The MCP is the document's own renderer,
 * and its export is what the slices compare against. `export_image` is
 * called SEQUENTIALLY on purpose: parallel tool calls break the app's MCP
 * session (observed), and the export is a canvas render, not a network I/O
 * worth pipelining.
 *
 * NO DEPENDENCIES: the stdio MCP client is ~60 lines of JSON-RPC over a
 * child process, and the PNG crop is inflate → defilter → re-encode with
 * node:zlib. The exported images are 8-bit RGBA/RGB, non-interlaced, which
 * is the only shape this cropper accepts (it refuses anything else loudly
 * rather than silently writing a wrong image).
 *
 * Usage:
 *   node scripts/fidelity-matrix.mjs inventory   # frames only -> qa/fidelity-frames.json
 *   node scripts/fidelity-matrix.mjs export      # sequential export + crop (+ inventory)
 *   node scripts/fidelity-matrix.mjs matrix      # json + md from the cached inventory
 *   node scripts/fidelity-matrix.mjs all         # export, then matrix
 *
 * Flags:
 *   --refs <dir>      full-size refs (default /home/fzr/tmp-jsx/design-refs/full)
 *   --qa <dir>        machine artefacts (default /home/fzr/tmp-jsx/qa)
 *   --reviews <dir>   the markdown summary (default /home/fzr/tmp-jsx/reviews)
 *   --mcp <bin>       MCP server binary (default $OPENPENCIL_MCP_BIN or openpencil-mcp)
 *   --force           re-export even when the PNG already exists (the fresh
 *                     render replaces the ref; same rename, same crop path)
 *   --help            print the usage line
 *
 * Export evidence lands in `qa/fidelity-export.json`; `matrix` replays it, so
 * a later regeneration keeps each frame's export status instead of forgetting
 * how the refs on disk got there.
 *
 * Existing PNGs are NEVER overwritten with different bytes absent `--force`:
 * an export that differs from the file on disk is reported in the matrix, not
 * applied (other slices already pinned those refs). Identical images are a
 * no-op — comparison is by pixels, so a re-encode by another tool is not a
 * conflict.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { inflateSync, deflateSync } from 'node:zlib';

const HOME = process.env.HOME ?? '';

// ---------------------------------------------------------------- constants

const DOCUMENT_ID = 'tab-2';
const DOCUMENT_PATH = '/home/fzr/Projects/omicron/design-mockupUntitled.fig';

/** The four pages that carry screens (Archive/Rail studies hold studies, not screens). */
const PAGES = [
	{ id: '1964935870:7', name: 'Screens' },
	{ id: '1198671927:9115', name: 'Mobile' },
	{ id: '1964935870:6', name: 'Components' },
	{ id: '1964935870:5', name: 'Foundations' }
];

/**
 * What a top-level frame must NOT be: the section labels, the mobile board's
 * heads, and the stray annotation frames in the section gutters. Everything
 * else on those pages is a screen or a kit sheet.
 */
const NOT_A_SCREEN = [/^section\b.*\bhead$/i, /^head$/i, /^responsive note$/i, /^label$/i];

/** Containers whose CHILDREN are the screens (the mobile board). */
const BOARDS = [/^mobile · responsive$/i];

/** The shadow bleed around phone/tablet renders: 60px on every side. */
const SHADOW_PAD = 60;

/** Kit sheets are not viewport-sized; their renders may carry a few px of effect bleed. */
const SHEET_BLEED_MAX = 16;

/** The canonical viewport sizes — a screen in one of these frames must carry it. */
const VIEWPORT_SIZE = {
	desktop: { width: 1440, height: 900 },
	phone: { width: 390, height: 844 },
	tablet: { width: 768, height: 1024 },
	'tablet-landscape': { width: 1024, height: 768 }
};

/**
 * Pages deliberately outside the census, with the reason. The Archive holds
 * the design's parked alternatives — real frames, but explicitly superseded
 * directions, so counting them would inflate the matrix with screens no slice
 * implements. The reason ships in the matrix so "why is X missing?" has an
 * answer that is not a shrug.
 */
const PAGES_NOT_WALKED = [
	{
		id: '1964935870:56111',
		name: 'Archive',
		frames: 12,
		screens: 8,
		reason:
			'parked alternatives, not the current design: 4 Analysis variants plus Accounts · Reconcile, Posts · card list, Tasks · projects B and its settings (plus notes and a section head)'
	},
	{
		id: '1198671927:14641',
		name: 'Rail studies',
		frames: 1,
		screens: 0,
		reason: 'one 1520×6120 study board of rail explorations — not a portal screen'
	},
	{ id: '1964935870:4', name: 'Page 1', frames: 0, screens: 0, reason: 'empty page' }
];

/**
 * Canonical ref names already pinned by earlier slices (the design-refs
 * folder and the compose/diff round). New frames get `slug + -viewport`;
 * these keep their established names so the rest of the round keeps
 * pointing at the same file.
 */
const ALIASES = {
	'1964935870:2126': 'home-desktop',
	'1198671927:9127': 'home-phone',
	'1198671927:9402': 'more-phone',
	'1964935870:1029': 'posts-desktop',
	'1198671927:11897': 'posts-phone',
	'1964935870:4287': 'post-detail-desktop',
	'1198671927:12018': 'post-phone',
	'1964935870:1356': 'tags-desktop',
	'1964935870:3200': 'photos-desktop',
	'1964935870:6254': 'tasks-desktop',
	'1198671927:12917': 'tasks-phone',
	'1964935870:1892': 'users-desktop',
	'1964935870:41697': 'settings-profile-desktop',
	'1964935870:33876': 'palette-all-desktop',
	'1964935870:474': 'vault-browse-desktop',
	'1964935870:297': 'vault-values-desktop',
	'1198671927:13235': 'vault-values-phone',
	'1964935870:652': 'vault-diff-desktop',
	'1964935870:1594': 'finance-overview-desktop',
	'1198671927:9616': 'finance-phone',
	'1964935870:2301': 'compose-desktop',
	'1198671927:12588': 'compose-tablet',
	'1198671927:10006': 'shell-1024',
	'1198671927:10254': 'compose-a-write-phone',
	'1198671927:10342': 'compose-a-keyboard-phone',
	'1198671927:10500': 'compose-b-write-phone',
	'1198671927:10585': 'compose-b-keyboard-phone',
	'1198671927:10742': 'compose-preview-phone',
	'1198671927:10815': 'compose-settings-phone',
	'1198671927:10979': 'compose-publish-phone',
	'1198671927:11097': 'compose-recovered-phone',
	'1198671927:11187': 'compose-link-phone',
	'1198671927:11330': 'diff-inline-phone',
	'1198671927:11543': 'diff-metadata-phone',
	'1198671927:11640': 'diff-conflict-phone',
	'1198671927:11861': 'diff-empty-phone',
	'1198671927:3837': 'compose-tags-desktop',
	'1198671927:4118': 'compose-published-desktop',
	'1198671927:4578': 'posts-share-desktop',
	'1198671927:12100': 'posts-diff-markdown-desktop',
	'1198671927:12421': 'posts-diff-metadata-desktop'
};

/**
 * The mapping the matrix exists for: which route/state each frame stands
 * for, and which fidelity slice owns the comparison. Keys are frame ids —
 * names repeat (Home appears light, dark and on the phone), ids never do.
 * `route: null` means "not a portal state" (a kit sheet), which the
 * summary reports separately instead of pretending it is a screen.
 */
const FRAME_META = {
	// 01 · System & shell
	'1964935870:2126': { route: '/', state: 'dashboard canvas', owner: 'home' },
	'1964935870:2385': { route: '/login', state: 'password gate', owner: 'theming-auth' },
	'1964935870:2408': { route: null, state: '404 · not found', owner: 'theming-auth' },
	'1964935870:4007': {
		route: null,
		state: 'list states · empty / loading / error',
		owner: 'theming-auth'
	},
	'1964935870:34051': { route: null, state: 'topbar user menu', owner: 'flows' },
	'1964935870:34226': { route: null, state: 'snackbars', owner: 'flows' },
	'1198671927:2890': { route: '/login', state: 'light theme', owner: 'theming-auth' },

	// 02 · Content
	'1964935870:1029': { route: '/posts', state: 'default list', owner: 'posts' },
	'1964935870:4287': { route: '/posts/[slug]/view', state: 'detail', owner: 'posts' },
	'1964935870:2301': { route: '/posts/new', state: 'editor', owner: 'compose-core' },
	'1964935870:1356': { route: '/tags', state: 'default', owner: 'tags' },
	'1964935870:3200': { route: '/photos', state: 'grid', owner: 'photos' },
	'1964935870:3388': { route: '/photos', state: 'table view', owner: 'photos' },
	'1964935870:32348': { route: '/photos/[id]', state: 'detail', owner: 'photos' },
	'1198671927:3181': { route: '/photos', state: 'upload dialog', owner: 'photos' },
	'1198671927:3837': { route: '/posts/new', state: 'tags step', owner: 'compose-core' },
	'1198671927:4118': {
		route: '/posts/new',
		state: 'published confirmation',
		owner: 'compose-core'
	},
	'1198671927:4578': { route: '/posts/[slug]/view', state: 'share sheet', owner: 'posts' },
	'1198671927:12100': {
		route: '/posts/[slug]/diff',
		state: 'markdown diff',
		owner: 'diff-core'
	},
	'1198671927:12421': {
		route: '/posts/[slug]/diff',
		state: 'metadata diff',
		owner: 'diff-core'
	},

	// 03 · Vault
	'1964935870:474': { route: '/configs', state: 'browse', owner: 'vault-states' },
	'1964935870:297': { route: '/configs/vault', state: 'values', owner: 'vault-states' },
	'1964935870:652': { route: '/configs/compare', state: 'diff', owner: 'vault-states' },
	'1198671927:2225': { route: '/configs/vault', state: 'editing', owner: 'vault-states' },

	// 04 · Tasks
	'1964935870:6254': { route: '/tasks', state: 'today', owner: 'tasks' },
	'1964935870:57719': { route: '/tasks', state: 'project settings dialog', owner: 'tasks' },
	'1964935870:58655': { route: '/tasks', state: 'new project dialog', owner: 'tasks' },
	'1198671927:10': { route: '/tasks', state: 'view=all', owner: 'tasks' },
	'1198671927:784': { route: '/tasks', state: 'task detail drawer', owner: 'tasks' },

	// 05 · Finance
	'1964935870:1594': { route: '/finance', state: 'overview', owner: 'finance-states' },
	'1964935870:6984': { route: '/finance', state: 'view=budget', owner: 'finance-states' },
	'1964935870:14264': {
		route: '/finance',
		state: 'view=budget · contributions',
		owner: 'finance-states'
	},
	'1964935870:1755': { route: '/finance', state: 'view=expenses · add', owner: 'finance-states' },
	'1964935870:7133': { route: '/finance', state: 'view=analysis', owner: 'finance-states' },
	'1964935870:7430': { route: '/finance', state: 'view=accounts', owner: 'finance-states' },
	'1964935870:7283': { route: '/finance', state: 'view=settings', owner: 'finance-states' },
	'1964935870:10112': { route: '/finance', state: 'invite member dialog', owner: 'finance-states' },
	'1964935870:17647': { route: '/finance', state: 'view=budget · plans', owner: 'finance-states' },
	'1964935870:33621': { route: '/finance', state: 'view=expenses', owner: 'finance-states' },
	'1964935870:59260': {
		route: '/finance',
		state: 'view=accounts · ungrouped',
		owner: 'finance-states'
	},
	'1964935870:59950': {
		route: '/finance',
		state: 'view=accounts · filtered',
		owner: 'finance-states'
	},
	'1964935870:61550': {
		route: '/finance',
		state: 'view=analysis · workspace',
		owner: 'finance-states'
	},
	'1198671927:6602': {
		route: '/finance',
		state: 'view=budget · new plan dialog',
		owner: 'finance-states'
	},
	'1198671927:7021': {
		route: '/finance',
		state: 'view=budget · plan settings',
		owner: 'finance-states'
	},
	'1198671927:7721': { route: '/finance', state: 'workspace menu', owner: 'finance-states' },
	'1198671927:7968': { route: '/finance', state: 'new workspace dialog', owner: 'finance-states' },

	// 06 · Admin
	'1964935870:1892': { route: '/admin/users', state: 'roster', owner: 'users' },
	'1964935870:6384': { route: '/admin/users', state: 'manage drawer', owner: 'users' },
	'1198671927:8216': { route: '/admin/users', state: 'new user dialog', owner: 'users' },
	'1198671927:8397': { route: '/admin/users', state: 'temp password reveal', owner: 'users' },

	// 07 · Flows
	'1964935870:4434': { route: null, state: 'dialog family', owner: 'flows' },
	'1964935870:9836': { route: null, state: 'notification family', owner: 'flows' },

	// 09 · Theming
	'1964935870:39454': { route: '/', state: 'light theme', owner: 'theming-auth' },
	'1964935870:39629': { route: '/', state: 'dark theme', owner: 'theming-auth' },
	'1198671927:5365': { route: '/finance', state: 'light theme', owner: 'theming-auth' },
	'1198671927:5580': { route: '/finance', state: 'dark theme', owner: 'theming-auth' },

	// 10 · Command palette
	'1964935870:40585': { route: null, state: '⌘K · commands', owner: 'palette' },
	'1964935870:40818': { route: null, state: '⌘K · content', owner: 'palette' },
	'1964935870:41051': { route: null, state: '⌘K · pages', owner: 'palette' },
	'1964935870:33876': { route: null, state: '⌘K · all', owner: 'palette' },

	// 11 · Settings
	'1964935870:41697': { route: '/settings/profile', state: 'default', owner: 'settings' },
	'1964935870:41833': { route: '/settings/appearance', state: 'default', owner: 'settings' },
	'1964935870:42277': { route: '/settings/editor', state: 'default', owner: 'settings' },
	'1964935870:42406': { route: '/settings/security', state: 'passkeys', owner: 'settings' },
	'1964935870:42563': { route: '/settings/scopes', state: 'default', owner: 'settings' },
	'1964935870:42744': { route: '/settings/themes/edit/[id]', state: 'editor', owner: 'settings' },

	// Mobile · phones
	'1198671927:9127': { route: '/', state: 'dashboard canvas', owner: 'home' },
	'1198671927:9402': { route: '/', state: 'More sheet open', owner: 'home' },
	'1198671927:9536': { route: '/login', state: 'password gate', owner: 'theming-auth' },
	'1198671927:9616': { route: '/finance', state: 'overview', owner: 'finance-states' },
	'1198671927:9781': { route: '/settings', state: 'default', owner: 'settings' },
	'1198671927:9900': { route: '/settings/profile', state: 'default', owner: 'settings' },
	'1198671927:10254': { route: '/posts/new', state: 'compose A · write', owner: 'compose-core' },
	'1198671927:10342': {
		route: '/posts/new',
		state: 'compose A · keyboard',
		owner: 'compose-core'
	},
	'1198671927:10500': { route: '/posts/new', state: 'compose B · write', owner: 'compose-core' },
	'1198671927:10585': {
		route: '/posts/new',
		state: 'compose B · keyboard',
		owner: 'compose-core'
	},
	'1198671927:10742': { route: '/posts/new', state: 'preview', owner: 'compose-core' },
	'1198671927:10815': { route: '/posts/new', state: 'post settings sheet', owner: 'compose-core' },
	'1198671927:10979': { route: '/posts/new', state: 'publish confirm', owner: 'compose-core' },
	'1198671927:11097': { route: '/posts/new', state: 'recovered draft', owner: 'compose-core' },
	'1198671927:11187': { route: '/posts/new', state: 'link sheet', owner: 'compose-core' },
	'1198671927:11330': { route: '/posts/[slug]/diff', state: 'inline diff', owner: 'diff-core' },
	'1198671927:11543': { route: '/posts/[slug]/diff', state: 'metadata diff', owner: 'diff-core' },
	'1198671927:11640': { route: '/posts/[slug]/diff', state: 'conflict', owner: 'diff-core' },
	'1198671927:11861': { route: '/posts/[slug]/diff', state: 'empty', owner: 'diff-core' },
	'1198671927:11897': { route: '/posts', state: 'default list', owner: 'posts' },
	'1198671927:12018': { route: '/posts/[slug]/view', state: 'detail', owner: 'posts' },
	'1198671927:12745': { route: '/finance', state: 'view=accounts', owner: 'finance-states' },
	'1198671927:12917': { route: '/tasks', state: 'today', owner: 'tasks' },
	'1198671927:13077': { route: '/tasks', state: 'task detail', owner: 'tasks' },
	'1198671927:13235': { route: '/configs/vault', state: 'values', owner: 'vault-states' },
	'1198671927:12588': { route: '/posts/new', state: 'tablet', owner: 'compose-core' },
	'1198671927:10006': { route: '/', state: '1024 · shell', owner: 'home' },

	// Kit sheets
	'1964935870:174': { route: null, state: 'component sheet', owner: 'kit-primitives' },
	'1198671927:8870': { route: null, state: 'card sheet', owner: 'kit-primitives' },
	'1964935870:25': { route: null, state: 'foundations sheet', owner: 'kit-primitives' },
	'1964935870:56374': { route: null, state: 'theme · tokens', owner: 'kit-primitives' }
};

// ------------------------------------------------------------------- flags

/** The verbs. Anything else is a typo, not a command. */
const VERBS = new Set(['inventory', 'export', 'matrix', 'all', 'help']);
/** Flags that take a value; every other `--flag` is boolean. */
const VALUE_FLAGS = new Set(['refs', 'qa', 'reviews', 'mcp']);

function parseArgs(argv) {
	const positionals = [];
	const flags = new Map();
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (!arg.startsWith('--')) {
			positionals.push(arg);
			continue;
		}
		const eq = arg.indexOf('=');
		const name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
		if (eq >= 0) {
			flags.set(name, arg.slice(eq + 1));
			continue;
		}
		const next = argv[i + 1];
		if (VALUE_FLAGS.has(name)) {
			if (next === undefined || next.startsWith('--')) {
				throw new Error(`--${name} needs a value`);
			}
			flags.set(name, next);
			i++;
			continue;
		}
		flags.set(name, true);
	}
	return { positionals, flags };
}

const { positionals, flags } = parseArgs(process.argv.slice(2));
const command = positionals[0] ?? 'all';
if (!VERBS.has(command)) {
	console.error(`unknown command "${command}" — use one of: ${[...VERBS].join(', ')}`);
	process.exit(2);
}
if (positionals.length > 1) {
	console.error(`unexpected argument "${positionals[1]}" — one verb per run`);
	process.exit(2);
}
const known = new Set([...VALUE_FLAGS, 'force', 'help']);
for (const name of flags.keys()) {
	if (!known.has(name)) {
		console.error(`unknown flag --${name} — known flags: ${[...known].join(', ')}`);
		process.exit(2);
	}
}
const flag = (name, fallback) => (flags.has(name) ? flags.get(name) : fallback);

if (flags.has('help') || command === 'help') {
	console.log(
		'usage: node scripts/fidelity-matrix.mjs [inventory|export|matrix|all] [--refs <dir>] [--qa <dir>] [--reviews <dir>] [--mcp <bin>] [--force]'
	);
	process.exit(0);
}

const REFS_DIR = String(flag('refs', '/home/fzr/tmp-jsx/design-refs/full'));
const QA_DIR = String(flag('qa', '/home/fzr/tmp-jsx/qa'));
const REVIEWS_DIR = String(flag('reviews', '/home/fzr/tmp-jsx/reviews'));
const MCP_BIN = String(flag('mcp', process.env.OPENPENCIL_MCP_BIN ?? 'openpencil-mcp'));
const FORCE = flags.has('force') && flags.get('force') !== 'false';

const CROPPED_DIR = join(REFS_DIR, 'cropped');
const INVENTORY_PATH = join(QA_DIR, 'fidelity-frames.json');
const EVIDENCE_PATH = join(QA_DIR, 'fidelity-export.json');
const MATRIX_PATH = join(QA_DIR, 'fidelity-matrix.json');
const SUMMARY_PATH = join(REVIEWS_DIR, 'fidelity-matrix.md');

// --------------------------------------------------------------- MCP client

/** Minimal stdio JSON-RPC client — one child process, one request at a time. */
class Mcp {
	#child;
	#buffer = '';
	#pending = new Map();
	#nextId = 0;

	async start() {
		this.#child = spawn(MCP_BIN, [], {
			stdio: ['pipe', 'pipe', 'inherit'],
			// `export_image` writes inside the server's filesystem root; the refs
			// live under ~/tmp-jsx, outside this repo. Pin the root explicitly so
			// the cwd-relative default cannot reject the export path.
			env: { ...process.env, OPENPENCIL_MCP_ROOT: process.env.OPENPENCIL_MCP_ROOT ?? HOME }
		});
		this.#child.stdout.setEncoding('utf8');
		this.#child.stdout.on('data', (chunk) => this.#ingest(chunk));
		const init = await this.rpc('initialize', {
			protocolVersion: '2024-11-05',
			capabilities: {},
			clientInfo: { name: 'mellon-fidelity-matrix', version: '1' }
		});
		if (init.error) throw new Error(`MCP initialize failed: ${JSON.stringify(init.error)}`);
		this.#notify('notifications/initialized');
		return this;
	}

	#ingest(chunk) {
		this.#buffer += chunk;
		let nl;
		while ((nl = this.#buffer.indexOf('\n')) >= 0) {
			const line = this.#buffer.slice(0, nl).trim();
			this.#buffer = this.#buffer.slice(nl + 1);
			if (!line) continue;
			let message;
			try {
				message = JSON.parse(line);
			} catch {
				continue; // the server's stderr chatter is not ours to parse
			}
			const waiter = message.id !== undefined && this.#pending.get(message.id);
			if (waiter) {
				this.#pending.delete(message.id);
				waiter(message);
			}
		}
	}

	#send(payload) {
		this.#child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
	}

	#notify(method) {
		this.#send({ method });
	}

	rpc(method, params) {
		return new Promise((resolve, reject) => {
			const id = ++this.#nextId;
			const timer = setTimeout(() => {
				this.#pending.delete(id);
				reject(new Error(`MCP ${method} timed out`));
			}, 120_000);
			this.#pending.set(id, (message) => {
				clearTimeout(timer);
				resolve(message);
			});
			this.#send({ id, method, params });
		});
	}

	/** tools/call → the tool's parsed JSON payload (or raw text). */
	async call(name, toolArgs) {
		const reply = await this.rpc('tools/call', { name, arguments: toolArgs });
		if (reply.error) throw new Error(`MCP ${name}: ${JSON.stringify(reply.error)}`);
		const result = reply.result ?? {};
		if (result.isError) {
			throw new Error(`MCP ${name}: ${result.content?.[0]?.text ?? 'unknown error'}`);
		}
		const text = result.content?.find((c) => c.type === 'text')?.text;
		if (text === undefined) return result;
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}

	stop() {
		this.#child?.kill();
	}
}

// -------------------------------------------------------------- inventory

const slug = (name) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

const basenameFor = (frame) => {
	if (ALIASES[frame.id]) return ALIASES[frame.id];
	const base = slug(frame.name);
	return base.endsWith(`-${frame.viewport}`) ? base : `${base}-${frame.viewport}`;
};

function viewportFor(width, height) {
	if (width === 390 && height === 844) return 'phone';
	if (width === 768 && height === 1024) return 'tablet';
	if (width === 1024 && height === 768) return 'tablet-landscape';
	if (width === 1440 && height === 900) return 'desktop';
	return 'sheet';
}

function isScreenName(name) {
	return !NOT_A_SCREEN.some((re) => re.test(name));
}

function flatten(nodes, page, out) {
	for (const node of nodes ?? []) {
		if (node.type !== 'FRAME') continue;
		if (BOARDS.some((re) => re.test(node.name))) {
			flatten(node.children, page, out); // the board's children are the screens
			continue;
		}
		const meta = { ...node, page };
		if (!isScreenName(node.name)) {
			out.push({ ...meta, screen: false });
			continue;
		}
		out.push({ ...meta, screen: true });
	}
	return out;
}

async function inventory(mcp) {
	const frames = [];
	const skipped = [];
	const pages = [];
	for (const page of PAGES) {
		pages.push(page.name);
		const tree = await mcp.call('get_page_tree', {
			document_id: DOCUMENT_ID,
			page_id: page.id,
			depth: 1
		});
		const top = tree.children ?? [];
		const collected = [];
		for (const node of top) {
			if (node.type === 'SECTION') {
				const section = await mcp.call('get_page_tree', {
					document_id: DOCUMENT_ID,
					page_id: page.id,
					root_id: node.id,
					depth: 2
				});
				flatten(section.tree?.children, { ...page, section: node.name }, collected);
				continue;
			}
			if (node.type === 'FRAME') {
				if (BOARDS.some((re) => re.test(node.name))) {
					const board = await mcp.call('get_page_tree', {
						document_id: DOCUMENT_ID,
						page_id: page.id,
						root_id: node.id,
						depth: 2
					});
					flatten(board.tree?.children, { ...page, section: null }, collected);
					continue;
				}
				flatten([node], { ...page, section: null }, collected);
				continue;
			}
			// TEXT / INSTANCE / COMPONENT at page level are not screens
			skipped.push({
				id: node.id,
				name: node.name,
				page: page.name,
				section: null,
				width: node.w,
				height: node.h,
				type: node.type,
				reason: `${node.type.toLowerCase()} at page level`
			});
		}
		// the tree returns sections in canvas z-order, not numeric order
		collected.sort((a, b) => (a.page.section ?? '').localeCompare(b.page.section ?? ''));
		for (const frame of collected) {
			if (!frame.screen) {
				skipped.push({
					id: frame.id,
					name: frame.name,
					page: page.name,
					section: frame.page.section ?? null,
					width: frame.w,
					height: frame.h,
					type: frame.type,
					reason: 'section label / annotation frame'
				});
				continue;
			}
			const viewport = viewportFor(frame.w, frame.h);
			frames.push({
				id: frame.id,
				name: frame.name,
				page: page.name,
				pageId: page.id,
				section: frame.page.section ?? null,
				width: frame.w,
				height: frame.h,
				viewport
			});
		}
	}
	return { document: { id: DOCUMENT_ID, path: DOCUMENT_PATH, pages }, frames, skipped };
}

// ------------------------------------------------------------------ PNG I/O

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crcTable() {
	const table = new Int32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c;
	}
	return table;
}
const CRC = crcTable();

function crc32(buffer) {
	let c = 0xffffffff;
	for (let i = 0; i < buffer.length; i++) c = CRC[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(data.length, 0);
	head.write(type, 4, 'ascii');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
	return Buffer.concat([head, data, crc]);
}

/** Decode an 8-bit, non-interlaced RGB/RGBA PNG into {width,height,bpp,rows}. */
function readPng(path) {
	const buf = readFileSync(path);
	if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`${path}: not a PNG`);
	let offset = 8;
	let header = null;
	const idat = [];
	while (offset < buf.length) {
		const length = buf.readUInt32BE(offset);
		const type = buf.toString('ascii', offset + 4, offset + 8);
		const data = buf.subarray(offset + 8, offset + 8 + length);
		if (type === 'IHDR') {
			header = {
				width: data.readUInt32BE(0),
				height: data.readUInt32BE(4),
				bitDepth: data[8],
				colorType: data[9],
				compression: data[10],
				filter: data[11],
				interlace: data[12]
			};
		} else if (type === 'IDAT') {
			idat.push(data);
		} else if (type === 'IEND') {
			break;
		}
		offset += 12 + length;
	}
	if (!header) throw new Error(`${path}: no IHDR`);
	const { width, height, bitDepth, colorType, compression, filter, interlace } = header;
	const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
	if (bitDepth !== 8 || bpp === 0 || compression !== 0 || filter !== 0 || interlace !== 0) {
		throw new Error(
			`${path}: unsupported PNG (depth ${bitDepth}, colour ${colorType}, interlace ${interlace})`
		);
	}
	const raw = inflateSync(Buffer.concat(idat));
	const stride = width * bpp;
	const rows = Buffer.alloc(height * stride);
	let pos = 0;
	for (let y = 0; y < height; y++) {
		const type = raw[pos++];
		const line = raw.subarray(pos, pos + stride);
		pos += stride;
		const out = rows.subarray(y * stride, (y + 1) * stride);
		const prev = y > 0 ? rows.subarray((y - 1) * stride, y * stride) : null;
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? out[x - bpp] : 0;
			const b = prev ? prev[x] : 0;
			const c = prev && x >= bpp ? prev[x - bpp] : 0;
			let value = line[x];
			if (type === 1) value += a;
			else if (type === 2) value += b;
			else if (type === 3) value += (a + b) >> 1;
			else if (type === 4) {
				const p = a + b - c;
				const pa = Math.abs(p - a);
				const pb = Math.abs(p - b);
				const pc = Math.abs(p - c);
				value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
			}
			out[x] = value & 0xff;
		}
	}
	return { width, height, bpp, rows };
}

function writePng(path, image) {
	const { width, height, bpp, rows } = image;
	const stride = width * bpp;
	const raw = Buffer.alloc(height * (stride + 1));
	for (let y = 0; y < height; y++) {
		raw[y * (stride + 1)] = 0;
		rows.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
	}
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = bpp === 4 ? 6 : 2;
	writeFileSync(
		path,
		Buffer.concat([
			PNG_SIGNATURE,
			chunk('IHDR', ihdr),
			chunk('IDAT', deflateSync(raw, { level: 9 })),
			chunk('IEND', Buffer.alloc(0))
		])
	);
}

/** Centre-crop `image` to width×height (the design's true viewport). */
function centreCrop(image, width, height) {
	if (width > image.width || height > image.height) {
		throw new Error(`crop ${width}×${height} exceeds ${image.width}×${image.height}`);
	}
	const x0 = Math.floor((image.width - width) / 2);
	const y0 = Math.floor((image.height - height) / 2);
	const bpp = image.bpp;
	const stride = image.width * bpp;
	const rows = Buffer.alloc(height * width * bpp);
	for (let y = 0; y < height; y++) {
		const from = (y0 + y) * stride + x0 * bpp;
		image.rows.copy(rows, y * width * bpp, from, from + width * bpp);
	}
	return { width, height, bpp, rows };
}

// ------------------------------------------------------------------ export

/** Same IMAGE (not same file): a re-encode by another tool must not read as a conflict. */
function sameImage(a, b) {
	const bytesA = readFileSync(a);
	const bytesB = readFileSync(b);
	if (bytesA.equals(bytesB)) return true;
	try {
		const imageA = readPng(a);
		const imageB = readPng(b);
		return (
			imageA.width === imageB.width &&
			imageA.height === imageB.height &&
			imageA.bpp === imageB.bpp &&
			imageA.rows.equals(imageB.rows)
		);
	} catch {
		return false;
	}
}

/** Write `temp` into `target` only when the image is identical (never clobber). */
function settle(target, temp) {
	if (!existsSync(target)) {
		renameSync(temp, target);
		return 'written';
	}
	const same = sameImage(target, temp);
	rmSync(temp, { force: true });
	return same ? 'identical' : 'preserved';
}

/** `--force`: the fresh render replaces the ref outright (same atomic rename). */
function replace(target, temp) {
	if (!existsSync(target)) {
		renameSync(temp, target);
		return 'written';
	}
	renameSync(temp, target);
	return 'replaced';
}

/** The one place the flag picks the write: every path lands the temp on disk. */
function land(target, temp) {
	return FORCE ? replace(target, temp) : settle(target, temp);
}

function cropTarget(frame) {
	return frame.viewport === 'desktop' || frame.viewport === 'sheet' ? null : frame;
}

async function exportFrames(mcp, frames) {
	mkdirSync(REFS_DIR, { recursive: true });
	mkdirSync(CROPPED_DIR, { recursive: true });
	const results = [];
	for (const frame of frames) {
		const base = basenameFor(frame);
		const fullPath = join(REFS_DIR, `${base}.png`);
		const tempPath = join(REFS_DIR, `.${base}.export.png`);
		const row = { id: frame.id, base, full: fullPath, cropped: null, status: 'exported' };

		// SEQUENTIAL: concurrent export_image calls break the app's MCP session.
		await mcp.call('export_image', {
			document_id: DOCUMENT_ID,
			page_id: frame.pageId,
			ids: [frame.id],
			path: tempPath,
			format: 'PNG',
			scale: 1,
			maxEdge: 4096
		});
		const fresh = readPng(tempPath);
		row.exported = `${fresh.width}×${fresh.height}`;
		row.status = land(fullPath, tempPath);
		if (row.status === 'preserved') {
			row.note = 'existing ref differs from the fresh export — kept the pinned file';
			rmSync(tempPath, { force: true });
		}

		// the phone/tablet render carries a shadow bleed around the frame; the
		// crop is centred on what the renderer actually produced, and the
		// observed bleed is recorded rather than assumed.
		if (cropTarget(frame)) {
			const image = readPng(fullPath);
			const bleedX = image.width - frame.width;
			const bleedY = image.height - frame.height;
			const crop = centreCrop(image, frame.width, frame.height);
			const cropPath = join(CROPPED_DIR, `${base}.png`);
			const cropTemp = join(CROPPED_DIR, `.${base}.crop.png`);
			writePng(cropTemp, crop);
			const croppedStatus = land(cropPath, cropTemp);
			row.cropped = cropPath;
			row.crop = `${crop.width}×${crop.height}`;
			row.bleed = `${bleedX}×${bleedY}`;
			if (croppedStatus === 'preserved') row.cropNote = 'cropped ref preserved (differs)';
			if (bleedX !== SHADOW_PAD * 2 || bleedY !== SHADOW_PAD * 2) {
				row.padNote = `render ${image.width}×${image.height} (${bleedX}×${bleedY} bleed, not the ${SHADOW_PAD * 2}px phone/tablet pad)`;
			}
		}
		results.push(row);
		process.stdout.write(`  ${frame.page} · ${frame.name} → ${base}.png (${row.status})\n`);
	}
	return results;
}

// ------------------------------------------------------------------ matrix

const OWNER_ORDER = [
	'home',
	'posts',
	'photos',
	'tags',
	'tasks',
	'users',
	'settings',
	'flows',
	'palette',
	'theming-auth',
	'finance-states',
	'vault-states',
	'compose-core',
	'diff-core',
	'kit-primitives'
];

/**
 * The size assertions the census depends on. A desktop ref that is not
 * 1440×900, a cropped phone that is not 390×844, or a sheet that grew past its
 * effect bleed means the wrong node was exported — catch it here, not in a
 * slice's diff.
 */
function sanityCheck(frames) {
	const findings = [];
	let checks = 0;
	for (const frame of frames) {
		const canon = VIEWPORT_SIZE[frame.viewport];
		if (canon) {
			checks++;
			if (frame.width !== canon.width || frame.height !== canon.height) {
				findings.push(
					`${frame.name} (${frame.id}): declared ${frame.width}×${frame.height}, but ${frame.viewport} is ${canon.width}×${canon.height}`
				);
			}
		}
		if (!existsSync(frame.png)) continue;
		let image;
		try {
			image = readPng(frame.png);
		} catch (error) {
			findings.push(`${basename(frame.png)}: unreadable (${error.message})`);
			continue;
		}
		checks++;
		if (frame.viewport === 'desktop') {
			if (image.width !== frame.width || image.height !== frame.height) {
				findings.push(
					`${basename(frame.png)}: rendered ${image.width}×${image.height}, a desktop ref must be ${frame.width}×${frame.height}`
				);
			}
		} else if (frame.viewport === 'sheet') {
			const bleedX = image.width - frame.width;
			const bleedY = image.height - frame.height;
			const ok =
				bleedX >= 0 && bleedY >= 0 && bleedX <= SHEET_BLEED_MAX && bleedY <= SHEET_BLEED_MAX;
			if (!ok) {
				findings.push(
					`${basename(frame.png)}: rendered ${image.width}×${image.height} for a ${frame.width}×${frame.height} sheet (+${bleedX}×${bleedY}) — exceeds the ${SHEET_BLEED_MAX}px effect bleed`
				);
			}
		}
		if (frame.croppedPng) {
			checks++;
			if (!existsSync(frame.croppedPng)) {
				findings.push(`${basename(frame.croppedPng)}: cropped ref missing`);
				continue;
			}
			const crop = readPng(frame.croppedPng);
			if (crop.width !== frame.width || crop.height !== frame.height) {
				findings.push(
					`${basename(frame.croppedPng)}: cropped ${crop.width}×${crop.height}, must be ${frame.width}×${frame.height}`
				);
			}
		}
	}
	return { ok: findings.length === 0, checks, findings };
}

function buildMatrix(inventoryData, evidence) {
	const exportRows = evidence?.rows ?? [];
	const byId = new Map(exportRows.map((row) => [row.id, row]));
	const frames = inventoryData.frames.map((frame) => {
		const meta = FRAME_META[frame.id] ?? null;
		const row = byId.get(frame.id);
		const base = basenameFor(frame);
		const exported = join(REFS_DIR, `${base}.png`);
		const cropped = cropTarget(frame) ? join(CROPPED_DIR, `${base}.png`) : null;
		return {
			id: frame.id,
			name: frame.name,
			page: frame.page,
			section: frame.section,
			width: frame.width,
			height: frame.height,
			viewport: frame.viewport,
			route: meta?.route ?? null,
			state: meta?.state ?? null,
			owner: meta?.owner ?? 'unassigned',
			png: exported,
			croppedPng: cropped,
			exported: existsSync(exported),
			croppedExists: cropped ? existsSync(cropped) : false,
			exportStatus: row?.status ?? 'no export evidence for this run',
			exportedSize: row?.exported ?? null,
			bleed: row?.bleed ?? null,
			note: row?.note ?? row?.cropNote ?? row?.padNote ?? null
		};
	});

	const tally = (values) => {
		const counts = {};
		for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
		return counts;
	};

	const unmapped = frames.filter((frame) => FRAME_META[frame.id] === undefined);
	const missing = frames.filter((frame) => !existsSync(frame.png));

	const matrix = {
		generatedAt: new Date().toISOString(),
		source: inventoryData.document,
		shadowPad: SHADOW_PAD,
		pagesNotWalked: PAGES_NOT_WALKED,
		lastExport: evidence
			? {
					generatedAt: evidence.generatedAt,
					refsDir: evidence.refsDir,
					force: evidence.force === true,
					rows: exportRows.length
				}
			: null,
		counts: {
			screens: frames.length,
			exported: frames.filter((f) => existsSync(f.png)).length,
			cropped: frames.filter((f) => f.croppedPng && existsSync(f.croppedPng)).length,
			skipped: inventoryData.skipped.length,
			unmapped: unmapped.length,
			byPage: tally(frames.map((f) => f.page)),
			bySection: tally(frames.map((f) => f.section ?? f.page)),
			byViewport: tally(frames.map((f) => f.viewport)),
			byOwner: Object.fromEntries(
				OWNER_ORDER.filter((owner) => frames.some((f) => f.owner === owner)).map((owner) => [
					owner,
					frames.filter((f) => f.owner === owner).length
				])
			)
		},
		frames,
		skipped: inventoryData.skipped,
		sanity: sanityCheck(frames),
		unmapped: unmapped.map((f) => f.id),
		missing: missing.map((f) => f.id)
	};
	return matrix;
}

function ownerCell(frame) {
	const { route, state } = frame;
	if (!route) return `— · ${state ?? 'unmapped'}`;
	return state ? `\`${route}\` · ${state}` : `\`${route}\``;
}

function renderSummary(matrix) {
	const { counts } = matrix;
	const lines = [];
	const pageOrder = PAGES.map((p) => p.name).filter((name) => counts.byPage[name]);
	lines.push('# Portal fidelity matrix — screen census', '');
	lines.push(
		`Generated ${matrix.generatedAt} by \`scripts/fidelity-matrix.mjs\` from \`${matrix.source.path}\` (document \`${matrix.source.id}\`).`,
		''
	);
	lines.push('## Counts', '');
	lines.push('| Slice | Screens |', '| :--- | ---: |');
	for (const [owner, count] of Object.entries(counts.byOwner))
		lines.push(`| ${owner} | ${count} |`);
	lines.push(`| **total** | **${counts.screens}** |`, '');
	lines.push('| Page | Screens |', '| :--- | ---: |');
	for (const page of pageOrder) lines.push(`| ${page} | ${counts.byPage[page]} |`);
	lines.push('', '| Section | Screens |', '| :--- | ---: |');
	for (const [section, count] of Object.entries(counts.bySection)) {
		lines.push(`| ${section} | ${count} |`);
	}
	lines.push('', '| Viewport | Screens |', '| :--- | ---: |');
	for (const [viewport, count] of Object.entries(counts.byViewport)) {
		lines.push(`| ${viewport} | ${count} |`);
	}
	lines.push(
		'',
		`Exported: **${counts.exported}/${counts.screens}** full refs, **${counts.cropped}** cropped phone/tablet refs. ` +
			`Skipped non-screens: ${counts.skipped}. Unmapped: ${counts.unmapped}.`,
		''
	);
	if (matrix.lastExport) {
		lines.push(
			`Last export: ${matrix.lastExport.generatedAt} (${matrix.lastExport.rows} frames, force: ${matrix.lastExport.force ? 'yes' : 'no'}).`,
			''
		);
	}
	lines.push(
		`Sanity: ${matrix.sanity.checks} size checks, ${matrix.sanity.findings.length} finding(s).`,
		''
	);

	lines.push('## Every frame', '');
	lines.push('| Frame | Name | Page · section | Size | Viewport | Route · state | Owner | Ref |');
	lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
	for (const frame of matrix.frames) {
		const ref = basename(frame.png);
		const section = frame.section ? `${frame.page} · ${frame.section}` : frame.page;
		lines.push(
			`| \`${frame.id}\` | ${frame.name} | ${section} | ${frame.width}×${frame.height} | ${frame.viewport} | ${ownerCell(frame)} | ${frame.owner} | ${frame.exported ? `\`${ref}\`` : `**missing**`} |`
		);
	}
	lines.push('');

	lines.push('## Flagged', '');
	if (matrix.unmapped.length === 0 && matrix.missing.length === 0) {
		lines.push('Every exported frame maps to a route or state and has its PNG on disk.', '');
	} else {
		lines.push('| Frame | Problem |', '| :--- | :--- |');
		for (const frame of matrix.frames) {
			if (matrix.unmapped.includes(frame.id)) {
				lines.push(`| \`${frame.id}\` ${frame.name} | no route/state/owner in FRAME_META |`);
			} else if (!frame.exported) {
				lines.push(`| \`${frame.id}\` ${frame.name} | PNG missing |`);
			}
		}
		lines.push('');
	}

	if (matrix.skipped.length) {
		lines.push('## Skipped (not screens)', '');
		lines.push('| Frame | Name | Page | Size | Why |', '| :--- | :--- | :--- | :--- | :--- |');
		for (const item of matrix.skipped) {
			lines.push(
				`| \`${item.id}\` | ${item.name} | ${item.page} | ${item.width}×${item.height} | ${item.reason} |`
			);
		}
		lines.push('');
	}

	const preserved = matrix.frames.filter((f) => f.exportStatus === 'preserved');
	if (preserved.length) {
		lines.push('## Preserved refs', '');
		lines.push('Fresh exports differed from these pinned refs; the pinned file was kept.', '');
		for (const frame of preserved) lines.push(`- \`${basename(frame.png)}\` — ${frame.name}`);
		lines.push('');
	}

	if (matrix.pagesNotWalked.length) {
		lines.push('## Pages not walked', '');
		lines.push('| Page | Frames | Screens | Why it stays out of the census |');
		lines.push('| :--- | ---: | ---: | :--- |');
		for (const page of matrix.pagesNotWalked) {
			lines.push(`| ${page.name} | ${page.frames} | ${page.screens} | ${page.reason} |`);
		}
		lines.push('');
	}

	if (matrix.sanity.findings.length) {
		lines.push('## Sanity findings', '');
		for (const finding of matrix.sanity.findings) lines.push(`- ${finding}`);
		lines.push('');
	}

	lines.push('## Notes', '');
	lines.push(
		`- Phone and tablet renders carry a ${matrix.shadowPad}px shadow bleed on every side; the cropped refs are centre-cropped to the frame's true viewport (390×844, 768×1024, 1024×768). Desktop refs are already 1440×900.`,
		'- `kit-*` sheets are not portal states: their `route` is null on purpose and the summary marks them with an em dash.',
		"- Route/state and owner come from the round's slice plan, keyed by frame id (names repeat across themes and devices).",
		''
	);
	return lines.join('\n');
}

// -------------------------------------------------------------------- main

function readInventory() {
	if (!existsSync(INVENTORY_PATH)) {
		throw new Error(`no inventory at ${INVENTORY_PATH} — run \`inventory\` or \`export\` first`);
	}
	return JSON.parse(readFileSync(INVENTORY_PATH, 'utf8'));
}

function readEvidence() {
	if (!existsSync(EVIDENCE_PATH)) return null;
	return JSON.parse(readFileSync(EVIDENCE_PATH, 'utf8'));
}

function writeMatrix(matrix) {
	mkdirSync(dirname(MATRIX_PATH), { recursive: true });
	mkdirSync(dirname(SUMMARY_PATH), { recursive: true });
	writeFileSync(MATRIX_PATH, `${JSON.stringify(matrix, null, '\t')}\n`);
	writeFileSync(SUMMARY_PATH, `${renderSummary(matrix)}\n`);
	console.log(`matrix: ${MATRIX_PATH}`);
	console.log(`summary: ${SUMMARY_PATH}`);
	console.log(
		`sanity: ${matrix.sanity.checks} checks, ${matrix.sanity.findings.length} finding(s)`
	);
	for (const finding of matrix.sanity.findings) console.warn(`  ! ${finding}`);
}

async function main() {
	if (command === 'matrix') {
		writeMatrix(buildMatrix(readInventory(), readEvidence()));
		return;
	}

	const mcp = await new Mcp().start();
	try {
		console.log(`inventory: ${PAGES.map((p) => p.name).join(' · ')}`);
		const inv = await inventory(mcp);
		inv.generatedAt = new Date().toISOString();
		mkdirSync(dirname(INVENTORY_PATH), { recursive: true });
		writeFileSync(INVENTORY_PATH, `${JSON.stringify(inv, null, '\t')}\n`);
		console.log(`inventory: ${inv.frames.length} screens, ${inv.skipped.length} skipped`);

		if (command === 'inventory') return;

		console.log(`export: ${inv.frames.length} frames → ${REFS_DIR}`);
		const rows = await exportFrames(mcp, inv.frames);
		const evidence = {
			generatedAt: new Date().toISOString(),
			refsDir: REFS_DIR,
			force: FORCE,
			rows
		};
		writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, '\t')}\n`);
		writeMatrix(buildMatrix(inv, evidence));
	} finally {
		mcp.stop();
	}
}

await main();
