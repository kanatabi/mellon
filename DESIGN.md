# mellon — Design Document

Part of the [`omicron`](https://github.com/kanatabi/omicron) superproject. `mellon` is the
**private admin portal**: the authoring UI for the blog and the operator console for
env/secret management. It is a UI — the only server it ever talks to is
[`lumen/`](../lumen/DESIGN.md), and the only thing it ever shows is what lumen's Admin API
(§8 there) decides to expose.

> _Speak, friend, and enter._ The name is the access doctrine — and the doctrine
> **amended** (owner decision, 2026-11-08, as §2-rule-3 prescribed: _"a written decision,
> never a quiet convenience"_): the door now has one sanctioned public address,
> `console.gofar.id`, reachable only with a session (JWT, revocable — §8) and gated on
> the pre-launch checklist (HUMAN-GATE #10). What the amendment does NOT touch: the
> backend stays behind the relay — **lumen/Meilisearch/Bao have no public address, ever**.
> "Speak, friend, and enter" still holds; the friend just arrived over TLS now.

> **Portal visual contract:** [`DESIGN-PORTAL.md`](DESIGN-PORTAL.md) is the promoted
> visual specification for the redesigned shell (tokens, Rail E, the combined Vault
> surface, the global mobile dock and More sheet, responsive behaviour and visual QA).
> This file stays the code, route and wire contract; DESIGN-PORTAL §12 states the
> precedence.

Status: **living contract** — the doctrine, route table and wire contracts remain
binding; the redesigned visual layer is specified in
[`DESIGN-PORTAL.md`](DESIGN-PORTAL.md). Conventions (git discipline, gates,
branch-per-milestone, pinned versions) are inherited from `earendil`.

---

## 1. Product

**P0 — build now:**

- **Content management**: posts (raw-markdown editor + true-to-prod preview, drafts,
  publish), photos (upload → lumen), tags (BE-curated cloud, read + assign).
  **RBAC (2026-11-24):** user ROLES are gone — users carry explicit scopes
  (the catalog is portal-managed; enforcement is lumen's, the portal
  renders lumen's truth as affordances — the ADR in the omicron vault's
  decisions tier).
- **Basic env/secret management**: browse app/env secrets through lumen's Bao passthrough
  (read, edit with CAS, version history, diff, rollback-by-pin) — the surface §5.5 of
  `INFRA_ARCHITECTURE.md` already specifies.

**Deferred — deliberately:**

- Infra/GitOps tab (Argo status/sync, vortex commit-writer) — low priority; when it comes,
  it follows the GitOps-purity rule: write to _git_, never apply to the cluster (§2).
- Multi-user/RBAC (single operator today; lumen's session contract keeps the door open).
- Public or mesh ingress (§2 access).

## 2. Doctrine (non-negotiables)

1. **Never serves content traffic.** `earendil → lumen` is the blog's data path; mellon
   does not exist on it. Mellon going down cannot break the blog.
2. **The relay forwards; it never decides.** All logic, auth, credentials, and policy
   decisions live in lumen. Mellon holds **no secrets** — not Bao tokens, not GitHub
   tokens, not DB creds.
3. ~~**Private path only.** ClusterIP, no ingress (public _or_ mesh).~~ → **Amended
   2026-11-08 (this clause's own prescribed ritual):** the portal is public at
   `console.gofar.id` — TLS at the shared Traefik edge, console middlewares (HSTS,
   headers, rate-limit), JWT sessions with `token_version` revocation, login throttle,
   and HUMAN-GATE #10 as the launch checklist. The **service itself stays ClusterIP**
   (only Traefik routes to it); port-forward remains documented break-glass. Doctrine
   intact where it counts: the API plane keeps "no public ingress, ever", and relay-only
   remains the sole path from UI to lumen.
4. **Anything reachable by mouse is reachable by keyboard.** The palette + shortcuts are
   the vocabulary; this is the promise. No hover-only affordances (AGENTS §10.5 lesson,
   applied to the admin too).
5. **GitOps purity (future infra tab):** the portal may _propose_ (commit/PR to vortex) and
   _trigger convergence_ (Argo sync) — the cluster still takes orders only from Git.

## 3. Stack & house rules

Same kit as earendil, same discipline: SvelteKit (latest 3.x) + Svelte 5 runes + TS +
Tailwind v4 + `adapter-node`, Node 22, exact version pins (mermaid-style policy), Docker
multi-stage → GHCR, deploys as `sha-<short>` (immutable).

Gates: `prettier --write` → `npm run lint` (standalone exit code) → `npm run check` (0/0)
→ `npm run test:unit` → `npm run build`. Branch-per-milestone, PR-reviewed, never direct to
`main`. Vitest in node env (no jsdom) — pure logic tested, UI verified manually.

**Theme**: light/dark parity day one, no-flash pre-paint (`data-theme` cookie + inline
script — copy of the earendil recipe). Tokens are the _semantic_ contract
(`--background`, `--foreground`, `--border`, `--brand`, `--muted-*`) — values copied from
earendil's `layout.css`; admin-specific colors (status green/red, diff tints) are
**additive** mellon tokens, never divergent ones.
**Multi-theme (the theming round, 2026-11-23):** the cookie is ONE composite
`theme=<themeId>-<preference>`, resolved into TWO attributes — `data-theme`
(palette family) + `data-mode` (light|dark) — set by the pre-paint script
before first paint. The preference is `light`, `dark`, or `system`: the cookie
stores what the user PICKED, while `data-mode` always carries the RESOLVED
mode the CSS keys on. `system` follows `prefers-color-scheme` — the pre-paint
script resolves it against matchMedia before first paint, `+layout.server.ts`
clamps an unavailable preference (system on a one-palette theme) so the
pre-paint never receives an impossible pair, and a post-hydration matchMedia
listener re-resolves the paint without rewriting the cookie. The `dark:` custom
variant keys on `[data-mode='dark']` (never the theme id — every theme's dark
half must get the utilities), and so does the shiki dark override. Each theme's
CSS block defines ONLY the CORE tokens; the shadcn aliases live in `:root` and
flip per element through var() resolution.
`theme-registry.ts` is the ONE theme list (identity + `modes` + `family` + the
swatch preview), pinned to the CSS by `palette.test.ts` (every theme × ITS OWN
modes defines every CORE token; preview values equal the CSS values).
**The AnuPpuccin set (2026-11-23, generated):** 24 themes ported from
[AnuPpuccin](https://github.com/AnubisNekhet/AnuPpuccin) (AnubisNekhet's
Obsidian theme, GPL-3.0) by `scripts/gen-anp-themes.mjs` — the theme
re-expresses every colorscheme in the Catppuccin variable style, so the port
is mechanical (the per-mode mapping table lives in the generator); the CSS
blocks ride in `layout.css` under the ANUPPUCCIN markers carrying the license
attribution. Themes declare `modes` (Dracula is dark-only; Sandy Beaches
light-only) — the segmented renders only available modes plus `system` when
BOTH halves exist, `setTheme` validates the preference, and the layout's cookie
correction flips an impossible pair to the theme's available mode. The picker
groups by `family` (Portal / Catppuccin /
AnuPpuccin / Your themes) with section headers, never tabs. Custom themes are DATA in
localStorage (`mellon.theme.custom.<slug>`): name + the full CORE grammar for
BOTH modes, structurally validated (the ONLY door into the apply seam), applied
as inline custom properties on `<html>` (they out-rank every CSS block; the
built-in path REMOVES them on switch). Imports lift ONLY core custom-property
declarations out of a detached stylesheet — arbitrary CSS never executes.
The editor (`/settings/themes/edit/[id]`) paints its LIVE draft over the worn
theme through the same seam, effect-scoped with a revert-first cleanup — a
draft never persists unless Save. The auth panel DOES follow the CORE tokens
(its hues are brand/accent-derived), so custom themes apply to the gate too.
Deliberately NOT themeable: the photo-detail canvas, the editor's syntax
palette (per-token).

## 4. Architecture

```
browser ──► mellon SSR (UI + session cookie) ──/admin-api/*──► lumen Admin API
                                                              │ (server-side)
                                              lumen ──► OpenBao (AppRole, scoped)
                                                    ──► Postgres / Meilisearch / media
```

- **Session**: lumen mints it (single-user login → short-TTL token); mellon carries it in an
  httpOnly `SameSite=Strict; Secure` cookie and forwards. Mellon validates expiry
  reactively, knows nothing about _who_.
- **Relay**: `routes/admin-api/[...path]/+server.ts` — same-origin passthrough, earendil's
  `/api` pattern. No business logic lives here (doctrine 2).
- **Runtime env only**: `API_BASE` (lumen service URL) server-side; nothing build-inlined.
  `ADMIN_URL`/`CMS_URL` split that role across the two lumen planes (control vs
  content, §AGENTS 4). `PUBLIC_SITE_URL` is the OPTIONAL, server-side-only public blog
  origin used to compose the share card's absolute post URL: unset in dev, and the
  share door simply stays closed; the browser receives only that one URL, never the env.

## 5. Post editor (the heart of P0)

The editor's chrome follows §11.4: the full-width compose head, the split
source/preview panes and the settings rail/sheet, carrying only the state
machine's legal verbs.

- **Content model**: raw Markdown, ` ```mermaid ` fences and `:::` grids **intact** (Route
  B — the lumen contract). The editor edits the artifact that gets stored; no
  transformation layer, no WYSIWYG content model.
- **Editor**: CodeMirror 6 + `@codemirror/vim` (a _preference_, persisted; IME-aware
  toggle). Theme = `style-mod` map over the token set (JetBrains Mono, `--background`/
  `--foreground`, `--brand` markers; block caret in normal mode / bar in insert). Theme
  flip reconfigures via the `data-theme` observer — the mermaid re-render pattern.
  Pragmatic ladder: a well-typed `<textarea>` + preview may ship v0; the content model
  never changes either way.
- **Preview**: vendored copy of earendil's `render.ts` pipeline (anchors, grids, task
  lists, Shiki dual-theme, mermaid placeholder + shimmer). _The preview must look like
  the product_ — that's what makes this editor better than a generic CMS's. Sync strategy
  (drift risk): snapshot + periodic reconcile; revisit as a shared package when a third
  consumer appears.
- **Fields**: slug, title, subtitle, preview (explicit, default = first paragraph), date,
  readTime (BE-computed at publish — display only), tags (multi-assign from lumen's tag
  vocabulary), featured photo (thumbnail picker deferred with lumen's upload pipeline).
- **Publish button** = the §2-lumen unit of work: derivations + Postgres + Meilisearch
  upsert fire server-side; the UI shows state (`draft;` / `published;` / `unpublished;`
  tags). **State machine (owner decision 2026-11-08): three states — `draft →
published ⇄ unpublished`; a shipped post NEVER returns to draft.** Slug is fixed at
  creation (URLs never move; auto-derived from the title until authored by hand).

## 6. Pages (P0)

Every route lives inside the §11 shell (left nav + topbar + ⌘K); per-view anatomy in §11.4.

| route                | content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`             | single-user session start                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/` (dashboard)      | **the widget home** — a per-user customizable coordinate canvas (24 cols × 44px rows, the Grafana custom-grid model): widgets from the registry (`§11.4` "The widget home") placed freely by header-drag, resized by edge grips, keyboard parity, per-user layout behind a storage seam; **availability is the picker's** — placed-or-absent (schema v4): the header's Add widget panel lists the registry with static-structure previews, cards DELETE (no confirm), deleted stays deleted across reloads; its server load dials NO scoped API — bodies fetch client-side and only mount for scope-holders                                                                                                                                                                                                                                         |
| `/posts`             | list (status tags, roving-tabindex rows, `n` = new) + engine search bar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/posts/[slug]`      | editor + preview (split or toggle), save/publish (`Ctrl+Enter`); **streamed load** — the click renders the editor-shaped skeleton immediately, PostEditor mounts when the data lands (the recent-cookie write moved client-side with it); local autosave (the pending buffer, staleness bound `EDITOR_AUTOSAVE_SECONDS`, default 60s, the status line states it: `Unsaved` → `Autosaved locally · HH:MM`) + the save-confirm gate (uniform dialog: the changed attributes as a LIST → `Check diff` / `Save directly`) + the restore banner (recovered unsaved changes); the preview pane skeletons on its FIRST render only — live edits keep the stale render until the new one lands                                                                                                                                                              |
| `/posts/[slug]/view` | the read-only article view (the public post's copy): the server load carries the post and the optional `PUBLIC_SITE_URL` share origin; the body renders through the same sanitized preview pipeline as the editor (mermaid included), with status, date and readTime around it; Unpublish is the only mutating verb here (published posts only) and it lands on the local copy, never the editor's draft; the share card rides the desktop rail and the phone action row. **The editor stays at `/posts/[slug]`** — this is the read surface, not a second editor                                                                                                                                                                                                                                                                                   |
| `/posts/[slug]/diff` | the pending-change review: head (fresh from the server) vs the autosave buffer — tabs **Markdown** (two TEXT PANES, whole file by default, changed lines BLOCK-highlighted `bg-diff-*`; `Changed only` collapses to regions + gap bands) and **Metadata** (the vault's table view: status chips, `Hide unchanged` toggle, body excluded — it once rendered the whole document twice); the action bar is uniform-sized, ordered toggle → Discard (danger red) → Save; a rev mismatch renders the conflict notice (Save anyway / Discard mine — hunk-level parked), and the page saves or discards; create mode has no diff door (nothing saved to diff against)                                                                                                                                                                                      |
| `/photos`            | the darkroom — curation surface: tiles ⇄ table (md+), gallery keys, collection comboboxes, bulk bar, upload via the shared picker, engine search bar (date chips visibly pause while searching — PhotoDoc carries no day) (owner calls 2026-11-08/2026-11-10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/photos/[id]`       | the image's own page — dark preview canvas + hideable metadata pane; explicit-save curation form (alt/collection/gallery), used-in references, download, delete-warned (owner call 2026-11-08)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/secrets`           | the **secrets control plane** (§6.1): app picker → env tabs, values masked by default (click/keyboard reveal), version history + diff + CAS save, pin-lock badge (saves refused while pinned), restore-as-snapshot + re-pin offer (a restore replaces the FORM with the chosen version exactly — keys and values; save promotes it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/secrets/summary`   | the **estate matrix** (C1): every app × env — head version, pin lock state (amber when ≠ head), key counts with empty-key signals (○n = onboarded-unfilled), shape-drift marker; cells deep-link the cockpit. Counts only — values never leave Bao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/tags`              | the **tag desk** — the frame's PageHeader (Tags + “N tags · the vocabulary lumen curates.”), ink New tag dialog (no client length cap: lumen slugifies and is the authority), engine typo search across the whole vocabulary, and Sort · most used/newest/a-z; a four-column DataTable (Tag · Posts · Last used · Manage) with 44px desktop rows and the stacked phone read (posts + date fold under the name); the row's Manage dialog owns rename (propagates via id-keyed FKs), the feature toggle, the used-by roster, timestamps and the guarded delete naming the COUNT; **Last used renders `updatedAt`** — the only recency stamp the tag wire carries, so it means the tag's last touch in lumen, not a post's use; `?q=`/`?sort=`/`?page=` ride the URL, and `?tag=` deep-links the dialog (palette tag rows + dashboard chips land here) |
| `/settings`          | profile (display name + private email), appearance (theme segment), vim toggle, session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

### 6.1 Secrets control plane ([secrets-control-plane.md](https://github.com/kanatabi/omicron/blob/main/context-knowledge/decisions/secrets-control-plane.md), ratified D1-D5)

The portal is the **central control surface for the whole infra**, and the
secrets plane shows the pattern: **apps are DATA** - the picker, the onboarding
dialog, and every request are driven by namespace paths, never by code that
knows `lumen`. Onboard seeds the `dev/staging/production` trio (a default, not
a schema - add-env extends an app, seeded to the canonical key-set union). The
**key-set mirror is lumen's invariant**, enforced on the write path: the UI
edits ONE env; siblings receive the shape (adds land empty - values are
per-env), so the picker never shows drifted apps. **Pins are a LOCK** (D1, redefined 2026-11-13 with lumen 230783b — was
"intent"): the header badge (`pinned vN . head vM`, amber on drift) means
writes to that path are REFUSED while pinned — lumen answers 403 with the
wire copy `pinned at vN — unpin first` and mellon renders it verbatim (the
ghost-field doctrine: relayed server copy is never decorated). The release
ritual is unpin → restore-draft → save as vN → optionally re-pin vN; after
a restore-seeded save the vault offers exactly that last step (plain saves
never get the offer). Reads and consumers always see head — any version is
viewable, diff-able, and **restorable as a value overlay onto the current
key set**
(D2 - removed keys do not resurrect). **Search is client-side, current-env
only** (D3) - key names AND values, via the pure fuzzy scorer; a server search
would push secret bytes through a surface that never needs them. No destroy
path exists in the UI by doctrine (D5): namespaces are born here, they are
retired by operators. History drawer is a modal covering the right edge -
the harness learned to dismiss it between steps.

**Compare versions** (`/secrets/compare?app&env&from&to`, owner round
2026-11-10): two versions of ONE path — never cross-env (values are per-env
secrets by doctrine; a side-by-side env diff is a leak pattern). Three
presentations — `table` (one row per key, added/removed/changed/same chips,
hide-unchanged, honest "N of M keys changed"), `split` (Gitlab-style aligned
panes: del/add runs paired index-for-index, null-padded so both sides keep
EQUAL row counts), `inline` (unified ± lines) — over two content forms:
`parsed` (sorted KEY=value lines) or `raw` JSON (visibly disabled in table
mode, which is parsed by nature). Masking is a property of WHAT IS DIFFED,
not what is painted: `displayValue` runs BEFORE serialization, so even raw
mode cannot leak on the default view; "show values" is display-only and
never persisted (masked is the safe direction of failure). The engine is
`secrets-diff.ts` — pure, offline-tested; presentation/content preferences
persist behind the primitive-flag guard. The nav carries it under OPS with
LONGEST-MATCH highlighting — nested hrefs light exactly one row.

## 7. Keyboard-first

- **Command palette**: ⌘K / Ctrl+K (aliases of one binding). Sections, ranked in order:
  `photos`, `posts`, `tags`, `tasks` (the tasks page's own rows), `actions` (new post,
  save, publish, toggles), `go to`, `open recent`. Mode prefixes re-route this list —
  see **Mode grammar** below. Shortcut-hint column. Built on a
  **command registry** (`commands.ts`: `{ id, title, shortcut?, run? }` plus the
  declarative shapes — `children`, `arm`, `edit`+`seed`+`commit`, `keepOpen`, `task`,
  `createChild`) — pages register,
  the palette renders (the rail kit's plug-and-play contract, applied to navigation).
  **Destinations are not a second list** (2026-11-27): `destinations.ts` is the ONE
  table the rail and the palette both read, filtered by the same `held()` scope gate
  (`visibleDestinationGroups` → `destinationCommands`). The palette is the COMPLETE
  directory; the rail is a scoped subset that drops palette-only rows (Configs,
  Compare, and any future `rail:false` door). Both see the same table and the same
  scope gate, so the old palette copy that pointed Users at a dead
  `/settings/users` is exactly the drift this kills.
  Context registration is real (`page-commands.svelte.ts`): a page publishes its verbs in
  an effect whose cleanup unregisters — the editor's save/publish/unpublish/delete… appear
  ONLY while the editor is mounted; leaving the page cannot leave stale commands behind.
  The photo detail page registers its own set (Save metadata ⌘S / Download / Delete…);
  the **tasks workspace** registers New task / New project / View / Project filter /
  Status / Assignee / Priority filters / Sort / Clear task filters / Review
  invitations / one row per visible task (flat, so typing a task title
  lands in its drawer in one step) — gated by the tasks trio and the page's own
  workspace state (a 403 registers nothing).
  Contextual delete opens the confirm dialog, never deletes from the palette directly.
  Focus management + Esc + focus return reuse the `SearchDialog` recipe.
- **Search doctrine** (owner call, 2026-11-08): the palette is DUMB about content.
  Commands, navigation and toggles are portal-side; "what matches?" is served by the API —
  one debounced `search(q)` call (`GET /admin/search?q`) returns ALL content groups,
  `{ posts, photos, tags }` (posts match title/subtitle/tags incl. drafts; photos match
  alt + collection — images are findable by their ALT text; tags are a VOCABULARY prefix
  lookup, a name not a document). Phase B: Meilisearch behind the same verb
  (lumen §4 indexes `photos` for the admin door; tags come from Postgres); the palette
  never changes. Toggles show CURRENT STATE in the hint column (`light`/`dark`,
  `on`/`off`) — the palette answers "what mode am I in?" before you flip it. A photo
  result always opens `/photos/[id]`: one destination, no context-magic (the one
  exception is the declared INSERT task below — declared intent, never inferred context).
  A TAG result enters `/posts?tag=<name>`: a filter axis, not a page.
  **Content rows wear their kind** (owner call, 2026-11-16): in content mode every
  result carries a type tag — `posts` / `photos` / `tags` — colored by the wayfinding
  cast (§11.3), so the palette echoes the nav's one-hue-one-destination rule.
- **Mode grammar** (owner call, 2026-11-08): the palette also knows WHERE to look.
  A position-0 prefix + space commits a MODE, rendered as a mode chip inside the search row —
  the sigil characters are CONSUMED (mode is explicit state, never re-parsed text, so a
  plain `<input>` keeps IME/caret semantics boring; contenteditable chips were rejected):
  `> ` **commands** — current-page verbs + stateful toggles + global actions,
  `/ ` **content** — the API door alone (posts · photos · tags, never navigation),
  `# ` **pages** — destinations + open recent,
  and untyped remains search-EVERYTHING (all groups ranked content-first). Empty
  Backspace disarms; sigils elsewhere stay literal (`C++ > foo` still searches); pasted
  `prefix + argument` commits in one keystroke. The grammar is a legend footer while
  idle — a keyboard-first UI shows its sigils. Pure logic lives in `palette-mode.ts`
  (armed/disarmed/group-routing/API-gating all unit-tested in node). Pills and legend
  render SVG icons (ChevronRight/Search/Hash), never text glyphs — mono stacks lack
  `❯ ⌕` and font fallback drifts the baseline.
- **Submenus & task modes** (owner calls, 2026-11-08): the palette can go DEEPER
  without closing. `Command` is declarative all the way down: `children?: Command[]`
  makes a row a parent (Enter swaps the list to its options under a `← parent` back
  row; typing filters children locally), `arm?: PaletteMode` makes a row enter a mode
  instead of running — pages describe shapes, the palette interprets, nobody sniffs ids.
  Submenus read their children **LIVE** (the parent's id is held, children re-resolved
  from the reactive command tree) — a snapshotted array would keep showing yesterday's
  ✓-marks after a toggle; `keepOpen?: true` rows run without closing (the next tag is
  already typed); `createChild?(filterText)` lets a parent synthesize
  `+ create "xyz"` — the eager-vocabulary doctrine, palette edition.
  **Task modes have no sigils** (typed grammar stays the user-facing vocabulary;
  tasks exist only as a command's destination): `insert` closes the ⌘K→cursor gap —
  rows are API photos whose Enter runs the page-published handler for the declared
  **task** (`setPhotoTask('insert' | 'cover', fn)`, same register/cleanup lifecycle —
  one picker engine, many destinations: cursor markdown or the cover field);
  `edit` is the buffer mode — `edit: true` + `seed` (the field's CURRENT value: you
  EDIT, never replace) + `commit(buffer)`, Enter saves and **stays open** so
  title→subtitle→date chains in one session, `commit` returning `false` REJECTS
  (an invalid value must never eat a keystroke). The mode chip names the field
  (`TITLE` `DATE` `COVER`), not the generic mode.
  Escape unwinds ONE layer per press: buffer/task → submenu → palette; typed modes
  are grammar, not a path, so Esc closes straight through them.
  The import split states the upload doctrine: **global `Import image` = upload into
  the library and that's it; the editor's `Import image into post` = a task with two
  doors** — `Upload new image…` (picker in upload mode, every finished upload inserts
  `![alt](src)` at the cursor behind the still-open dialog; covers take the same shape
  with singular semantics — first upload sets the cover, dialog closes) or
  `Search library` (task mode, no dialog at all). Upload THEN apply is the editor's
  promise; the mouse doors (toolbar/rail keys) keep the full picker.
- **Date grammar for the ✎ DATE buffer** (control-center round 1): the keyboard answer
  to a calendar popover — dates are day-arithmetic and arithmetic is a keyboard
  artifact. The pure `date-expr.ts` parses `today/tomorrow/yesterday`, ISO verbatim,
  relative `-3d +2w +1m` (month-end clamped), `nov 12` / `12 november` (current year,
  honest no-rollover), `monday / next monday` (1–7 days out), window words
  (`this/last/next week|month`) and ranges `a..b` — ranges parsed from day one for the
  filter pages; a single-date field REJECTS them (parse feedback shows in the hint
  line). The arrows stop moving rows and start moving the day: `←→ ±1d`, `↑↓ ±1w`.
  The calendar popover stays the mouse door; both write through the same setter.
- **Control-center parity doctrine** (owner call, 2026-11-08): the command palette is
  the portal's control surface — **everything a page lets you change, ⌘K can change
  while that page is mounted.** Three principled exemptions: _confirmation theater_
  (destructive acts open their dialog from the palette, never fire from a keystroke);
  _spatial state_ (bulk row-selection lives in the grid); _secrets values_ (masked
  reveal + CAS want a real form — the palette navigates and selects, never edits a
  value). The parity is safe because commands CLOSE OVER the page's own setters —
  there is no second implementation to rot (the rail↔palette title edit writes the
  same `draft` field). Rollout: the post editor's rail is done (fields, tags, cover,
  export) and the photo-detail pane (alt buffer, collection submenu, gallery toggle,
  copy link — the palette reaches the DIRTY FORM, never the network: persistence
  stays the explicit Save), AND the posts/photos list filters (status/gallery,
  collections & tags, date windows, sort, view, clear) — parity is now TOTAL on
  every configurable surface; what remains is exempt-or-already-there by ruling
  (settings' controls ARE palette toggles; secrets values stay out: masked+CAS;
  dashboard is nav+actions). Filter commands close over the page's own
  `buildUrl` — the URL is the ONE query-string truth the API reads, so a palette
  pick and a sidebar chip can never disagree; picking NAVIGATES under the
  still-open palette (keepOpen chains: status→tag→dates→sort in one ⌘K session,
  ✓ marks live between pages), and `Clear filters` exists only while something
  is on. **Focus is part of the contract**: navigation steals the caret (Kit
  follows focus to the new page), so the palette reclaims its input on every URL
  change while mounted — a control center whose keys hit deaf ears is decoration.
  The recurring shapes are kit-ified (`command-kit.ts`: `editField`, `stateToggle`,
  `vocabSubmenu`) — extracted only after two pages proved the same forms; pages
  own WHAT a commit does, the kit fixes how every toggle/submenu/field BEHAVES
  (and `stateToggle`'s `keepOpen` is opt-in: a form toggle chains into save,
  a plain toggle closes like any row).
- Roving tabindex for list rows; every table action keyboard-reachable; visible
  `focus-visible` rings (house style); forms fully labeled (native focus/announce);
  `Ctrl+Enter` save/publish convention in the editor.

## 8. Security posture

- **Exposure (owner amendment, 2026-11-08):** the portal is **public** at
  `console.gofar.id` — TLS at the shared Traefik edge with the console middlewares
  (HSTS, `frameDeny`, nosniff, per-IP rate limit; INFRA Phase 3). The
  port-forward path **survives as documented break-glass, not the only door**.
  The API doctrine is untouched by the amendment: lumen/Meilisearch/Bao stay
  ClusterIP-only; every portal→API byte rides the same-origin relay.
  **HUMAN-GATE #10 (PLAN ledger): DNS flips only when the checklist verifies** —
  edge middlewares live, login throttle + argon2id in lumen, `tv`-revocation
  proven (logout kills outstanding tokens end-to-end), `Secure` cookie over TLS,
  Bao audit trail on. Strict CSP stays deferred honestly: the rail hues ride
  inline `style=` attributes by design (Tailwind can't scan dynamic utilities),
  so a tight `style-src` would break the wayfinding — CSP arrives with a
  custom-property hue refactor, not folklore.
- CSP default; cookie `SameSite=Strict` + `HttpOnly` (Kit's `Secure` default holds —
  prod is TLS-only by the checklist); no third-party requests, ever (fonts self-hosted).
- Bao path per `INFRA_ARCHITECTURE.md` §5.5: the AppRole lives with **lumen's** server
  identity (narrow policy: `read`/`update` on `kv/data/<app>/*`, no `sys/` list); CAS
  writes prevent lost updates; **Bao audit devices are the trail** — mellon adds no
  logging of values, and lumen must never log secret values (structured logs redact by
  key). The portal's own logs: operations, never payloads.
- Values never round-trip to git, never appear in mellon's SSR payloads, and are masked in
  the UI by default.
- **The auth-method seam (the passkey round, C1, 2026-11-25):** login methods
  normalize to **begin → finish → the ONE mint** — what varies is how the user proves
  who they are. `passkey` is the first implementation (WebAuthn: the private key NEVER
  leaves the authenticator — Bitwarden/iCloud/a key; lumen stores only the public half
  in `webauthn_credentials`); **oauth:github/google later adds a sibling method file,
  not a second mint**. The transport: `/admin/session/auth/methods` (the capability
  probe — the login load renders the passkey button only when it lists `passkey`;
  a probe failure keeps the password door), `webauthn/login/begin|finish` (PUBLIC —
  the mint happens inside finish), `webauthn/register/begin|finish` + roster/delete
  (authenticated setup; must-change users are 428-gated). Env: `LUMEN_WEBAUTHN_RP_ID`
  (the REGISTRABLE DOMAIN — `gofar.id`, not the console host: one shared lumen-admin
  serves every environment's mellon, and the registrable-domain rp-id lets console AND
  staging-console run the ceremony against the same credentials — identity is shared
  across envs by the role-split design; the recorded trade-off: a staging-registered
  passkey is offered on production too) and `LUMEN_WEBAUTHN_ORIGINS` (the
  comma-separated browser origins; default https:// + rp-id). Optional — unset = the
  feature is off and the methods endpoint omits it. The browser half:
  `#lib/webauthn.client.ts` (base64url ↔ ArrayBuffers + the two
  navigator.credentials ceremonies); the private key never leaves home. The ACTION
  transport is `#lib/action-post.ts`: `fetch('?/action')` answers a JSON envelope
  whose `data` is a **devalue STRING** — success decodes to `data`, `redirect()`
  yields the server's location (cookies already set), `fail()` throws the decoded
  payload. A plain-object fixture is a lie (the two-layer wire crashed the portal
  twice). Registering never bumps `token_version` — it changes what can AUTHENTICATE,
  not what the session may do; disable/revoke kills passkey sessions identically.
- **Session (JWT, 2026-11-08):** lumen mints an HS256 token (`sub/iat/exp/tv/jti`,
  12h TTL, **no refresh tokens** — re-login is the design; lumen §8). mellon carries
  exactly one `HttpOnly` cookie, sized from the server's `expiresIn`; the browser NEVER
  sees the token (login/logout are server-side actions — the client's session verbs
  throw). **End session is real**: `/logout` revokes first (lumen bumps `token_version`
  → every outstanding token dies, closing the "stolen 12h bearer outlives logout"
  window that pure statelessness accepts and a public console cannot), then clears the
  cookie best-effort. The signing key (`SESSION_JWT_SECRET`) lives only in Bao;
  credentials move to lumen's argon2id `users.passhash` — the portal holds no
  credential material in any era.

## 9. Infra footprint (when scaffolded)

- `vortex`: `applications/mellon/` (ESO-free base) + `overlays/{env}/mellon` +
  `apps/mellon-app.yaml`; ClusterIP service only; node-pool `edge` (worker-2) — single
  replica; budget row already reserved in `INFRA_ARCHITECTURE.md` §1
  (100m/192Mi → 300m/384Mi).
- Env via ExternalSecret from `kv/data/mellon/{env}` (its only value: `API_BASE` +
  session-secret material — _no_ Bao credentials here; those belong to lumen's seed).
- CI: earendil's GH Actions shape (build → `sha-<short>` → kustomize edit images).

## 10. Open questions

- Port-forward ergonomics vs a mesh-only exposure (decision record required; §2 keeps it
  parked).
- Shared-theme packaging (vendored copy vs extracted package) once mellon ships.
- Media picker in posts — blocked on lumen's upload-pipeline decision (deferred there).
- Whether `/secrets` edits should propose via PR-style diff-confirm (vs direct CAS PUT) —
  lean: direct save + CAS + history (Bao keeps the audit), no ceremony.

## 11. UI system — the look of the instrument

The brief: _"like any other CMS, but simple and modern."_ The resolution: earendil is an
editorial artifact; mellon is an **instrument**. Not its antithesis — the same maker's
tool, a different posture. Every rule below serves that sentence.

The redesigned visual layer — tokens, Rail E, the Vault surface, the mobile dock and
More sheet — is specified in [`DESIGN-PORTAL.md`](DESIGN-PORTAL.md). Where a rule below
predates the portal redesign, DESIGN-PORTAL wins.

### 11.1 The shell

```
┌─────────────────────────────────────────────────────┐
│ left nav      topbar (56px): search · ⓘ             │   one chrome mass —
│ 240px                                               │   no border between
│                                                     │   the chrome and the
│  content groups   content: tables/forms/editor      │   flat canvas; the
│                   (scrolls internally)              │   content sits ON it
│ collapse ⌄                                          │
└─────────────────────────────────────────────────────┘
        ⓘ = the account avatar (identity · settings · theme · sign out)
```

**The surface model (owner amendment 2026-12-03, flat content):** the chrome —
left nav + topbar — is ONE continuous `--chrome` mass; the shell never draws a line
inside itself (the nav's `border-r` and the topbar's `border-b` are gone). The
**content area is flat on the canvas**: `bg-background`, with **no margin, radius,
border, shadow or inset ring** — it stays flush to the nav, the topbar and every
viewport edge, and it REMAINS the scroll container (sticky children keep working).
This supersedes the 2026-11-16/17 GitLab box (`rounded-2xl` + `border-border` + the
12px ring): the redesign frames show flat content, not a card.

**Overlay anatomy (2026-11-28):** bottom sheets wear the shadcn Drawer look —
rounded top, a presentational grab handle, header → scroll body → sticky
footer; dismissal stays X/Esc/backdrop (no drag dependency). The task drawer
is a BOTTOM sheet below md and the right sheet above it (same content, `side`
follows a media query). Sheet borders are `border-border`: Tailwind v4's
default border color is `currentColor`, which had turned the right drawer's
edge near-white. Rail footers (clear + notes) own `order:999` — pane order
starts at 0, so an un-ordered footer ties with the first pane and lands
mid-rail.

**Topbar page context + in-page path crumb** (owner QA call 2026-12-03,
supersedes the empty-desktop-left-zone half of the 2026-11-17 call): the
desktop left zone carries the frames' exact trail — `Content / Photos`,
`Tasks / Family`, `Finance / Family`, `Vault`, `Dashboard`. Section slugs
appear only where a frame shows one (Content, Admin, Settings); the rail's
`Tools` and `Control plane` group labels are never topbar copy. The LEAD
segment carries the ink emphasis (the frames print `Content`, `Admin`,
`Settings`, `Tasks` in ink); the page segment carries `aria-current="page"`
even when it is muted (`Photos`, `Users`, `Profile`), and trailing
project/workspace context stays muted. It is context, never a second title: no
h1 is repeated, no request is added, and an absent label is omitted rather than
faked. Below `lg` the left zone stays the brand mark's home, and the ⌘K field
stays dead-center via the three-zone grid.

The same path is never shown twice. Finance has no in-page workspace crumb (the
topbar names it); Vault Browse, Values and Compare keep the topbar to `Vault`.
Values and Compare each render the in-page `app / env` picker, and every tab
href preserves the live `app`/`env` query, so Compare → Values → Compare keeps
its path. Browse keeps only its app filter.

Only SUB-pages carry an in-page parent hop, naming only the PARENT (the title
itself is the current crumb — showing it twice is noise): the post editor and
the photo detail (`← Photos`) put their **Back** control INLINE with the title
row. PARENT pages show none. The Secrets page's kv-path line
(`kv / <app> / <env> · v<cas>` — a record identifier, not wayfinding) stays a
muted micro-label above its title.

**The shipped rail is Rail E** (DESIGN-PORTAL §4.1/§6.7 for the full
contract): 56px collapsed, 240px expanded. Every door is an 8px-radius slot
with a 44px hit — a 44px square carrying a 19px icon in the collapsed rail, a
44px row carrying its Inter label when expanded. Group labels exist only in
expanded mode: 11px, uppercase, muted. The active state is the neutral active
wash with an ink icon — no destination hue stripe and no hue icon. The footer
carries exactly one row, `Collapse` / `Expand sidebar`, in the same slot
shape; collapsed doors keep their hover and focus-visible tooltips.

**Dropdowns are themed, not stock** (owner call 2026-11-16): a native `<select>`
renders the OS's own popup — off-theme by construction. The house `Select`
(trigger + fixed-anchored popover: the Combobox's viewport-fit grammar without
the search box — these are small fixed lists) replaced every native select: the
vault app picker, compare's four (app / env / from / to — long version labels
show whole in the list, truncated on the trigger). The keyboard contract
holds: arrows rove, Enter selects, Esc closes, focus returns to the trigger.
(The users-page ROLE field died with the RBAC spine — the grant is a
checkbox fieldset now, 2026-11-24.)

- **Left nav**: the Rail E groups — Home (unlabeled), Content (posts · photos · tags),
  Tools (tasks · finance), Control plane (vault) and Admin (users, users:manage
  scope-holders — the RBAC spine). Group
  labels are 11px uppercase muted Inter, expanded mode only (DESIGN-PORTAL
  §4.1/§6.7). At `lg+` a persistent rail (collapsible to icons); **below `lg` the strip
  is gone — the global dock's More slot opens the More sheet** (X/Esc/backdrop
  dismiss, closes on navigation; DESIGN-PORTAL §5.1-§5.2). The sheet carries
  navigation plus the Settings and Theme rows; identity and sign-out stay in the
  account menu (§11.1 top bar). The dock and its More sheet are the mobile navigation.
  **The rail's footer carries exactly one row: the collapse toggle** (owner call
  2026-11-16, current-GitLab grammar) — a labeled nav-row (`Collapse`) when
  expanded, icon + tooltip (`Expand sidebar`) when collapsed, same slot in both
  states; the brand owns the header row alone. Collapsed rail icons get CSS tooltips
  on hover AND focus-visible — `aria-label`s stay regardless (the a11y-trap lesson:
  nothing fades into an unfocusable blank).
- **Top bar**: a three-zone flow grid — left zone (brand mark below `lg`; the
  page-context trail at desktop, with in-page parent crumbs on sub-pages), the
  **⌘K affordance centered** (a
  VS Code/Raycast convention — the shell _advertises_ the keyboard-first promise
  rather than burying it; it reserves its space, never floats over content), and
  right: the **account avatar** (owner amendment 2026-11-16 — the identity dot left
  the sidebar footer, where it was `size-4`-small, for a proper `size-9` trigger).
  Clicking it opens the **account menu** (the identity-pill round, 2026-11-28):
  the identity header (avatar + display name + email/“Estate console”; scopes in
  a tooltip), with a right-aligned 40×20 mono **ADMIN** chip on that row only when
  the principal holds `users:manage` (scope-derived, never a role), ACCOUNT
  (Profile, Settings, Security), PREFERENCES (Appearance + the in-place
  `ThemeSegmented`, Light / Dark / System), and Sign out. Esc / click-outside
  close, focus returns to the trigger, every row a real button or link. On phones
  the trigger is the avatar alone; sm+ shows the display name and chevron.
- **Content area**: flat on the canvas (§11.1) — no box, no inset; forms constrained
  to their measure (max ~72ch), lists allowed the width.

### 11.2 Type & voice

| role                 | face               | where                                                                                                                                           |
| -------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| chrome, labels, body | **Inter**          | everywhere by default                                                                                                                           |
| **brand moments**    | **Fraunces**       | the `mellon;` wordmark, the login and setup headings — and nowhere else. The instrument is Inter; the author's voice belongs to the public site |
| anything data-like   | **JetBrains Mono** | slugs, dates, readTime, tags, secret keys/versions/values, shortcut hints                                                                       |

**Page-title scale (2026-12-03, the content-kit round):** the redesigned top-level
pages carry `text-2xl` (24px, Inter semibold) — Dashboard, Posts, Photos, Tags,
Tasks, Vault/Secrets, Configs, Compare, Users and Finance; the `.fig` and
`DESIGN-PORTAL` §3.2 are the source. Settings sub-pages and entity headers share the
same 24px; only the login/setup brand moment keeps `text-4xl`. The pre-redesign
`text-3xl` (30px) title is gone — Finance, its last survivor, moved to the Inter
page-title scale (20px phone / 24px desktop; Fraunces stays reserved for the
wordmark and login/setup headings). The action cluster sits on the title's
baseline on desktop; on mobile the
title and its primary verb share ONE row (top-aligned) — the verb never stacks
under the subtitle and never lands on the crumb row (the crumb is a separate line
above the title row).
**Mono is data, not voice** (2026-11-27, the second wave): values,
identifiers, dates, counts, keys/paths, statuses and shortcut hints ride
JetBrains Mono; descriptions, hints, empty states and dialog explanations
ride Inter (`text-xs`/12px, `leading-relaxed`). Uppercase + tracking is a
LABEL treatment (field labels, table headers, micro captions) — never a
sentence. The interactive chrome follows the same line: inputs, select
triggers, text buttons/chips and table body text are Inter; mono is reserved
for the data fields and identifiers above. This is the readability line the
instrument posture needed: the same density, less terminal cosplay.
Density: 13–14px base, table rows ≈40px, page gaps 20px, labels uppercase 10–12px.
**Form controls share one height scale** (2026-11-27): inputs and selects are
36–38px (`px-3 py-2 text-sm` with the matching field padding); the compact
`size="sm"` select belongs to TOOLBARS and inline table controls — form fields
always use the default height.
Date popovers size to their calendar (`w-auto`), never a fixed width with a
dead column. The instrument is
comfortable, not cozy: no 18px editor paragraphs pretending to be a novel.

Voice (owner call 2026-11-08): component copy is **normal** — buttons, labels, tags,
messages and empty states carry no decorative `;`. The semicolon lives only in the
**wordmark** (`mellon;`), same pen-word device as the public site's `gofar;`.

### 11.3 Color discipline — the wayfinding doctrine (owner amendment, 2026-11-08)

- **Whisper-indigo neutrals:** the whole surface scale is zinc shifted a hair
  toward indigo (`--background/--card/--muted/--border/--accent`), plus a
  dedicated `--chrome` for the shell (rail + topbar + sheets) — chrome recedes,
  content floats. Token NAMES remain the earendil contract; the VALUES are
  mellon's by owner decision (light/dark parity still mandatory, every pixel).
- **A hue cast, one hue one job:** `--brand` violet (primary verbs, focus,
  dashboard) · `--accent-blue` periwinkle (posts) · `--accent-teal`
  (photos / gallery-visible) · `--accent-amber` (legacy drafts / secrets vault) ·
  `--accent-slate` (settings — deliberately quiet). Cast members sit at equal
  chroma/lightness so the family reads as one voice set.
- **Where color may live:** nav icons (72% opacity at rest, full + `color-mix`
  wash when active), status tags, keys/chips pressed states, selection
  tints. **Where it may not:** body/label text wholesale, backgrounds en masse,
  tables striped by hue. `red` remains EXCLUSIVELY destructive.
  **Status doctrine split (2026-12-03):** the redesigned content tables use the
  content kit's `StatusBadge` — published/positive green dot, draft/attention
  amber dot, unpublished/neutral quiet ink on `--muted` — and that badge is the
  only place green is allowed. The dots use the shipped `--diff-add` and
  `--accent-amber`, not the design's unshipped `positive #166534` /
  `attention #AD4E08` cores (delta in `DESIGN-PORTAL.md` §3.1). The post editor
  now uses the same `StatusBadge` in its compose head and settings sections; the
  legacy `StatusPill` remains only on the dashboard's recent-posts widget (its
  published violet / draft amber / unpublished dashed-neutral voice) until that
  widget moves to the kit. Do not recolor one side without the other.
- **Global finish (2026-11-28):** `::selection` takes the brand at 30%,
  scrollbars are thin/neutral in every theme, and `color-scheme` follows the
  mode (native controls + browser UI). The users table carries the 40px row
  rhythm with hover and a right-aligned date; notification actions are product
  text, not mono keys.
- **The auth-panel exception:** the login/setup visual side is the one bold
  surface — a token-derived brand/accent aurora with a fixed dark scrim and
  white ink (the scrim is a contrast decision, not a theme value; it keeps the
  panel legible on every palette). All other chrome stays flat.
  Every other surface is flat.
- **The source pane obeys the same tokens (2026-11-20):** CodeMirror's
  `basicSetup` registers its DEFAULT syntax palette as a **fallback**, and that
  default is a light-theme one (`#219` link destinations and fence-language
  words, `#a11` strings) — invisible on the dark canvas, exactly the
  "washed-out `mermaid`" bug the owner reported. Mellon therefore registers its
  own `HighlightStyle` resolving from the same semantic vars: links carry the
  preview's underline (`--foreground`, the `--tw-prose-links` treatment); URL,
  fence language, link title and marks step down to `--muted-foreground`;
  inline code stays `--foreground`; headings go bold without the default
  underline; diff/invalid ride their existing tokens. Theming the editor's
  chrome without its syntax is half a theme.
- Anti-rules, as binding as the rules: **the radius scale is the shape
  contract** (v2, 2026-11-27 — the 2026-11 cast's full-round pill is
  retired, but shape still carries meaning): **8px** text buttons, inputs,
  selects and segmented TRACKS (`rounded-lg`); **6px** filter chips,
  segmented CELLS and inline action chips (`rounded-md`); **4px** tags
  (`rounded-sm`: statuses, priorities, keycaps); 8px surfaces (cards,
  menus, the topbar search field), up to 16px on the named furniture (the
  dock, sheets and drawers, dialogs, the auth shell). **Full radius is
  a meaning, not a default**: search fields (the tag
  vocabulary search), icon-only controls (bell, theme toggle, close X,
  clear/remove icons, hint), avatars, count badges, status/unread dots,
  color swatches and switch tracks — a shape-guard test enforces the exact
  signatures. The two TAB strips (diff Markdown/Metadata, task-drawer
  sections) keep the pre-Linear pill switcher — the owner's sanctioned
  exception (2026-11-27); MODE switches are one bordered segmented group
  with rectangular cells (no nested pill).
  Shadows **only** on overlays (palette,
  menus, sheets), and motion lives
  in overlays (150–200ms transforms/opacity — the drawer transitions) plus the
  **rails**: sidebars fold to the side with a 200ms width transition and curtain
  the content behind them (owner call 2026-11-08 — "smooth where it moves, still
  where it reads"); list rows may crossfade 140ms on filter change. Buttons get
  one micro-interaction: `active:scale`. Forms themselves never animate.
  Reduced-motion: everything instant. If a screen starts resembling a
  ThemeForest preview, it is wrong.

### 11.4 Per-view anatomy

- **The account surface (top bar)** — the identity PILL (avatar + username +
  chevron on sm+; avatar only below) opens a grouped icon menu: identity
  header (avatar, username, "Estate console"; scopes in a tooltip) with a
  right-aligned 40×20 9px mono **ADMIN** chip (`bg-muted`, muted ink) only
  when the principal holds `users:manage` — scope-derived, never an invented
  role — ACCOUNT (Profile, Settings, Security), PREFERENCES (Appearance, the
  in-place Theme segmented control: Light / Dark / System) and a
  danger-tinted Sign out. Later: Devices/OTP under Security — the structure
  has the slots; no fake plan/billing/switch-account rows. DropdownMenu keeps
  Esc, roving focus, typeahead and focus-return.

- **The auth gate (`/login`, `/setup`)** — the shared `AuthShell` (2026-11-28):
  one card on `--chrome`, **form RIGHT / visual LEFT**; below lg the visual is
  hidden and only a thin aurora strip rides the card's top edge. The visual
  (decorative, `aria-hidden`, NO API/data) is a token-hued aurora + grain +
  ASCII-glyph texture, a floating glass "console" postcard of INVENTED rows
  (`api_key`, `session_secret`, a sample task/draft), and the quote block.
  Level 3 motion: aurora drift (46s), glass bob (9s), glyph drift (72s), and
  desktop-only pointer parallax (±4–9px); transform/opacity only, frozen under
  `prefers-reduced-motion`. The form side carries the wordmark + theme toggle,
  the title/subtitle, and the page's form; login adds the password eye + the
  passkey `or` door, setup mirrors the same shell.

- **The widget home (`/`)** — the user's landing view and the app-center
  direction's first surface (owner call 2026-11-24, the widget rounds A→C).
  Card chrome (2026-11-28): 13–14px semibold sentence-case titles, a quiet
  `see all ›` link, 16px padding, a hover border; no uppercase micro-title.

  - **The coordinate canvas**: every widget carries
    `{ id, x, y, w, h, hidden }` on a 24-column canvas of fixed 44px
    rows — the Grafana classic schema. Left/width are canvas
    percentages with the gutter in the geometry (cell pitch =
    `(canvasWidth + 16px) / 24`, each widget one gap narrower —
    adjacent widgets keep exactly one 16px gap); top/height are px.
    The canvas grows with its deepest panel; **holes stay holes** — a
    pure engine (collision, vertical-gravity compaction, drop
    resolution) keeps the canvas sane without ever packing away a gap
    someone placed deliberately. Every committed mutation funnels
    through `compact`, which repairs stored overlaps first
    (`resolveOverlaps`) — a stale or hand-edited layout can never paint
    two cards on the same cells. Below `md` the canvas stacks, and the
    stacked entries are `height: auto` — the card hugs its rows instead
    of reserving the desktop span. Needs-you keeps a 24×4 default
    because the shared chrome leaves 158px of body at four rows (the
    3-row span gives 98) while its badge + three 44px rows need 148;
    with only two signals on desktop that reserves one row of slack —
    a deliberate LOW, never a reason to shrink the 44px touch rows.
  - **The plugin seam**: `src/lib/dashboard/widgets/registry.ts` is the
    ONLY thing the canvas/card/tray/store/persistence read. A `WidgetDef`
    is `{ id, title, description, href?, scope?, scopes?, defaultSpan,
minSpan, body }` — **adding a widget = one folder + one registry line**
    (the walkthrough lives in the omicron runbook, ch. 15). `id` is
    forever (it keys the persisted layout); `scope` gates the MOUNT —
    an unheld scope means the body never mounts and its calls never
    fire (lumen's truth over the browser's memory); `scopes` is the
    ANY-OF form for multi-scope apps (the tasks trio — one shared
    `widgetHeld` rule feeds the store seed, the canvas mount and the
    picker); spans are col = 1/24 canvas, row = 44px units.
  - **The body contract**: self-contained — fetches its own data
    through the relay client, renders its own loading/error/empty
    states, never touches the layout store; content that outgrows the
    card scrolls inside. Every body honors the optional `preview` prop —
    the widget's REAL structure with placeholder shapes, never a fetch
    (the Add-Widget panel mounts bodies in preview mode so the picker
    shows the shape at zero relay cost). The `/` server load dials
    **no** scoped API — that rule is what keeps a scope-less user's
    home a quiet empty state instead of a 403→500 cliff.
  - **The gestures**: drag = the card header (pointer machine, 4px
    click threshold — HTML5 DnD is retired; one gesture system); other
    widgets glide out of the way live via the resolved shadow layout;
    the blue placeholder marks the landing cell; Escape cancels.
    Resize = the right edge (width), the bottom edge (height), the
    corner (both) — the card floats pixel-continuously from its own
    pixel size, the preview clamps to the same bounds the commit
    enforces, the release applies + persists once. Keyboard parity:
    Alt+arrows nudge by whole cells, Shift+Alt+arrows resize.
  - **Placed-or-absent + the picker** (the Round D model, 2026-11-25):
    the canvas holds only placed widgets — the card's trash button
    DELETEs (no confirm; re-add restores the default span at a free
    slot, the old position is not kept), and the **Add widget** side
    panel lists the registry with STATIC previews (icon + description
    over skeleton bars — the real body never mounts there, so opening
    it fires zero relay calls), multi-select rows, and a one-action
    footer commit (selection order = placement order, each via
    `firstFit` — the first free slot, holes before growth). The tray
    retired.
  - **Persistence**: per-user (`mellon.dashboard.<username>`) behind a
    `DashboardLayoutStorage` seam — localStorage today, a server-side
    per-user table is the recorded second implementation (schema
    version 4 — no hidden flag; older layouts migrate chained, v3's
    unpinned entries deleting under the placed-or-absent model).

- **The tasks workspace (`/tasks`)** — the app-center's first real
  application (2026-11-27; served by this env's cms plane since the
  2026-11-29 app-plane ruling — its tables are in the env DB, while the
  shared bell stays on the admin plane). CLIENT-rendered through the relay
  (the layout gates auth; a 403 renders as a quiet panel naming the any-of
  scope trio, never a 500). The full-fidelity round (2026-12-03) replaced
  the stats cards, the projects sub-sidebar, the right filter rail and the
  project-grouped list with the frame anatomy:
  - **Header**: the shared `PageHeader`. Desktop titles the section
    ("Tasks"); below `md` the title is the active view (390 reads "My
    day"). The subtitle carries the live counts — `{scope} · N open · N
done today · the project is the privacy boundary` — and the retired
    stat cards live on there, in the band counts and in the list footer
    (`N open · N done today` / `showing N of M` + the scope). Lumen still
    computes the view/counts in the `X-Client-Timezone` zone the relay
    client sends.
  - **Projects rail**: a card on desktop (project rows with open/total +
    the caller's role, the admin settings door, `+ New` / `+ New
project`, the privacy-boundary footnote); below `lg` it is one
    horizontal chip strip. The project filter is the rail, not a select.
  - **Composer**: one inline add-task row (title + Add; project,
    priority, due and assignee pickers on desktop). A created task hands
    itself to the drawer, because My day can legitimately not carry the
    new row. The separate New task dialog is retired.
  - **Views and filters**: `My day / Upcoming / All` as underline tabs.
    The docked right rail is retired; desktop filters are one compact row
    (search, assignee, priority, status, sort, Clear), and below `lg` the
    same filter body rides the bottom sheet behind the toolbar's slider
    chip. Everything is client-side over the loaded view, and the
    assignee vocabulary is the people the loaded rows show — a member
    with no task in the view is deliberately absent.
  - **The list**: one due-date banded card (OVERDUE · TODAY · THIS WEEK ·
    LATER · NO DATE · COMPLETED) with collapsible header rows carrying
    their counts; a mixed-project view names each row's project. Each row
    keeps the checkbox toggle, priority badge, comment/checklist counts,
    due label and assignee, and its title opens the drawer. `DataTable`
    is deliberately not used here (DESIGN-PORTAL §14.3 gives Tasks its own
    grouped list).
  - **The drawer**: the existing right-side `Sheet` (a bottom sheet below
    `md`, where every section stacks instead of tabs). Details (inline
    title, explicit notes, auto-save priority/due/assignee, done, soft
    delete), checklist, comments (author/project-admin delete), activity,
    plus the save/delete footer. The projects' create-project dialog
    carries the name field and the frame copy; project settings carry
    rename / complete / soft delete, the member roster (role changes; the
    last admin is refused with lumen's 409 copy), invite-by-username and
    revoke. Pending invitations ride a banner at the top (accept/decline);
    the settings dialog can only show the invitation the session created
    — the wire has no pending-list read. The bell's click-through
    `/tasks?task=<id>` is observed on same-route navigations and cleared
    on close. Scope courtesy: affordances hidden without the matching
    scope; the drawer degrades read-only without `tasks:update`.
    Person labels are **display names** (the assignee picker, the roster and
    the invite search; selections still submit `userId`/the resolved
    username, never a label), and the project-invite field doubles as a
    people search: typing `@` opens a debounced dropdown of matching
    accounts (display name + `@username`; username/display-name prefixes and
    an exact email are the server's match keys).
- **Finance (`/finance`)** — the second app (M0 shell + M1 workspaces,
  2026-11-29). The rail shows it for ANY of the eleven `finance:*` scopes (the
  Tools group gates each row independently — Tasks and Finance never bleed),
  the route is `cms` in the dual-upstream table, and the server load gates on
  a finance scope + confirms the versioned API root (`/admin/finance/v1`) and
  loads the caller's workspaces + invite inbox through the same-origin relay.
  Missing scope = 403 during the load; an unmounted cms answers its honest
  status instead of a 500. **M1 UI**: a workspace switcher column (create
  form when the caller holds `finance:workspace.manage`), the selected
  workspace's roster with role badges, one-click promote/demote, remove and
  archive behind the house `Confirm`, invite-by-username with the `@`
  typeahead over the new people
  search, an invite banner for pending inbox rows (accept/decline), and
  workspace archive behind a confirm. The role/permission flags come from the
  workspace payload, never from cookie folklore; a 409 renders lumen's copy
  verbatim. **M2 UI**: a plan selector with an inline create form (schedule/
  recurrence/copy mode as segmented buttons, date inputs), period chips with
  Generate periods, a per-period budget table (planned income with its own
  versioned save; each line row saves independently with its own version;
  stale rows render the API's 409 copy), a merge-only Copy last period
  action, add-line chips for the categories not yet budgeted, and the
  plan-specific category manager (add/archive, recurring flag). Amounts are
  integer minor units in mono; the totals row shows allocated/unallocated.
  The finance surfaces landed through M3–M7 and now sit on the portal-native
  top-strip shell and tokens. **M4 UI**: an expenses/basket block — plan/account chips, a
  description and date, item rows with category chips, quantity, unit price and
  a computed total, Save basket, a recent list with plan/account/item counts,
  and delete behind the house Confirm. A one-item basket is the individual-expense path;
  replay is 200 and the list refreshes after each write. **M5 UI**: a
  commitments block under the plan budget — funded/expected progress,
  source-plan links with pause/resume, inline amount save and unlink behind
  Confirm, a create dialog (purpose, target workspace, target plan for plan
  funding, envelope/transfer, amount, cadence, dates, anonymous,
  auto-confirm, asset-and-currency-filtered source/target account pickers),
  and the selected period's contributions with Confirm/Skip and Load more
  over the keyset cursor. A workspace-contributions strip always shows the
  current month's expected vs actual and active-link count. Write controls
  follow `contributionWrite`; cross-workspace target options come from the
  caller's workspace memberships, and target-picker failures render inline.
  **M6 UI**: an analysis block under the budget/commitments — labelled
  Accrual and Cash cards (spent vs budget with an SVG bar, remaining,
  allocated/unallocated, planned savings, debt commitments; cash available,
  card/loan/debt due, cash-after-debt; earned vs member contributions),
  a savings funded row, category progress bars (budgeted rows first, top
  spend first; unbudgeted grouped last), pace, previous-period comparison, a
  derived loan schedule table (negative-amortization rows honest, 600-row
  cap flagged; a resolved payment caps at the outstanding balance and an
  overpaid loan pays 0 with an empty schedule), and the workspace rollup
  (current-month contributions, a workspace savings funded/expected/progress
  row, and per-plan spent/budget/unallocated). Current-month debt resolves
  only periods LIVE today: a future or ended plan keeps its rollup row but
  never leaks a debt line into this month's loan due. The block renders nothing and makes no
  request unless `permissions.analysisRead`; plan and workspace analyses fail
  independently, so one error never discards the other's successful result.
  Loading/error states are generation-guarded. **M7 UI**: the finance door is a
  top-strip shell — a header crumb and title, the workspace chip, plan/period
  selectors on Budget/Analysis, New plan/Add expense actions, and
  `FinanceTabs` (Overview/Budget/Expenses/Analysis/Accounts/Settings, `?view=`)
  under the header. Every view is permission-gated. **M10 UI**: Overview
  composes workspace analysis and workspace contributions; Budget holds
  plans/periods/budget allocations, sub-item allocations and commitments;
  Expenses is list-only (edit/delete); Analysis holds plan analysis; Settings
  holds the workspace card, roster/invites/archive; Accounts holds the
  accounts/ledger surface. Plan create/settings live
  in `PlanDialog`; expense create/edit lives in `ExpenseDialog` (desktop
  dialog, mobile bottom Sheet) opened by New expense or the header/FAB
  action. The workspace chip in the Finance header opens `WorkspaceSheet`
  (switch, Workspace settings, New workspace) at every width;
  `CreateWorkspaceSheet` performs creation inline — no route through Settings.
  Plan/period are separate; portal shape and mono money grammar hold. **M8 UI**:
  Finance views ride the same `FinanceTabs`, a horizontally scrollable top
  strip; the global mobile `MobileDock` is the only bottom navigation
  (DESIGN-PORTAL §5.1/§5.3). The old Finance-only bottom dock is gone: Settings
  is a Finance view inside the strip, the page-owned FAB carries Add expense
  when readable+writable, and the strip scrolls instead of squeezing the action.
  The finance header carries its view title at 20px on mobile and the 24px
  Inter page title on desktop (the Fraunces/30px exception is retired).
  Cards stack and the section reserves dock space. **M11 visuals:** Overview
  and Analysis use custom SVG rings and 4px bars (no chart library) — the
  plan budget ring with pace, cash-vs-debt, the plan funding target with
  milestone copy/dots, workspace savings and per-plan spend bars, and
  category spend bars. `ProgressRing`/`ProgressBar` animate stroke offset and
  width over 700ms and disable motion under `prefers-reduced-motion`. A
  module-scope finance revision epoch makes both surfaces refetch after every
  successful budget/sub-item/expense/account/contribution/plan mutation. A
  failed funding-overview read renders an explicit unavailable state (never a
  fabricated 0%), and per-analysis errors clear on a successful refetch.
  **M12 polish:** Expenses uses the reusable grouped `DataTable` (one table,
  collapsible Date/Category/Plan/Account groups, search/sort/partial-page
  marker and Load more even under an empty filter); accounts and ledger use
  dialogs plus rich cards; Budget uses stat cards, collapsible sub-items and
  one-click money saves; finance money fields use `MoneyInput` (text, no
  stepper); labels never expose wire enums; Generate periods is gone from
  Budget; the global mobile dock carries 9px labels and a separate page-owned
  FAB (DESIGN-PORTAL §5.1); ring values are centered with captions outside.
  M13 adds fixed table column widths (`colgroup` + `table-fixed`), clipped cells
  with titles, a 760px table floor, ghost auto-width money fields in Budget, and
  an auto-fit Accounts card grid. The Finance header's workspace chip opens
  WorkspaceSheet/CreateWorkspaceSheet; sub-items animate with a grid-rows panel;
  Plan settings refreshes the CURRENT plan instead of reselecting. M14 aligns the
  dock/FAB centers and reserves mobile content bottom space behind a bottom
  fade; the workspace sheet uses an inset visible border; stat cards scale instead
  of truncating; the Budget allocation table scrolls horizontally with a sticky
  category column; Expenses toolbar controls share h-9. M15 switches Budget
  allocations to mobile cards below 768px (category, amount, wrapping actions,
  animated sub-item panel) while desktop keeps the sticky table; the sub-item
  toggle is chevron-only with an accessible count. M16 removes allocation Save
  buttons: amounts auto-save on commit, each category/sub-item has one ellipsis
  menu (Add sub-item / Remove allocation, Remove sub-item), and the inline add
  form opens from that menu. M17 places the chevron beside the title, puts the
  total amount flush right, removes the desktop sticky/overflow split surface,
  adds `SectionHint` help to finance cards, labels negative unallocated as
  Over-allocated, removes the visible Expenses caption, and moves Add
  account/Record entry into the Accounts/Ledger tab header. Free-text expense items
  are allowed even when the category has period allocations; supplied
  sub-items stay strict. **M3 UI**: the accounts/ledger surface (now the
  Accounts view) — asset and
  liability columns (liabilities rendered as owed), account create with
  conditional card/loan fields, an income/transfer/debt-payment recorder
  with account chips and a date, and the recent signed ledger. Account setup
  is hidden without workspace.admin + manage; recording is hidden without
  `finance:expense.write`. Liability balances are shown as positive “owed”
  values while the wire remains signed.
- **The notifications bell** (topbar): the count is the layout load's
  fail-soft read (0 on an outage — never a 503); the panel is
  PULL-ON-OPEN (mounted per open, one `limit=20` read, no polling) with
  skeleton/empty/quiet-error+retry, plain-text titles, and bodies through
  `#lib/notifications/render.ts` — the CLIENT gate of the two-gate rule
  (DOMPurify to lumen's exact inline allowlist; scripts/images/iframes/
  handlers/external and protocol-relative links stripped). A row click
  marks read (only when unread, best-effort) and navigates only to a
  SAME-ORIGIN `payload.url`; "mark all read" is optimistic. The SEND door
  is not part of the portal at all (app-to-app, one shared token).
- **Lists** (posts/photos/tags): table + status tags; row actions revealed on hover **and
  on row focus** — the AGENTS §10.5 lesson, restated for keyboards: _"no mouse-only
  affordance in the admin either."_ Filter/tool rows use the `Pill` chip language.
- **Post editor**: one compose head spans the content box — the in-page **Back**
  control, the inline title (the article's serif) and dek, the status badge, the
  `slug · N min · rev N` readout, and the wide action band (Sync, Wrap, Image,
  the Write/Split/Preview switch, Publish at tablet width). The source is
  CodeMirror left and the true-to-prod preview right from the 43rem split; both
  panes stay mounted and the switch collapses a track to 0fr, so selection,
  scroll and history survive the round trip. From `lg` a 336px **settings rail**
  (status + save/publish, preview excerpt, slug — auto from title until
  authored, date, tags as a search-and-create combobox over the vocabulary,
  media — cover preview + set/change/clear and insert-image via the shared
  ImagePicker, export block, timeline of created/published/updated) rides the
  content's right — Ghost's shape, not Notion's sprawl. The rail is headed
  **post** and its first section, **actions**, carries the verbs — quiet
  `save draft` (outlined; ⌘Enter/⌘S), the one violet verb the state machine
  allows (`publish` / `unpublish`), and a quiet `delete`. (Owner call
  2026-11-08: actions live with settings, like Ghost's publish box — but labeled
  as their own section; publish verbs are not "settings".) Below `lg` the same
  body is the **Post settings** sheet, opened by the head's kebab (the tablet
  frame) or the phone bar's settings control.
  The pane bars name the artifact (`<slug>.md · Markdown · N words`,
  `preview · gofar.id · N min read`); the preview reads as the article — date
  eyebrow, headline, dek and tags above the compiled body, never a duplicate
  title. The **source pane renders the artifact in the article's own colors**:
  links wear the preview's underline, fence-language words and destinations step
  down to `--muted-foreground`, marks stay quiet (§11.3 token palette) — you
  edit what publishes, down to the contrast.
  `/posts/new` opens the editor directly — no intermediate form. Below 43rem the
  **56px compose bar** carries `[write] [preview]` tabs (roving tabindex), the
  word count, settings and the state machine's primary verb; while the body is
  being edited the 52px formatting toolbar replaces it above the OS keyboard
  (bold, italic, H2, list, quote, link sheet, image). The OS keyboard is never
  drawn. The tablet keeps the head's Publish + kebab and hides the pane switch;
  Sync/Wrap/Image sit in the head band (labels from 55rem, icon-only at tablet)
  and the persisted Sync toggle keeps the source-line mapping honest.
  **The whole rail is palette-reachable** (control-center parity, §7): title/subtitle/
  date as `✎` edit buffers, slug only pre-creation, tags as a live toggle submenu with
  eager create, cover as the upload-then-set / pick-as-cover task, export as three
  plain commands. Every one writes through the rail's own setter — the palette is the
  keyboard for the same state, never a second copy. The read-only TIMELINE stays out
  by design: there is nothing to change.
  **Mark cues + synced scroll (owner round 2026-11-21):** the source pane's
  markdown PUNCTUATION is chrome (it never publishes) and carries a
  per-component color — headings brand, quotes amber (+ a left border
  mirroring the preview's blockquote), code green (+ the fence's faint
  fill), bold rose, italic cyan, strike red, lists blue, tables orange,
  links/images indigo, escapes deliberately muted (the "not a component"
  signal). Colors live in the `--cue-*` token layer (light + dark) — the
  theming seam: a future theme re-points the tokens, the plugin never
  hardcodes. Viewport-scoped incremental decorations over the lezer tree
  (node + parent keyed — `**` ≠ `*` by parentage); content undecorated =
  not WYSIWYG. **Synced scrolling**: the pipelines stamp every top-level
  block with `data-source-lines` (mellon + earendil parity — inert on the
  blog); the editor's fold maps to the preview's offset through the
  anchors (binary search + interpolation inside a block's range; hidden
  mermaid fences donate their box's geometry) — two-way, rAF-throttled,
  suppression-latched, the **Sync** toggle in the compose head's action band
  (persisted `mellon.syncscroll`, default ON).
  **Autosave + the save-confirm gate (owner round 2026-11-21):** every draft
  mutation feeds a **pending-edit buffer** through the `PostEditStore` port
  (`pending-edit.ts` — localStorage today, a future lumen working-copy by
  constructor swap; the payload `{ draft, baseRev }` IS the proposed wire
  shape). The buffer never touches the network — explicit save stays the
  only server path — and never lags live typing more than
  `EDITOR_AUTOSAVE_SECONDS` (idle debounce AND max-staleness in one number;
  vault-fed, `kv/mellon/shared`, default 60). On mount, a buffer that
  differs from the clean editor banners "Recovered unsaved changes" —
  Review (the diff page) / Restore / Discard. Every save/publish verb with
  pending changes (compose bar, head, rail, ⌘S/⌘Enter, palette) first opens
  the save-confirm dialog: changed attribute NAMES plus the body pointer;
  `Check diff` walks to `/posts/[slug]/diff`, the verb proceeds. A 409
  conflict message carries the same `review diff` door.
- **Photos (the darkroom)**: presented as a working library, not a moodboard.
  Two views — tiles (the default; phones only ever see tiles) and a sortable
  table (`photo · alt · collection · gallery · size · created`, headers linking
  `?sort=&dir=` through the API). One compact filter row under the search
  (inline at `lg+`, the same controls in a bottom sheet below) carries the
  gallery axes, **Collection**, the **Created** date window, **Sort** and
  select-all, with the result count pinned at the row's end; sort and the date
  window pause while engine search owns the order. Every tile and row carries the same two
  controls: an **eye key** toggling the `gallery` flag (uploads default OFF —
  publishing to the blog's Gallery is a deliberate act; the public list serves
  only gallery=true photos, collection-agnostic), and a single-select
  **collection combobox** (eager create, "uncategorized" clears; picking a
  new collection REPLACES the old — the 2026-11-17 fix: the multi-mode
  append left the old name at `next[0]`, so the PATCH silently re-sent it).
  A **bulk
  bar** materializes only while a selection lives: set collection / in / out
  across N photos, optimistic with per-id overlays so the grid never reloads
  mid-cursor. Filters ride the URL like posts'; the vocabulary is admin-internal.
  The tile IMAGE and the table ALT cell are links to the photo's own page — the curation
  keys stay on top (absolute, later in DOM) so both doors coexist.
- **Photo detail** (`/photos/[id]`, owner calls 2026-11-08; frame-aligned 2026-12-03):
  the page header spans the content box — the `← Photos` parent hop INLINE with the
  title, the page verbs (Download, Copy link, Open image; Details below `lg`) at the
  right; the subtitle carries dimensions + created date only (the stored filename never
  renders). Below it, a body row. Left: a **`.photo-canvas` preview** — permanently dark
  inset (`#0b0b0f`, deliberately un-themed; a white photo must still read; lightbox
  backdrop, not a surface), the image **contained/letterboxed** in a scrollable viewport
  (never covered — the full frame and its watermark stay visible) with the frame's
  floating viewer toolbar (zoom out/percent/zoom in — the fitted box is SIZED to
  fit×zoom, layout not transform, centred while it fits and scroll-reachable to both
  edges once it overflows — Fit ↔ 1:1, copy link, open image). Right: the
  **hideable metadata pane** — the
  established curtain (356px ↔ `w-9` vertical-label strip, persisted; the collapsed
  label shows `· edit` while the form is dirty), and below `lg` the same snippet rides a
  **RailDrawer sheet** behind an Info key. The rail fills the body row: METADATA heading,
  ALT TEXT, COLLECTION, Public gallery, USED IN, the EXIF rows (Camera / Lens / Exposure
  / Taken — only the fields that survived lumen's allowlist), PUBLIC URL + copy, and the
  pinned Save/Delete band. The sheet UNMOUNTS when closed, so the draft form state
  lives in the PAGE — hiding the UI never hides the edits.
  Metadata is a **FORM WITH EXPLICIT SAVE** (owner correction: not auto-patched fields):
  an editable copy of `{alt, collection, gallery}` against a saved baseline; per-field
  dirty dots; `Save changes` (violet, disabled until dirty, **⌘S** like the editor)
  commits all three in one PATCH; success re-baselines + `saved` flash, failure KEEPS
  the edits (a save error never silently reverts you). Unsaved-guards lifted from the
  editor: `beforeunload` + `beforeNavigate` confirm.
  The pane also carries: **used in** — posts whose content embeds this src, loaded
  server-side WITH the photo (a delete warning that hydrates late is advice already
  acted upon), each linking into its post editor; the **public URL** row (the served
  `src`, copy-link) with the private key absent; and the pinned action band —
  `Save changes` + `Delete image` (danger-outline → red on hover). `Download` lives in
  the page header (blob save-as named from the alt text; open-in-tab as the honest
  cross-origin fallback).
  The pane is fully **⌘K-reachable** (kit-built, §7 parity): `Set alt text` seeded
  buffer, `Set collection` submenu (single-home: rows SET, `uncategorized` clears,
  `+ create` rides the local vocabulary), `Toggle gallery` with the live
  `in gallery`/`hidden` hint — all writing the DRAFT; the Save button arms dirty,
  nothing persists until ⌘S.
  Delete is **WARNED, NEVER BLOCKED** (owner ruling): the shared DeleteDialog —
  generalized to `{heading, description, confirmText, references?}`, one destructive
  grammar for posts and photos alike — names the consequence in plain words ("citing
  posts will show a broken picture"; "the file keeps being served until storage GC"),
  lists the referencing posts, and demands the PHOTO ID retyped. The mock keeps the
  bytes after the row dies: the Phase B GC-window, made tangible.
- **Secrets**: presented as what it is — a config file with version control. Masked mono
  values, reveal on press (never "show all values" as a resting state), **version history
  as a side sheet** (springs from the right, reusing the drawer motion), diff between
  versions, CAS-save. The masked-mono table is naturally beautiful in this palette; no
  decoration needed.
- **Command palette** (the §7 grammar, made visible): search row = `⌘` mark, an optional
  MODE PILL (icon + word — `› commands` `⌕ content` `# pages` `⌐ insert`, rendered as
  flex-centered Lucide SVGs at `leading-none`, brand-tinted mono micro-chip,
  aria-hidden because the input's own label speaks the mode), then the plain input,
  then the `esc` kbd. Results keep the hint column for state (toggles show
  `light/dark`/`on/off`, photos show dims, posts show status, tags show published
  counts). GROUP chips prefix each row only while MULTIPLE kinds share the plain
  list — a forced mode, a submenu, or the legend's own silence says what rows are.
  Submenu view: back row first (`← parent` · `esc` hint), children below in declared
  order — selection lands on the FIRST OPTION (back rows exit, so they never get the
  default highlight; task modes riding above a submenu have no back row and select
  from the top). The EDIT buffer mode has no list at all: the hint line IS the UI —
  live parse feedback for dates (`2026-11-09 — ⏎ saves`), commit state for text.
  Idle shows the legend footer (`› commands · ⌕ content · # pages`) — sigils
  documented, not folklore.
- **Empty states**: the `Watermark` ghost at 8–10% + one quiet sentence. Continuity, and
  the charm is free.
- **Settings**: max-width form, same voice; the section nav starts with **Profile**
  (display name + private email + read-only username/scopes; `/settings/profile`,
  2026-11-29). Then the appearance setting (owner call 2026-11-08: the theme became an
  ACTUAL setting — an **appearance** segment `[☀ light | ☾ dark | 🖥 system]` above the
  editor group, radiogroup semantics (System appears only when the theme ships both
  halves and follows `prefers-color-scheme`), writing through the ONE `setTheme()`
  (store + cookie + View Transition) that the account menu and the palette command
  share; three doors, zero forked logic — the segment itself is the shared
  `ThemeSegmented` component, 2026-11-16). The stale "theme follows the toggle in the top bar" footnote died with
  it — a control with documentation pretending to be a setting was the bug).
- **Login**: the brand moment — centered gate, the sanctioned aura radial behind
  it (§11.3), theme toggle reachable in the corner. Nothing else on the screen
  competes.

### 11.5 Acceptance test

Screenshot any mellon page beside gofar.id: it must read as **the same maker's tool** —
same zinc, same violet, same mono data, same restraint — while being unmistakably an
instrument, not an article. If either half fails, the page is not done.

## Information architecture (2026-11-11, owner)

The rail's groups are Home, Content (editorial), Tools (Tasks/Finance), **Control
plane** (Vault: Browse/Values/Compare; future GitOps features land here) and Admin
(Users, scope-gated and reactive). The account story moved
2026-11-16 (owner): the sidebar footer keeps ONLY the collapse toggle —
identity, Settings, theme and End session live in the top bar's account
avatar menu (§11.1); the mobile More sheet adds Settings and Theme rows for the
thumb (DESIGN-PORTAL §5.2). Sentence case across all rendered chrome
(one-word labels Title, mid-sentence wraps untouched); 'mellon' stays
lowercase — it is the mark, not a sentence. Password changes run through ONE
server flow (performPasswordChange: change → revoke → re-mint) behind two
doors: the wizard's forced mode and the Settings security card.

## Setup wizard surfaces (2026-11-11)

`/setup` is the portal's bootstrap door (owner naming: setup, not password):
register mode while lumen reports the estate unclaimed (TOFU, dies on first
claim), change mode for must_change arrivals (admin temps and resets) —
login and the layout's whoami probe route into it; the 428 lock is honored
server-side, never merely styled. `/admin/users` (the users:manage surface — creation's scope picker, the
per-user scope editor, and the PORTAL-MANAGED scope catalog) mints users,
re-issues temps and grants scopes; the one-time reveal is exactly that —
once.
Doctrine intact: the portal holds no credentials and decides nothing — every
rule the wizard renders is lumen's.

## 20. Editor live preview (M18)

The post editor gains an optional Obsidian-style Live mode selected in
Settings -> Editor (cookie `mellon_editor_mode`, default `source`). Source mode
keeps the original CodeMirror/Vim/preview/autosave path unchanged. Live mode is
an additive CodeMirror extension layer: inline headings/emphasis/links/lists/
tasks/quotes/rules, slash command menu, top-level block drag handles, GFM table
/image/task widgets, and paste/drop image upload. Decorations never mutate the
markdown source. `MarkdownEditor` is the reusable generic surface; `PostEditor`
is a host. KaTeX math is rendered in mellon preview and earendil. The editor
mode is not a post field and does not change published layout.

## 21. Editor live polish (M19)

Live mode renders fenced code in place: the opening fence line becomes a
language chip + copy action, the closing fence line becomes an empty line, and
the code lines stay document text (`fence-parse.ts`). Mermaid renders a diagram
card ABOVE the untouched fence, with an Edit action that focuses the fence (the
source stays visible until a successful render, so a failed Mermaid load never
leaves an empty box). Image widgets load eagerly and keep the image visible
while loading. Settings -> Editor adds `mellon_editor_center` (default on):
when the preview pane is hidden, the writing column is centered at a readable
max width.

Caret navigation is line-safe: an ordinary fence loses only its two fence lines
(the opening line becomes a language/copy header, the closing line becomes an
empty line)
and every code line stays editable text, so arrow keys and Vim j/k move one
source line at a time (the whole-block replace was reverted after the owner
reported 229 -> 231 -> 209 jumps). Mermaid renders as a card ABOVE the
untouched fence with an Edit action that focuses the source. Hidden inline
marks (emphasis, link destinations, task boxes, heading markers) are atomic
ranges, so the caret steps over them instead of parking inside invisible text.
Scroll sync is fractional in BOTH modes: the integer-anchor experiment was
reverted — steppier without being faster (owner report 2026-12-01). Tables
still render as one block widget (the next candidate for the line-safe
treatment); the preview pane keeps the fully rendered blocks.
