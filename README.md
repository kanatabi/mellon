# mellon

The private admin portal of the [`omicron`](https://github.com/kanatabi/omicron) workspace:
content management for [earendil](https://github.com/kanatabi/earendil) and basic env/secret
management for the cluster — one keyboard-first web app, talking only to
[lumen](https://github.com/kanatabi/lumen).

> _Speak, friend, and enter._ Public at `console.gofar.id` — TLS at the shared
> Traefik edge, sessions minted by lumen, go-live is HUMAN-GATE #10. `kubectl port-forward`
> remains break-glass.

Read [`DESIGN.md`](DESIGN.md) first — the doctrine section is
load-bearing (UI-only, no credentials, relay-forwards-never-decides). The visual
contract for the redesigned shell is [`DESIGN-PORTAL.md`](DESIGN-PORTAL.md):
tokens, Rail E, the combined Vault surface, the mobile dock and More sheet,
responsive behaviour and the visual QA gate. The working guide for agents is
[AGENTS.md](AGENTS.md).

The landing view (`/`) is the **widget home** — a per-user customizable
canvas (the Grafana custom-grid model). Adding a widget = one folder +
one registry line: the walkthrough is the omicron runbook's
[ch. 15](https://github.com/kanatabi/omicron/blob/main/runbook/15-portal-widgets.md),
the contract is [`DESIGN.md`](DESIGN.md) §11.4.

## Routes and shell

The command palette (<kbd>⌘K</kbd>) remains the **complete directory**: every
destination is searchable and scope-gated, even when the rail consolidates it.

- **Desktop rail (E):** Home; Content (Posts, Photos, Tags); Tools (Tasks,
  Finance); Control plane (Vault); Admin (Users, `users:manage`). Compose
  (`/posts/new`) is the plus under the wordmark and appears only with
  `content:manage`. Settings lives in the account menu (and the mobile More
  sheet), not the rail.
- **Vault:** one rail door at `/configs` with Browse / Values / Compare tabs.
  `/configs/vault` and `/configs/compare` stay valid direct routes and palette
  destinations.
- **Mobile:** one global mobile dock of up to five, scope-filtered doors (Home and
  More always; Posts, Finance, Tasks only when held) plus the page-owned FAB. More
  opens the More sheet (Photos, Tags, Vault, Users when held, Settings, Theme).
  Compose, the editor and the diff hide the dock.
- **Finance:** views ride a horizontally scrollable top strip (Overview, Budget,
  Expenses, Analysis, Accounts, Settings); the workspace chip in the header
  opens the workspace sheet. There is no Finance-only bottom bar.

The rail and palette both read one destination table
(`src/lib/destinations.ts`) and one scope gate. The palette is the complete
directory (including Configs and Compare); the rail is the scoped subset, and
the dock is the same scope-filtered subset of up to five doors (More always
present).

## When code lands

Mirror earendil's conventions: SvelteKit 3 + Svelte 5 runes + TS + Tailwind v4 +
`adapter-node`, Node 22, exact pins, gates in order:

```
npm run dev · npm run check · npm run lint · npm run test:unit · npm run build
```

**Real by default** (owner ruling 2026-11-09): the runtime has one data
source — lumen. **Dual upstreams** (lumen role split, 2026-11-13): the
cluster wires `ADMIN_URL` (control plane — sessions, users, TOFU, Bao) and
`CMS_URL` (this env's content lumen); which call goes where is one auditable
table in `src/lib/api/routing.ts`, and unknown paths refuse loudly. Legacy
`API_BASE` still feeds both planes (single-binary), and unset everywhere
falls back to `http://localhost:8080`;
`src/lib/api/fetch-adapter.ts` maps every `AdminApi` method 1:1 onto the
§8/§9 wire, the browser never sees lumen or the token, and the fixture
twin lives on ONLY in test scope (`api.test.ts` imports it directly — the
runtime graph never does). `PUBLIC_SITE_URL` is OPTIONAL and server-side only:
the public blog origin the share card composes an absolute post URL from; unset
(dev, or a console with no public site) means the share door stays closed, and a
URL the console cannot know is never invented. Start the backend first:
`cd ../lumen && make dev`
(portal login: `gofar` / `mellon-dev-password`, the dev placeholder).

Makefile included: `make help` lists the verbs — `make dev` (readyz-gated
real mode, `LUMEN=`/`PORT=` overridable, reuses a live server), `make live`
(the gated acceptance suite vs a running lumen: login, drafts-at-the-door,
CAS 409s, multipart upload, secrets relay, instant revocation),
check/lint/test/build.

Branch-per-milestone, PR-reviewed — never commit directly to `main`.

## Lock-file hygiene

The lock is a CI artifact: CI and the runtime image run **Node 22 → npm 10**, while a
local Node 26 machine ships npm 11 — and the two disagree on OPTIONAL PEERS (npm 10
resolves them into the tree as nested copies, npm 11 leaves them out). A lock regenerated
on npm 11 fails `npm ci` on Node 22. Regenerate lock changes with the CI's npm and verify
BEFORE pushing:

```
npx -y npm@10.9.2 install --package-lock-only
npx -y npm@10.9.2 ci --dry-run   # must exit 0 — this is the CI's resolution
```

And never read a gate's exit code through a pipe (`eslint … | tail; echo $?` reports
**tail's** status — four lint errors read as green). Run gates bare, or under
`set -o pipefail`.

## Credits

- Theme palettes: [AnuPpuccin](https://github.com/AnubisNekhet/AnuPpuccin) by
  [AnubisNekhet](https://github.com/AnubisNekhet) (GPL-3.0) — the generated
  color schemes in `src/routes/layout.css` are extracted from its stylesheets.
  If you like the palettes, [buy them a coffee](https://www.buymeacoffee.com/anubisnekhet).
