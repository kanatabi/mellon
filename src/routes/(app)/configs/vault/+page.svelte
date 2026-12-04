<script lang="ts">
	import { goto, invalidateAll, beforeNavigate } from '$app/navigation';
	import Confirm from '#lib/components/Confirm.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import EmptyState from '#lib/components/content/empty-state.svelte';
	import OnboardDialog from '#lib/components/vault/onboard-dialog.svelte';
	import {
		ChevronRight,
		Eye,
		EyeOff,
		History,
		Pin,
		PinOff,
		Plus,
		RotateCcw,
		Search,
		Trash2,
		X
	} from 'lucide-svelte';
	import { slide } from 'svelte/transition';
	import { focusOnMount } from '#lib/actions.ts';
	import { client, errorText } from '#lib/api/client.ts';
	import { rankByFuzzy } from '#lib/fuzzy.ts';
	import { displayValue, orderEnvs, tableDiff } from '#lib/secrets-diff.ts';
	import VaultTabs from '#lib/components/vault/vault-tabs.svelte';
	import { editField, stateToggle } from '#lib/command-kit.ts';
	import { setPageCommands } from '#lib/page-commands.svelte.ts';
	import type { Command } from '#lib/commands.ts';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	// seed; the $effect below resyncs whenever the server load returns a fresh secret.
	// svelte-ignore state_referenced_locally
	const seed = { secret: data.secret, meta: data.meta };
	let rows = $state<Record<string, string>>({ ...seed.secret?.data });
	let order = $state<string[]>(Object.keys(seed.secret?.data ?? {}));
	let cas = $state(seed.meta?.currentVersion ?? 0);
	let message = $state<{ kind: 'ok' | 'err'; text: string } | null>(null);
	let revealed = $state<Record<string, boolean>>({});
	let dirty = $state(false);
	let historyOpen = $state(false);
	// the version list keeps the wire's destroyed flag: a destroyed version is
	// marked, not selectable, and never becomes a comparison baseline.
	type HistoryEntry = { version: number; createdTime: string; destroyed: boolean };
	let historyEntries = $state<HistoryEntry[]>([]);
	let historyLoading = $state(false);
	let historyError = $state('');
	let pinnedVersion = $state<number | null>(seed.meta?.pinnedVersion ?? null);
	// `restoredSeed` marks a draft's origin (the version a Restore overlaid);
	// `offerPin` holds a promoted version awaiting the re-pin offer. Set by
	// restoreVersion/save, cleared on accept, dismiss, or travel to another
	// path. Numbers only — no values ride this state.
	let restoredSeed = $state<number | null>(null);
	let offerPin = $state<number | null>(null);

	// search (B2/D3): current-env rows only, key names AND values, client-side.
	let query = $state('');
	// onboarding + add-env dialogs; the input carries the slug, the busy flag
	// gates double-submit while the relay round-trips.
	let onboardOpen = $state(false);
	let addEnvOpen = $state(false);
	let addEnvName = $state('');
	// version inspector: a live version payload the user chose to VIEW (read-only)
	// or RESTORE (the form becomes that version exactly → dirty → save).
	let viewing = $state<{ version: number; data: Record<string, string> } | null>(null);
	// the history panel's selected version and its change story vs the one
	// before it — the frame's right panel. Payloads stay in this page's
	// memory; values render masked exactly like the editor. The three states
	// are explicit: loading is not "0 keys", a null read is unreadable (a
	// destroyed/soft-deleted version), and a thrown read is an error.
	type LoadState = 'idle' | 'loading' | 'ready' | 'unreadable' | 'error';
	let selectedVersion = $state<number | null>(null);
	let selectedData = $state<Record<string, string> | null>(null);
	let selectedState = $state<LoadState>('idle');
	let selectedError = $state('');
	let selectedPrevData = $state<Record<string, string> | null>(null);
	let prevState = $state<'idle' | 'none' | 'ready' | 'unreadable' | 'error'>('idle');
	let prevError = $state('');
	let selectToken = 0;
	let historyToken = 0;
	let searchEl: HTMLInputElement | null = $state(null);
	// regex QUANTIFIERS must be EXPRESSIONS in attributes: a raw {0,31} in a
	// static attr is eaten as a Svelte template interpolation.
	const ENV_PATTERN = '^[a-z][a-z0-9\\-]{0,31}$';
	// REVEAL ALL: a display switch only — the values already live in this
	// page's memory; nothing new crosses the network. Never persisted:
	// a refresh returning to masked is the safe direction of failure.
	let revealAll = $state(false);

	// Palette verbs (DESIGN §7 contract): the page owns its actions, the
	// shell composes them. The effect RE-READS live state (dirty target,
	// open drawer, pin, filter) so every row's title/hint is the truth at
	// the moment Enter falls — and unmount clears, no stale secrets-verbs
	// haunting the dashboard.
	$effect(() => {
		const loaded = !!(data.secret && data.meta);
		const cmds: Command[] = [];
		if (loaded) {
			cmds.push({
				id: 'secrets.save',
				title: `save as v${cas + 1}`,
				group: 'actions',
				shortcut: dirty ? 'unsaved' : 'clean',
				run: () => void save()
			});
			cmds.push({ id: 'secrets.add-key', title: 'Add key', group: 'actions', run: addRow });
			cmds.push(
				stateToggle({
					id: 'secrets.history',
					title: 'Version history',
					on: historyOpen,
					onHint: 'open',
					offHint: 'close',
					run: () => void openHistory()
				})
			);
			cmds.push(
				stateToggle({
					id: 'secrets.pin',
					title:
						pinnedVersion !== null
							? `Unpin v${pinnedVersion} (release the lock)`
							: `Pin v${cas} (lock writes)`,
					on: pinnedVersion !== null,
					onHint: 'pinned',
					offHint: 'unpinned',
					run: () => void togglePin(cas)
				})
			);
			cmds.push(
				stateToggle({
					id: 'secrets.reveal',
					title: revealAll ? 'Hide all values' : 'Show all values',
					on: revealAll,
					onHint: 'shown',
					offHint: 'masked',
					run: () => (revealAll = !revealAll)
				})
			);
			cmds.push({
				id: 'secrets.compare',
				title: `Compare v${pinnedVersion ?? Math.max(1, cas - 1)} ↔ head`,
				group: 'actions',
				run: () =>
					void goto(
						`/configs/compare?app=${data.app}&env=${data.env}&from=${pinnedVersion ?? Math.max(1, cas - 1)}&to=${cas}`
					)
			});
			cmds.push({
				id: 'secrets.add-env',
				title: 'Add environment…',
				group: 'actions',
				run: () => (addEnvOpen = true)
			});
			cmds.push({
				id: 'secrets.filter',
				title: 'Filter keys and values',
				group: 'actions',
				run: () => searchEl?.focus()
			});
			// the keyboard-first door: SET the filter through the buffer
			cmds.push(
				editField({
					id: 'secrets.set-filter',
					title: 'Set search filter',
					pill: 'filter',
					seed: query,
					commit: (v) => {
						query = v;
						return true;
					}
				})
			);
		}
		// onboarding is legal even in the EMPTY state (no paths granted yet)
		cmds.push({
			id: 'secrets.onboard',
			title: 'Onboard app…',
			group: 'actions',
			run: () => (onboardOpen = true)
		});
		setPageCommands(cmds);
		return () => setPageCommands([]);
	});

	// Resync the editor when the SERVER returns a fresh payload (mount +
	// invalidateAll after save). Guarded by a PRIMITIVE key: an effect must
	// never read state it writes — the first cut did `rows = {...}` then
	// `Object.keys(rows)`, so every run re-armed itself with a new object,
	// never converged, and Svelte killed the page with
	// effect_update_depth_exceeded (the "INTERNAL 200" boundary: 200 is the
	// navigation status the crash inherited, not an upstream code). Beware
	// the second trap: storing the PAYLOAD OBJECT in $state to compare later
	// also loops forever — Svelte deep-proxies what you store, so `===` is
	// proxy-vs-proxy and never true. Only primitives converge. The pin rides
	// the same resync (it is meta, and meta changes exactly when a fresh
	// payload does — plus local pin/unpin set it eagerly for instant feedback).
	let syncKey = $state('');
	let syncPath = $state('');
	$effect(() => {
		const key = `${data.app}|${data.env}|${data.meta?.currentVersion ?? 0}|${JSON.stringify(data.secret?.data ?? null)}`;
		if (key === syncKey) return;
		syncKey = key;
		// TRAVEL guard: a restore-seeded draft and its re-pin offer belong to
		// ONE path — moving to another app/env must not carry them over.
		const path = `${data.app}|${data.env}`;
		if (path !== syncPath) {
			syncPath = path;
			restoredSeed = null;
			offerPin = null;
			// the history panel belongs to the path it was opened on
			historyOpen = false;
			historyToken++;
			selectToken++;
			historyEntries = [];
			historyLoading = false;
			historyError = '';
			selectedVersion = null;
			selectedData = null;
			selectedState = 'idle';
			selectedError = '';
			selectedPrevData = null;
			prevState = 'idle';
			prevError = '';
		}
		const nextRows = { ...(data.secret?.data ?? {}) };
		rows = nextRows;
		order = Object.keys(nextRows); // the LOCAL clone — not `rows` state
		cas = data.meta?.currentVersion ?? 0;
		pinnedVersion = data.meta?.pinnedVersion ?? null;
		dirty = false;
		message = null;
		viewing = null;
	});

	function setVal(k: string, v: string) {
		rows[k] = v;
		dirty = true;
	}
	function addRow() {
		const k = `NEW_KEY_${order.length + 1}`;
		rows[k] = '';
		order = [...order, k];
		dirty = true;
	}
	// D15: the native confirm() is browser-owned UI — unthemeable, custom
	// copy ignored. The × opens the HOUSE confirm; the copy is page-authored
	// (not relayed wire copy), so the question/consequence split is honest.
	let dropTarget = $state<string | null>(null);
	function removeRow(k: string) {
		dropTarget = k;
	}
	function confirmDrop() {
		if (!dropTarget) return;
		const k = dropTarget;
		dropTarget = null;
		delete rows[k];
		order = order.filter((x) => x !== k);
		dirty = true;
	}

	// The unsaved-changes guard the vault never had (the user's report:
	// leaving with edits vanished them silently — and the drop-key confirm
	//surfaced in its place). Same shape as the other guarded pages; the
	// reload/close block stays native (the browser owns that chrome).
	let guardOff = $state(false);
	let leaveTo = $state('');
	let leaveOpen = $state(false);
	beforeNavigate((e) => {
		if (dirty && !guardOff) {
			e.cancel();
			const t = e.to?.url;
			leaveTo = t ? t.pathname + t.search : '';
			leaveOpen = true;
		}
	});
	$effect(() => {
		if (!dirty) return;
		const block = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener('beforeunload', block);
		return () => window.removeEventListener('beforeunload', block);
	});
	function leave() {
		guardOff = true;
		leaveOpen = false;
		void goto(leaveTo);
	}

	// ONE error path for all control ops: RELAYED server stories arrive
	// VERBATIM (errorText) — 409 mirror/collision lines NAME the env, and the
	// 403 pin write-lock refusal IS the wire copy "pinned at v<N> — unpin
	// first"; the success text is returned by the op itself, so nothing
	// double-writes.
	async function run(fn: () => Promise<string>): Promise<boolean> {
		message = null;
		try {
			message = { kind: 'ok', text: await fn() };
			await invalidateAll();
			return true;
		} catch (e) {
			message = { kind: 'err', text: errorText(e) };
			await invalidateAll();
			return false;
		}
	}

	// RESTORE → re-pin follow-through (the lock's release ritual): a save
	// seeded from a restore promotes recovered values to head, and under
	// "pin is a lock" nothing freezes that version unless the operator says
	// so. PLAIN saves never touch these; values never ride them — offerPin
	// is a version NUMBER, the masked-values doctrine stays untouched.
	async function save() {
		const seeded = restoredSeed;
		let promoted = 0;
		const ok = await run(async () => {
			promoted = await client.writeSecret(data.app, data.env, rows, cas);
			return `saved as version ${promoted} — key-set mirrored to siblings, Bao has the audit`;
		});
		if (ok && seeded !== null) {
			restoredSeed = null;
			offerPin = promoted;
		}
	}

	function toggleReveal(k: string, on: boolean) {
		revealed = { ...revealed, [k]: on };
	}
	const isRevealed = (k: string) => revealAll || !!revealed[k];

	type VersionRead =
		{ ok: true; data: Record<string, string> | null } | { ok: false; error: string };

	/** One version read, with the three outcomes kept apart: a payload, the
	 *  wire's null (destroyed/soft-deleted/out of scope), or a transport
	 *  failure. Never collapse all three into `null`. */
	async function readVersion(version: number): Promise<VersionRead> {
		try {
			const payload = await client.readSecret(data.app, data.env, version);
			return { ok: true, data: payload?.data ?? null };
		} catch (e) {
			return { ok: false, error: errorText(e) };
		}
	}

	/** Load the version list and select an honest head: meta.currentVersion
	 *  when it is live, otherwise the newest live version, otherwise nothing
	 *  (every entry is destroyed). */
	async function loadHistory() {
		const token = ++historyToken;
		historyLoading = true;
		historyError = '';
		selectedVersion = null;
		selectedData = null;
		selectedPrevData = null;
		selectedState = 'idle';
		selectedError = '';
		prevState = 'idle';
		prevError = '';
		try {
			const meta = await client.secretMeta(data.app, data.env);
			if (token !== historyToken) return;
			// newest first, independent of the wire's order: the panel's reading
			// order and the "previous version" are both this sorted list.
			historyEntries = [...(meta?.versions ?? [])].sort((a, b) => b.version - a.version);
			pinnedVersion = meta?.pinnedVersion ?? null;
			const headEntry = historyEntries.find(
				(e) => e.version === data.meta?.currentVersion && !e.destroyed
			);
			const firstLive = historyEntries.find((e) => !e.destroyed);
			const target = headEntry?.version ?? firstLive?.version ?? null;
			if (target !== null) {
				await selectHistory(target);
			} else {
				selectedVersion = null;
				selectedData = null;
				selectedPrevData = null;
				selectedState = 'idle';
				prevState = 'idle';
			}
		} catch (e) {
			if (token !== historyToken) return;
			historyError = errorText(e);
			historyEntries = [];
			selectedVersion = null;
			selectedData = null;
			selectedPrevData = null;
			selectedState = 'idle';
			selectedError = '';
			prevState = 'idle';
			prevError = '';
		} finally {
			if (token === historyToken) historyLoading = false;
		}
	}

	function closeHistory() {
		historyOpen = false;
		historyToken++;
		selectToken++;
		historyLoading = false;
	}

	async function openHistory() {
		historyOpen = !historyOpen;
		viewing = null;
		if (!historyOpen) {
			closeHistory();
			return;
		}
		await loadHistory();
	}

	// The selected version's story vs the version before it (the frame's
	// CHANGES block). Payloads are fetched on demand; a fast second click
	// never lets an older response overwrite the newer selection. Destroyed
	// entries are skipped for the baseline, and an unreadable previous
	// version suppresses the counts instead of pretending it was empty.
	async function selectHistory(version: number) {
		const token = ++selectToken;
		selectedVersion = version;
		selectedData = null;
		selectedPrevData = null;
		selectedState = 'loading';
		selectedError = '';
		prevState = 'idle';
		prevError = '';
		viewing = null;

		const entry = historyEntries.find((e) => e.version === version);
		if (!entry) {
			selectedState = 'unreadable';
			selectedError = 'this version is not in the history list';
			return;
		}
		if (entry.destroyed) {
			selectedState = 'unreadable';
			selectedError = 'this version is destroyed; its keys cannot be read';
			return;
		}

		const index = historyEntries.findIndex((e) => e.version === version);
		const older = historyEntries.slice(index + 1);
		const prevEntry = older.find((e) => !e.destroyed) ?? null;
		const hasOlder = older.length > 0;
		const [cur, before] = await Promise.all([
			readVersion(version),
			prevEntry ? readVersion(prevEntry.version) : Promise.resolve(null)
		]);
		if (token !== selectToken) return;

		if (!cur.ok) {
			selectedState = 'error';
			selectedError = cur.error;
			return;
		}
		if (cur.data === null) {
			selectedState = 'unreadable';
			selectedError = 'this version is destroyed or outside policy scope';
			return;
		}
		selectedData = cur.data;
		selectedState = 'ready';

		if (!prevEntry) {
			prevState = hasOlder ? 'unreadable' : 'none';
			prevError = hasOlder
				? 'the only earlier versions are destroyed, so there is no readable baseline'
				: '';
			return;
		}
		if (!before || !before.ok) {
			prevState = 'error';
			prevError = before && !before.ok ? before.error : 'the previous version could not be read';
			return;
		}
		if (before.data === null) {
			prevState = 'unreadable';
			prevError = 'the previous version is destroyed or outside policy scope';
			return;
		}
		selectedPrevData = before.data;
		prevState = 'ready';
	}

	async function viewVersion(version: number) {
		const res = await readVersion(version);
		if (!res.ok) {
			message = { kind: 'err', text: res.error };
			return;
		}
		if (!res.data) {
			message = { kind: 'err', text: `v${version} is destroyed or unreadable` };
			return;
		}
		viewing = { version, data: res.data };
	}

	// RESTORE (owner ruling 2026-11-21, supersedes the D2 overlay): the form
	// becomes the target version EXACTLY — keys and values, replacing the
	// draft. The overlay could never recover keys the mirror's fan-out had
	// dropped (the exact scenario that killed them: a v2 sharing NO keys
	// with the current shape overlaid nothing, banner notwithstanding).
	// The save still rides CAS + the mirror fan-out exactly as any write —
	// shape the form before saving when the uniform set needs more than the
	// version carries; the banner's +/− names make that visible. A dirty
	// draft asks first (a misclick must not melt unsaved work). The save
	// this seeds gets the re-pin offer (lock follow-through).
	function shapeNames(past: Record<string, string>): string {
		const added = Object.keys(past).filter((k) => !(k in rows));
		const removed = order.filter((k) => !(k in past));
		const parts = [
			added.length ? `+${added.join(', +')}` : '',
			removed.length ? `-${removed.join(', -')}` : ''
		].filter(Boolean);
		return parts.join(' ');
	}
	async function restoreVersion(version: number) {
		const res = await readVersion(version);
		if (!res.ok) {
			message = { kind: 'err', text: res.error };
			return;
		}
		if (!res.data) {
			message = { kind: 'err', text: `v${version} is destroyed or unreadable` };
			return;
		}
		if (dirty) {
			// the fetched payload rides the ask — one round-trip, no re-fetch on confirm
			restoreAsk = { version, data: res.data };
			return;
		}
		applyRestore(version, res.data);
	}
	function applyRestore(version: number, pastData: Record<string, string>) {
		const delta = shapeNames(pastData); // computed BEFORE the replacement
		rows = { ...pastData };
		order = Object.keys(pastData).sort();
		revealed = {};
		dirty = true;
		viewing = null;
		restoredSeed = version;
		offerPin = null;
		message = {
			kind: 'ok',
			text: `form replaced with v${version}${delta ? ` (${delta})` : ''} — save to promote`
		};
	}
	let restoreAsk = $state<{ version: number; data: Record<string, string> } | null>(null);

	async function togglePin(version: number) {
		await run(async () => {
			if (pinnedVersion === version) {
				await client.unpinSecret(data.app, data.env);
				pinnedVersion = null; // eager: a pin-only change never moves the meta resync key
				offerPin = null;
				return 'unpinned — the write lock is released';
			}
			await client.pinSecret(data.app, data.env, version);
			pinnedVersion = version;
			offerPin = null;
			return `pinned v${version} — writes to this path are locked until unpin; reads still serve head`;
		});
	}

	// The offer's YES: pin the version a restore-just-save promoted, using the
	// SAME pin endpoint the drawer icon calls — the offer is a shortcut, not a
	// new surface.
	async function acceptOfferPin() {
		if (offerPin === null) return;
		await togglePin(offerPin);
	}

	const selectPath = (app: string, env: string) =>
		goto(`/configs/vault?app=${encodeURIComponent(app)}&env=${encodeURIComponent(env)}`);

	// apps are the OUTER grouping (owner: pick app, THEN env) — a data-derived
	// list; zero app names in code (§2.2-1: apps are DATA).
	const apps = $derived.by(() => {
		const out: { app: string; envs: string[] }[] = [];
		for (const p of data.paths) {
			const hit = out.find((x) => x.app === p.app);
			if (hit) hit.envs.push(p.env);
			else out.push({ app: p.app, envs: [p.env] });
		}
		return out.sort((a, b) => a.app.localeCompare(b.app));
	});
	const currentEnvs = $derived(orderEnvs(apps.find((a) => a.app === data.app)?.envs ?? []));
	const envIsPinned = (v: number) => pinnedVersion === v;

	// the search-filtered row order — empty query is identity (B2 contract).
	const visibleOrder = $derived(rankByFuzzy(query.trim(), order, (k) => [k, rows[k] ?? '']));

	// The key-set mirror: which sibling envs carry each key. The load reads
	// each env's live payload (keys only leave this page's server side) and
	// hands back env -> keys, or null when that env was unreadable.
	const keySets = $derived<Record<string, string[] | null>>(data.keySets ?? {});
	function presence(k: string, env: string): boolean | null {
		if (env === data.env) return k in rows;
		const set = keySets[env];
		return set === undefined || set === null ? null : set.includes(k);
	}
	function keySetLabel(k: string): string {
		return currentEnvs
			.map((env) => {
				const p = presence(k, env);
				return `${env}: ${p === null ? 'not read' : p ? 'present' : 'missing'}`;
			})
			.join(' · ');
	}

	// unsaved change count = the honest sum of edited, added and dropped keys
	const dirtyCount = $derived.by(() => {
		const base = data.secret?.data ?? {};
		const keys = new Set([...Object.keys(base), ...order]);
		let n = 0;
		for (const k of keys) if (base[k] !== rows[k]) n++;
		return n;
	});

	const historyVersions = $derived(historyEntries.map((e) => e.version));
	const olderEntries = $derived.by(() => {
		if (selectedVersion === null) return [];
		const index = historyEntries.findIndex((e) => e.version === selectedVersion);
		return index < 0 ? [] : historyEntries.slice(index + 1);
	});
	const prevEntry = $derived(olderEntries.find((e) => !e.destroyed) ?? null);
	const prevLabel = $derived(prevEntry ? `v${prevEntry.version}` : '');
	const selectedEntry = $derived(historyEntries.find((e) => e.version === selectedVersion) ?? null);
	// counts exist only on a READABLE baseline: a destroyed/soft-deleted
	// previous version must never read as "everything was added".
	const historyChanges = $derived(
		selectedData && selectedPrevData
			? tableDiff(selectedPrevData, selectedData).filter((r) => r.status !== 'same')
			: []
	);
	const changeCount = $derived.by(() => {
		const out = { added: 0, changed: 0, removed: 0 };
		for (const r of historyChanges) out[r.status as 'added' | 'changed' | 'removed']++;
		return out;
	});
	const selectedKeys = $derived(selectedData ? Object.keys(selectedData).length : 0);

	// The panel's Diff verb opens the full comparison. The readable head is
	// `currentVersion` when it survived; if the wire says head is destroyed,
	// the newest live version is the honest target. Head compares against the
	// version before it (the same pair the CHANGES block names, skipping
	// destroyed entries); an older version compares against the readable head.
	const diffTo = $derived(
		historyEntries.find((e) => e.version === cas && !e.destroyed)?.version ??
			historyEntries.find((e) => !e.destroyed)?.version ??
			cas
	);
	function diffHref(version: number): string {
		const index = historyEntries.findIndex((e) => e.version === version);
		const older = index < 0 ? [] : historyEntries.slice(index + 1);
		const from =
			version === diffTo ? (older.find((e) => !e.destroyed)?.version ?? version) : version;
		return `/configs/compare?app=${encodeURIComponent(data.app)}&env=${encodeURIComponent(data.env)}&from=${from}&to=${diffTo}`;
	}

	const stamp = (iso: string) => {
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return new Intl.DateTimeFormat('en-GB', {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		})
			.format(d)
			.replace(',', '');
	};

	function onOnboarded(app: string, envs: string[]) {
		onboardOpen = false;
		void (async () => {
			await invalidateAll();
			await goto(
				`/configs/vault?app=${encodeURIComponent(app)}&env=${encodeURIComponent(envs[0])}`
			);
			message = { kind: 'ok', text: `onboarded ${app} — seeded ${envs.join(', ')}` };
		})();
	}

	async function submitAddEnv() {
		const name = addEnvName.trim();
		if (!name) return;
		const done = await run(async () => {
			await client.addEnv(data.app, name);
			return `added ${data.app}/${name} — seeded to the canonical key set`;
		});
		if (done) {
			addEnvOpen = false;
			addEnvName = '';
		}
	}
</script>

<svelte:head>
	<title>Values · Vault · mellon</title>
</svelte:head>

{#if !data.secret || !data.meta}
	<div class="rounded-lg border border-border bg-card">
		<EmptyState
			title="No paths in scope"
			description="The policy grants no secret paths. Onboard an app to create its env trio."
		>
			{#snippet action()}
				<Button type="button" variant="primary" onclick={() => (onboardOpen = true)}>
					<Plus class="size-4" /> Onboard an app
				</Button>
			{/snippet}
		</EmptyState>
	</div>
{:else}
	<section class="flex flex-col gap-4">
		<div class="flex items-end justify-between gap-2">
			<h1 class="text-2xl leading-[34px] font-semibold tracking-tight lg:sr-only">Values</h1>
			<span class="font-mono text-[11px] text-muted-foreground lg:hidden">{order.length} keys</span>
		</div>

		<VaultTabs>
			{#snippet actions()}
				{@render historyButton()}
				<Button
					type="button"
					variant="quiet"
					class="px-2 {revealAll ? 'border-accent-amber bg-accent-amber/10 text-accent-amber' : ''}"
					aria-pressed={revealAll}
					aria-label={revealAll ? 'Hide all values' : 'Show all values'}
					title={revealAll ? 'Hide all values' : 'Show all values'}
					onclick={() => (revealAll = !revealAll)}
				>
					{#if revealAll}<EyeOff class="size-3.5" />{:else}<Eye class="size-3.5" />{/if}
				</Button>

				<!-- The frame's env switcher: one white track holding the ranked env
				     segments and the add-env glyph at its end. The ACTIVE segment is
				     the darker inset (white track + `bg-muted` pill), not the inverse
				     (muted track + white pill) the old group painted. -->
				<div
					data-slot="env-switcher"
					class="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-card p-0.5"
					role="group"
					aria-label="Environment"
				>
					{#each currentEnvs as env (env)}
						<button
							type="button"
							onclick={() => void selectPath(data.app, env)}
							aria-pressed={env === data.env}
							aria-label={`Environment ${env}`}
							class="h-7 shrink-0 rounded-md px-3 font-mono text-xs whitespace-nowrap transition-colors {env ===
							data.env
								? 'bg-muted font-medium text-foreground'
								: 'text-muted-foreground hover:text-foreground'}"
						>
							{env}
						</button>
					{/each}
					<button
						type="button"
						class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
						onclick={() => (addEnvOpen = true)}
						aria-label="Add environment"
						title="Add environment"
					>
						<Plus class="size-3.5" aria-hidden="true" />
					</button>
				</div>

				<!-- Save leads the header now (owner call 2026-12-04) — the table
				     foot keeps the change count and the pin offer, not a second
				     save door. -->
				<Button
					type="button"
					variant="primary"
					size="mobile"
					class="disabled:opacity-40"
					disabled={!dirty}
					onclick={() => void save()}
				>
					Save as v{cas + 1}
				</Button>
			{/snippet}
		</VaultTabs>

		<!-- The key-set mirror strip: the legend the frame prints above the
		     table. Each env's square is filled when the key exists there. -->
		<p
			class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
		>
			<span>Key-set mirror</span>
			{#each currentEnvs as env (env)}
				<span class="inline-flex items-center gap-1 tracking-normal normal-case">
					<span class="size-2 rounded-[2px] bg-foreground" aria-hidden="true"></span>
					{env}
				</span>
			{/each}
			<span class="hidden tracking-normal normal-case lg:inline"
				>filled means the key exists in that env</span
			>
		</p>

		{#if message && message.text}
			<p
				class="w-fit rounded-sm px-3 py-1 text-xs {message.kind === 'ok'
					? 'bg-brand/10 text-brand'
					: 'text-danger'}"
				role="status"
			>
				{message.text}
			</p>
		{/if}

		<!-- Search + the config-file table. The keyboard-first filter stays. -->
		<div class="flex items-center gap-2">
			<div class="relative flex grow items-center">
				<Search
					class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground/60"
					aria-hidden="true"
				/>
				<Input
					type="search"
					bind:ref={searchEl}
					bind:value={query}
					placeholder="filter keys and values…"
					aria-label="Search keys and values"
					class="w-full py-2 pr-9 pl-9 text-xs focus-visible:border-border focus-visible:ring-2 focus-visible:ring-brand/40"
				/>
				{#if query}
					<Button
						type="button"
						variant="soft"
						class="absolute right-2.5 rounded-full p-1"
						onclick={() => (query = '')}
						aria-label="Clear search"
					>
						<X class="size-3.5" />
					</Button>
				{/if}
			</div>
		</div>

		<!-- One editable key list: the frame's table on desktop, the phone's
		     card stack below lg. One set of fields, so a label exists once. -->
		{#if visibleOrder.length === 0}
			<div class="rounded-lg border border-border bg-card">
				<EmptyState
					title={query ? 'No key matches' : 'No keys yet'}
					description={query
						? `Nothing matches “${query}”. Clear the filter to see the whole key set.`
						: 'This bundle is empty. Add the first key; saving mirrors the shape to every sibling env.'}
				>
					{#snippet action()}
						{#if query}
							<Button type="button" variant="quiet" onclick={() => (query = '')}>
								Clear filter
							</Button>
						{:else}
							<Button type="button" variant="primary" onclick={addRow}>+ Key</Button>
						{/if}
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<div
				class="overflow-hidden rounded-lg border border-border bg-card"
				role="table"
				aria-label="Secret keys"
			>
				<div
					class="sr-only h-11 grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem_2.25rem] items-center gap-3 border-b border-border bg-muted/30 px-4 lg:not-sr-only lg:grid"
					role="row"
				>
					<span
						role="columnheader"
						class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
						>Key</span
					>
					<span
						role="columnheader"
						class="text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
						>Value</span
					>
					<span
						role="columnheader"
						class="text-right text-[10px] font-medium tracking-widest text-muted-foreground uppercase"
						>Key set</span
					>
					<span role="columnheader" class="sr-only">Actions</span>
				</div>

				{#each visibleOrder as k (k)}
					<div
						class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-2 gap-y-1 border-b border-border p-3 last:border-b-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem_2.25rem] lg:items-center lg:gap-3 lg:px-4 lg:py-2.5"
						role="row"
					>
						<div class="col-start-1 row-start-1 min-w-0" role="cell">
							{@render keyField(k)}
						</div>
						<div
							class="col-start-2 row-start-1 flex justify-end self-center lg:col-start-3"
							role="cell"
						>
							{@render keySet(k)}
						</div>
						<div
							class="col-start-3 row-start-1 flex justify-end self-center lg:col-start-4"
							role="cell"
						>
							{@render removeButton(k)}
						</div>
						<div
							class="col-span-3 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"
							role="cell"
						>
							{@render valueField(k)}
						</div>
					</div>
				{/each}
			</div>
		{/if}
		<div class="flex flex-wrap items-center gap-2">
			<Button type="button" variant="quiet" class="gap-1.5" onclick={addRow}>
				<Plus class="size-3.5" /> Key
			</Button>
			<div class="ml-auto flex flex-wrap items-center justify-end gap-2">
				{#if dirty}
					<span class="font-mono text-[11px] text-accent-amber">
						{dirtyCount} unsaved {dirtyCount === 1 ? 'change' : 'changes'}
					</span>
				{/if}
				{#if offerPin !== null}
					<!-- RE-PIN OFFER (lock follow-through): a restore-seeded save
					     just promoted v{offerPin}; pinning it is the release
					     ritual's last step. Icon + number only — masked values
					     doctrine untouched. Plain saves never reach this chip. -->
					<span
						class="flex items-center gap-1.5 rounded-md border border-brand/40 bg-brand/10 py-1 pr-1 pl-3 font-mono text-xs text-brand"
						role="status"
					>
						<Pin class="size-3" />
						<button
							type="button"
							onclick={() => void acceptOfferPin()}
							class="transition-colors hover:text-foreground"
							aria-label={`Pin v${offerPin} — lock the restored head`}
						>
							pin v{offerPin}?
						</button>
						<button
							type="button"
							onclick={() => (offerPin = null)}
							aria-label="Dismiss the pin offer"
							class="p-0.5 text-brand/70 transition-colors hover:text-brand"
						>
							<X class="size-3" />
						</button>
					</span>
				{/if}
			</div>
		</div>

		{#if dropTarget}
			<Confirm
				heading={`Drop ${dropTarget} from this secret?`}
				description="the key-set mirror removes it from EVERY env — history keeps it recoverable"
				confirmLabel="Drop key"
				onConfirm={confirmDrop}
				onClose={() => (dropTarget = null)}
			/>
		{/if}
		{#if leaveOpen}
			<Confirm
				heading="Leave with unsaved changes?"
				description="the secret has edits that are not saved anywhere — leaving now drops them (history only knows saved versions)"
				confirmLabel="Leave"
				onConfirm={leave}
				onClose={() => (leaveOpen = false)}
			/>
		{/if}
	</section>
{/if}

{#if historyOpen}
	<aside
		class="fixed inset-y-0 right-0 z-30 flex w-[480px] max-w-[94vw] flex-col border-l border-border bg-card shadow-2xl lg:top-14"
		transition:slide={{ axis: 'x', duration: 220 }}
		aria-label="Version history"
	>
		<header class="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
			<div class="flex min-w-0 flex-col gap-0.5">
				<p class="text-lg leading-6 font-semibold">History</p>
				<p class="truncate font-mono text-[10px] text-muted-foreground">
					kv / {data.app} / {data.env} · {historyVersions.length} versions
				</p>
			</div>
			<Button
				type="button"
				variant="soft"
				class="p-1.5"
				aria-label="Close history"
				onclick={closeHistory}
			>
				<X class="size-4" />
			</Button>
		</header>

		<div class="min-h-0 flex-1 overflow-y-auto">
			<div class="border-b border-border p-2">
				{#if historyLoading}
					<p class="px-2 py-4 text-xs text-muted-foreground">reading versions…</p>
				{:else if historyError}
					<div class="rounded-md border border-danger/30 bg-danger/5 p-2.5" role="alert">
						<p class="text-[11px] leading-4 text-foreground">{historyError}</p>
						<Button
							type="button"
							variant="quiet"
							class="mt-2 px-2 py-1"
							onclick={() => void loadHistory()}
						>
							Retry
						</Button>
					</div>
				{:else}
					{#each historyEntries as entry (entry.version)}
						<button
							type="button"
							disabled={entry.destroyed}
							title={entry.destroyed ? 'destroyed versions cannot be read' : undefined}
							onclick={() => void selectHistory(entry.version)}
							aria-current={selectedVersion === entry.version ? 'true' : undefined}
							class="flex min-h-11 w-full items-center gap-2 rounded-md px-2 font-mono text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 {selectedVersion ===
							entry.version
								? 'bg-accent'
								: entry.destroyed
									? ''
									: 'hover:bg-accent/40'}"
						>
							<span class="w-8 shrink-0 text-foreground">v{entry.version}</span>
							<span class="min-w-0 truncate text-[10px] text-muted-foreground">
								{stamp(entry.createdTime)}
							</span>
							<span class="ml-auto flex shrink-0 items-center gap-1">
								{#if entry.version === data.meta?.currentVersion}
									<span
										class="rounded-sm bg-brand/10 px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-brand uppercase"
										>head</span
									>
								{/if}
								{#if envIsPinned(entry.version)}
									<span
										class="rounded-sm bg-accent-amber/15 px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-accent-amber uppercase"
										>pinned</span
									>
								{/if}
								{#if entry.destroyed}
									<span
										class="rounded-sm bg-muted px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-muted-foreground uppercase"
										>destroyed</span
									>
								{:else}
									<ChevronRight class="size-3.5 text-muted-foreground/50" aria-hidden="true" />
								{/if}
							</span>
						</button>
					{:else}
						<p class="px-2 py-4 text-xs text-muted-foreground">no versions listed</p>
					{/each}
				{/if}
			</div>

			<div class="flex flex-col gap-3 p-4">
				{#if selectedVersion === null}
					{#if !historyLoading && !historyError}
						<p class="text-xs text-muted-foreground">
							{historyEntries.length > 0
								? 'Every listed version is destroyed; there is nothing readable to show.'
								: 'Choose a version to see its changes.'}
						</p>
					{/if}
				{:else}
					<div class="flex items-start justify-between gap-2">
						<div class="flex min-w-0 flex-col gap-0.5">
							<div class="flex items-center gap-1.5">
								<span class="font-mono text-sm font-medium">v{selectedVersion}</span>
								{#if selectedVersion === data.meta?.currentVersion}
									<span
										class="rounded-sm bg-brand/10 px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-brand uppercase"
										>head</span
									>
								{/if}
								{#if envIsPinned(selectedVersion)}
									<span
										class="rounded-sm bg-accent-amber/15 px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-accent-amber uppercase"
										>pinned</span
									>
								{/if}
								{#if selectedEntry?.destroyed}
									<span
										class="rounded-sm bg-muted px-1.5 py-0.5 text-[9px] font-medium tracking-widest text-muted-foreground uppercase"
										>destroyed</span
									>
								{/if}
							</div>
							<p class="font-mono text-[10px] text-muted-foreground">
								{stamp(selectedEntry?.createdTime ?? '')}
								{#if selectedState === 'ready'}· {selectedKeys} keys{/if}
							</p>
						</div>
						<Button
							type="button"
							variant="quiet"
							class="shrink-0 px-2 py-1"
							onclick={() => void togglePin(selectedVersion ?? 0)}
							aria-label={envIsPinned(selectedVersion)
								? `Unpin v${selectedVersion}`
								: `Pin v${selectedVersion}`}
						>
							{#if envIsPinned(selectedVersion)}
								<PinOff class="size-3.5" />
							{:else}
								<Pin class="size-3.5" />
							{/if}
						</Button>
					</div>

					{#if selectedState === 'loading'}
						<p class="text-[11px] text-muted-foreground">reading v{selectedVersion}…</p>
					{:else if selectedState === 'unreadable' || selectedState === 'error'}
						<div class="rounded-md border border-danger/30 bg-danger/5 p-2.5" role="alert">
							<p class="text-[11px] leading-4 text-foreground">
								{selectedError || 'the version could not be read'}
							</p>
							<Button
								type="button"
								variant="quiet"
								class="mt-2 px-2 py-1"
								onclick={() => void selectHistory(selectedVersion ?? 0)}
							>
								Retry
							</Button>
						</div>
					{:else if selectedState === 'ready'}
						<div>
							<div
								class="flex items-center justify-between gap-2 text-[10px] tracking-widest text-muted-foreground uppercase"
							>
								<span>
									{prevState === 'ready'
										? `changes vs ${prevLabel}`
										: prevState === 'none'
											? 'first version'
											: 'changes unavailable'}
								</span>
								<span class="tracking-normal normal-case">
									{#if prevState === 'ready'}
										{changeCount.added} added · {changeCount.changed} changed ·
										{changeCount.removed} removed
									{/if}
								</span>
							</div>
							<div class="mt-2 flex flex-col gap-0.5">
								{#if prevState === 'ready'}
									{#each historyChanges as change (change.key)}
										<div
											class="flex items-center gap-2 rounded-sm px-2 py-1 font-mono text-[11px] {change.status ===
											'added'
												? 'bg-diff-add/15 text-diff-add'
												: change.status === 'removed'
													? 'bg-diff-del/15 text-diff-del'
													: 'bg-accent-amber/10 text-foreground'}"
										>
											<span class="w-3 shrink-0" aria-hidden="true">
												{change.status === 'added' ? '+' : change.status === 'removed' ? '-' : '~'}
											</span>
											<span class="min-w-0 truncate">{change.key}</span>
											<span class="ml-auto shrink-0 text-[10px]">
												{change.status === 'removed'
													? 'removed'
													: displayValue(change.to ?? '', revealAll)}
											</span>
										</div>
									{:else}
										<p class="px-2 py-1 text-[11px] text-muted-foreground">
											no key changes between {prevLabel} and v{selectedVersion}
										</p>
									{/each}
								{:else if prevState === 'none'}
									<p class="px-2 py-1 text-[11px] text-muted-foreground">
										No earlier version to compare.
									</p>
								{:else if prevState === 'unreadable' || prevState === 'error'}
									<div class="rounded-md border border-danger/30 bg-danger/5 p-2.5" role="alert">
										<p class="text-[11px] leading-4 text-foreground">
											{prevError || 'the previous version could not be read'}
										</p>
										<Button
											type="button"
											variant="quiet"
											class="mt-2 px-2 py-1"
											onclick={() => void selectHistory(selectedVersion ?? 0)}
										>
											Retry
										</Button>
									</div>
								{:else}
									<p class="px-2 py-1 text-[11px] text-muted-foreground">reading…</p>
								{/if}
							</div>
						</div>

						{#if viewing}
							<!-- read-only version payload (values masked — same rule as the
							     editor and diffs; D1: viewing a version never changes head). -->
							<div class="rounded-lg border border-border bg-muted/30 p-3">
								<p
									class="mb-2 font-mono text-[10px] tracking-widest text-muted-foreground uppercase"
								>
									viewing v{viewing.version} (read-only)
								</p>
								<div class="flex flex-col gap-1">
									{#each Object.keys(viewing.data).sort() as k (k)}
										<div class="flex justify-between gap-3 font-mono text-[11px]">
											<span class="text-muted-foreground">{k}</span>
											<span class="truncate">{displayValue(viewing.data[k], revealAll)}</span>
										</div>
									{/each}
								</div>
							</div>
						{/if}
					{/if}

					{#if pinnedVersion !== null}
						<div
							class="flex items-start gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-2 text-[11px] leading-4 text-foreground"
						>
							<Pin class="mt-0.5 size-3 shrink-0 text-accent-amber" aria-hidden="true" />
							<p>
								{data.env} is pinned at v{pinnedVersion}: writes are refused until unpin; reads
								still serve head v{data.meta?.currentVersion ?? cas}.
							</p>
						</div>
					{/if}
				{/if}
			</div>
		</div>
		{#if selectedVersion !== null}
			<footer class="border-t border-border p-3">
				<div class="flex flex-wrap items-center justify-end gap-2">
					<Button
						type="button"
						variant="quiet"
						disabled={selectedState !== 'ready'}
						onclick={() => void viewVersion(selectedVersion ?? 0)}
						aria-label={`View v${selectedVersion}`}
					>
						View
					</Button>
					<Button
						type="button"
						variant="quiet"
						disabled={selectedState !== 'ready'}
						onclick={() => void goto(diffHref(selectedVersion ?? cas))}
						aria-label={`Diff v${selectedVersion}`}
					>
						Diff
					</Button>
					<Button
						type="button"
						variant="quiet"
						class="border-brand text-brand hover:text-brand"
						disabled={selectedState !== 'ready'}
						onclick={() => void restoreVersion(selectedVersion ?? 0)}
						aria-label={`Restore v${selectedVersion}`}
					>
						<RotateCcw class="size-3.5" /> Restore
					</Button>
				</div>
				<p class="mt-2 text-[10px] leading-4 text-muted-foreground/70">
					restore writes a new version; history is never rewritten.
				</p>
			</footer>
		{/if}
	</aside>
{/if}

{#if restoreAsk}
	<!-- The dirty-draft guard: a restore REPLACES the form — unsaved work needs a witness. -->
	<Confirm
		heading={`Replace the current edit with v${restoreAsk.version}?`}
		description="the unsaved draft in the form is discarded — the version's keys and values replace it exactly"
		confirmLabel="Replace"
		destructive={false}
		onConfirm={() => {
			const ask = restoreAsk;
			restoreAsk = null;
			if (ask) applyRestore(ask.version, ask.data);
		}}
		onClose={() => (restoreAsk = null)}
	/>
{/if}

{#if onboardOpen}
	<OnboardDialog onclose={() => (onboardOpen = false)} ondone={onOnboarded} />
{/if}

{#if addEnvOpen}
	<div
		class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
		role="dialog"
		tabindex="-1"
		aria-modal="true"
		aria-label="Add environment"
		onclick={(e) => e.target === e.currentTarget && (addEnvOpen = false)}
		onkeydown={(e) => e.key === 'Escape' && (addEnvOpen = false)}
	>
		<form
			class="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-2xl"
			onsubmit={(e) => {
				e.preventDefault();
				void submitAddEnv();
			}}
		>
			<h2 class="text-lg font-semibold">Add environment to {data.app}</h2>
			<p class="text-xs leading-relaxed text-muted-foreground">
				seeded to the app's canonical key set (union of live siblings, empty values) — a late env
				never drifts a smaller shape.
			</p>
			<label class="flex flex-col gap-1">
				<span class="text-xs font-medium tracking-widest text-muted-foreground uppercase"
					>env name</span
				>
				<input
					bind:value={addEnvName}
					use:focusOnMount
					required
					pattern={ENV_PATTERN}
					title={ENV_PATTERN}
					class="rounded-md border border-border bg-transparent px-3 py-2 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
					placeholder="lab"
				/>
			</label>
			<div class="mt-2 flex justify-end gap-2">
				<Button
					type="button"
					variant="quiet"
					class="border-transparent bg-transparent px-3 py-1.5"
					onclick={() => (addEnvOpen = false)}
				>
					Cancel
				</Button>
				<Button type="submit" variant="primary" class="px-4 py-1.5" disabled={!addEnvName.trim()}>
					Add env
				</Button>
			</div>
		</form>
	</div>
{/if}

{#snippet historyButton()}
	<Button
		type="button"
		variant="quiet"
		class="gap-1.5"
		onclick={() => void openHistory()}
		aria-expanded={historyOpen}
		aria-label="History"
	>
		<History class="size-3.5" />
		History
		<span class="font-mono text-[10px] text-muted-foreground" aria-hidden="true">
			{data.meta?.versions.length ?? 0}
		</span>
	</Button>
{/snippet}

{#snippet keyField(k: string)}
	<input
		class="h-9 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-xs text-foreground transition-colors outline-none focus-visible:border-brand focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-brand/20"
		value={k}
		aria-label={`key ${k}`}
		onchange={(e) => {
			const nk = String(e.currentTarget.value);
			if (nk !== k && nk) {
				const rebuilt: Record<string, string> = {};
				for (const key of order) rebuilt[key === k ? nk : key] = rows[key];
				rows = rebuilt;
				order = order.map((x) => (x === k ? nk : x));
				dirty = true;
			}
		}}
	/>
{/snippet}

{#snippet valueField(k: string)}
	<div class="group relative min-w-0">
		<input
			class="h-9 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 pr-9 font-mono text-xs text-foreground transition-colors outline-none placeholder:text-accent-amber focus-visible:border-brand focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-brand/20 max-lg:border-border max-lg:bg-muted/50"
			type={isRevealed(k) ? 'text' : 'password'}
			value={rows[k]}
			placeholder={rows[k] === '' ? 'empty' : ''}
			aria-label={`value of ${k}`}
			oninput={(e) => setVal(k, String(e.currentTarget.value))}
		/>
		<Button
			type="button"
			variant="soft"
			class="absolute top-1 right-1 hidden p-1.5 max-lg:flex lg:group-focus-within:flex {isRevealed(
				k
			)
				? 'text-accent-amber'
				: ''}"
			aria-pressed={isRevealed(k)}
			aria-label={isRevealed(k) ? `Hide value of ${k}` : `Reveal value of ${k}`}
			onclick={() => toggleReveal(k, !isRevealed(k))}
		>
			{#if isRevealed(k)}
				<EyeOff class="size-3.5" />
			{:else}
				<Eye class="size-3.5" />
			{/if}
		</Button>
	</div>
{/snippet}

{#snippet removeButton(k: string)}
	<Button
		type="button"
		variant="soft"
		class="text-muted-foreground/50 hover:bg-danger/10 hover:text-danger focus-visible:text-danger"
		onclick={() => removeRow(k)}
		aria-label={`Remove ${k}`}
	>
		<Trash2 class="size-3.5" />
	</Button>
{/snippet}

{#snippet keySet(k: string)}
	<span
		class="flex items-center gap-1"
		role="img"
		aria-label={`Key set for ${k}: ${keySetLabel(k)}`}
		title={keySetLabel(k)}
	>
		{#each currentEnvs as env (env)}
			{@const present = presence(k, env)}
			<span
				class="size-2 rounded-[2px] {present === true
					? 'bg-foreground'
					: present === false
						? 'border border-border bg-transparent'
						: 'bg-muted-foreground/20'}"
				aria-hidden="true"
			></span>
		{/each}
	</span>
{/snippet}
