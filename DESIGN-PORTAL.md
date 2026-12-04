# Mellon portal design specification

- **Status:** living visual contract, promoted 2026-12-03 from the redesign draft
- **Audience:** humans and coding agents working in `mellon`
- **Visual source of truth:** `/home/fzr/omicron-mellon-portal.fig` (outside Git)
- **Reference exports:** `/home/fzr/tmp-jsx/design-refs/` (desktop, phone, tablet and
  cropped frames)

This document is the prose contract for the portal shell, navigation, mobile layout,
design tokens and visual quality. The `.fig` is the visual truth. [`DESIGN.md`](DESIGN.md)
remains the code, route and wire contract. Where they disagree, the `.fig` wins on
visuals, `DESIGN.md` wins on routes and wire copy, and this document wins on the redesign
decisions below.

The `.fig` is deliberately outside Git. Branches and commits never contain the design
file. The exported references are local QA artifacts too; do not commit them.

---

## 1. How to use this document

### 1.1 For a human

- Read sections 2-4 before reviewing a screen.
- Use the `.fig` pages and the exports as the visual reference.
- Review a screen at its stated viewport, not at an arbitrary browser size.
- Treat the "exceptions" in §10 as deliberate, not as missing work.

### 1.2 For an agent

- The `.fig` is the visual oracle. Export the relevant frame before changing code.
- Do not invent copy, data, routes or controls.
- Use the token names and component rules here, not a new local style.
- When a requirement is ambiguous, stop and report it. Do not fill the gap with a
  generic pattern.
- The design is platform-neutral. Do not add iOS-only or Android-only chrome.
- The app is a web app inside a browser. The status bar, home indicator and software
  keyboard in the mock are phone-frame chrome, not app UI. App screenshots never
  include a fake status bar, home indicator or software keyboard.
- QA fixtures are dev/test-only and never production data.

### 1.3 The design file

| Page           | Contents                                                                                                     |
| :------------- | :----------------------------------------------------------------------------------------------------------- |
| `Foundations`  | Colour, type, radius, spacing, surface, responsive cards, micro tier                                         |
| `Components`   | Actions, inputs, controls, rail, cards, mobile dock, sheet, compose bar, diff row                            |
| `Screens`      | Desktop 1440 screens across system, content, vault, tasks, finance, admin, flows, theming, palette, settings |
| `Mobile`       | 390×844 phone screens, 768×1024 tablet, 1024×768 shell                                                       |
| `Rail studies` | A pinned, B command-first, C surfaces, D page tabs, E conservative, expanded rail                            |
| `Archive`      | Superseded work; do not implement                                                                            |

Reference exports used for visual QA, all under `/home/fzr/tmp-jsx/design-refs/`:

- **Desktop:** `home-desktop.png`, `posts-desktop.png`, `post-detail-desktop.png`,
  `photos-desktop.png`, `tags-desktop.png`, `tasks-desktop.png`,
  `finance-overview-desktop.png`, `users-desktop.png`, `settings-profile-desktop.png`,
  `vault-browse-desktop.png`, `vault-values-desktop.png`, `vault-diff-desktop.png`,
  `palette-all-desktop.png`, `compose-desktop.png`, `shell-1024.png`.
- **Phone:** `home-phone.png`, `posts-phone.png`, `post-phone.png`, `tasks-phone.png`,
  `finance-phone.png`, `vault-values-phone.png`, `more-phone.png`,
  `compose-write-phone.png`.
- **Tablet:** `compose-tablet.png`.

`cropped/` holds the frames cropped for overlay work:
`home-phone.png`, `posts-phone.png`, `post-phone.png`, `tasks-phone.png`,
`finance-phone.png`, `vault-values-phone.png`, `more-phone.png`,
`compose-write-phone.png` and `compose-tablet.png`.

The working document must remain the same visual source. A code branch must not edit
the `.fig`.

### 1.4 Reference caveats

The `.fig` is the visual source, but some exported references predate final calls. The
written contract wins on labels, navigation and these known deltas:

- `vault-browse-desktop.png` labels the third Vault tab `Diff`; the owner label is
  **Compare**. The export file name `vault-diff-desktop.png` is historical too.
- `vault-values-phone.png` predates the global dock and the Vault tab strip; mobile now
  has both.
- Phone and desktop topbars in the exports differ from the shipped shell: the shipped
  desktop left zone renders the exports' page-context trail (`Content / Photos`,
  `Tasks / Family`, `Finance / Family`, `Vault`, `Dashboard`; owner QA call
  2026-12-03). The lead segment is ink; the page segment keeps `aria-current` even
  when muted. The rail group labels (`Tools`, `Control plane`) are not topbar copy.
  The mobile left zone carries the `m;` brand, and an export string with no real child
  label is illustrative only.
- The collapsed-rail export places Collapse above Users; the shipped rail pins Users
  above the footer and puts the collapse control in the footer.
- `content-photos-upload-desktop.png` names `JPEG, PNG, WebP or AVIF`; lumen decodes
  **JPEG or PNG only** (415 elsewhere, `lumen/DESIGN.md`), so the dialog and its file
  door say JPEG or PNG.

---

## 2. Product and design principles

Mellon is the private admin portal of the `omicron` estate. It is UI-only by doctrine:
the relay forwards, it never decides. It holds no secrets. It never serves the blog's
public content traffic. The design must make the estate legible without pretending to
own it.

The portal's design principles:

1. **The interface is a console, not a dashboard template.** Every screen has a job and
   a decision. Do not add a stat row, chart or feed because dashboards usually have one.
2. **Calm, dense, keyboard-first.** Dense information is fine; noise is not. Every mouse
   action has a keyboard path.
3. **One accent, used at the key moment.** The brand purple marks the action or state
   that matters. It is not a decorative wash.
4. **House shape, not a pill factory.** Use the radius scale deliberately. Inputs, cards,
   buttons and sheets have different jobs and therefore different shapes.
5. **One floating layer.** The mobile dock and the context FAB are the floating layer.
   Sheets lift above the page. Everything else sits flat.
6. **Platform-neutral.** The design is not an iOS mock and not a Material clone. It uses
   48dp-safe hit slop, labels, safe areas and its own typography.
7. **Real data only.** Sample content exists only in QA fixtures. QA fixtures are
   dev/test-only and never production data. Production values come from lumen.
8. **Relayed copy is verbatim.** Lumen's error copy is rendered as received. The design
   does not paraphrase the wire.
9. **No decoration without a job.** No glow, no gradient as identity, no decorative dot,
   no colored left stripe, no fake terminal, no stock illustration.
10. **The rail is not the whole sitemap.** The rail carries the daily doors. The command
    palette carries the long tail. Configs and Compare stay in the palette and inside
    Vault.

---

## 3. Design tokens

### 3.1 Colour

Light mode is the canonical design. Dark mode is a complete theme, not a filter.

| Token           | Value     | Use                                        |
| :-------------- | :-------- | :----------------------------------------- |
| `bg/canvas`     | `#F8F7FB` | Page ground                                |
| `bg/card`       | `#FFFFFF` | Cards, tables, sheets                      |
| `bg/chrome`     | `#F1EEF8` | Rail and chrome                            |
| `bg/subtle`     | `#EDEAF6` | Inputs, quiet fields, pills                |
| `bg/active`     | `#ECE8F4` | Active rail slot, selected state           |
| `border`        | `#DCD6E9` | Hairlines and card edges                   |
| `border/strong` | `#C9C2DD` | Strong separators                          |
| `ink`           | `#171521` | Primary text                               |
| `ink/2`         | `#6A6578` | Secondary text, metadata                   |
| `ink/3`         | `#A29CB8` | Rules, decorative marks; not reading text  |
| `accent`        | `#7C3AED` | Primary action and active brand state      |
| `accent/subtle` | `#F1EAFE` | Active dock/rail slot, quiet brand surface |
| `attention`     | `#AD4E08` | Warning text and debt values               |
| `positive`      | `#166534` | Success text on white and tinted rows      |
| `negative`      | `#B91C1C` | Destructive and deleted diff content       |

Secondary accents:

| Token          | Value     | Use                                                           |
| :------------- | :-------- | :------------------------------------------------------------ |
| `accent/blue`  | `#6366F1` | Posts                                                         |
| `accent/teal`  | `#0D9488` | Photos, gallery-visible                                       |
| `accent/amber` | `#D97706` | Drafts, secrets, overdue markers (shipped; see contrast debt) |
| `accent/slate` | `#64748B` | Settings, deliberately quiet                                  |

Rules:

- Do not use `ink/3` for reading text. `ink/2` is the intended secondary text token;
  the shipped metadata value is known contrast debt and must be darkened before it
  carries body-size reading text (see below).
- `attention` is not a fill for errors. It is a warning text/marker token. `negative` is
  for destructive actions and removed diff content.
- The recovery banner uses `accent/subtle` with a hairline and the primary Restore
  action. That double accent is a deliberate recovery state, not a default card.
- Status badges may use semantic tints and pills. Interactive chips use 8px corners.

**Token mapping and known deltas (shipped CSS, `src/routes/layout.css`):**

- Mapping: `bg/canvas` → `--background`, `bg/card` → `--card`, `bg/chrome` →
  `--chrome`, `bg/subtle` → `--muted`, `bg/active` → `--accent`, `border` →
  `--border`, `ink` → `--foreground`, `accent` → `--brand`, `accent/subtle` →
  `--accent-subtle`, `negative` → `--danger`/`--diff-del`.
- The core light values match the design table: `--background #f8f7fb`,
  `--card #ffffff`, `--muted #edeaf6`, `--accent #ece8f4`, `--border #dcd6e9`,
  `--chrome #f1eef8`, `--brand #7c3aed`, `--accent-blue #6366f1`,
  `--accent-teal #0d9488`, `--accent-amber #d97706`, `--accent-slate #64748b`.
- `ink/2` is the design value `#6A6578`. The shipped metadata token is
  `--muted-foreground: #6f6a80`. Write the shipped token in code; do not hardcode the
  design literal.
- **Known contrast debt:** `#6f6a80` on `bg/subtle` (`#edeaf6`) measures **4.37:1**,
  below the 4.5:1 normal-text floor. The design value `#6A6578` reaches 4.7:1. Until
  the shipped token is darkened, do not treat metadata as body-size reading text and
  do not claim 4.5:1 for it.
- **Second known contrast debt:** `accent/amber #D97706` is the shipped
  wayfinding/overdue hue. On the white card surface it measures **~3.19:1**, below
  the 4.5:1 normal-text floor; overdue labels and similar normal-size text use
  `text-accent-amber`. Do not claim amber text is compliant. Reserve it for large
  text, icons/markers, or darken the token.
- `attention #AD4E08` remains the design warning-text token. It is distinct from
  `accent/amber #D97706` and is not shipped as a CSS variable. `positive #166534` is
  a design intent for success text; the shipped CSS exposes `--diff-add #15803d` for
  diff content, not a general status token.
- **Status-badge delta (2026-12-03):** the content kit's `StatusBadge` maps
  published/positive to the shipped `--diff-add #15803d` and draft/attention to
  `--accent-amber #D97706`. The design cores (`positive #166534`,
  `attention #AD4E08`) are not shipped CSS variables, so the dot is the **nearest
  shipped hue, not byte-equal**. The pill surface is `bg/subtle` on desktop and
  tone-tinted below `lg` (the phone reference); its label stays ink until a
  compliant tone-text token ships, unlike the reference's tone-coloured label.
  The legacy editor/dashboard `StatusPill` keeps violet published until its
  slice moves to the kit (the split is recorded in `DESIGN.md` §11.3).

### 3.2 Type

| Role          | Family                 | Size / line | Weight |
| :------------ | :--------------------- | ----------: | -----: |
| Wordmark      | Fraunces               |     28 / 34 |    600 |
| Page title    | Inter                  |     24 / 34 |    600 |
| Section title | Inter                  |     14 / 20 |    600 |
| Body          | Inter                  |     13 / 18 |    400 |
| Body strong   | Inter                  |     13 / 18 |    500 |
| Label         | Inter                  |     12 / 16 |    500 |
| Caption       | Inter                  |     11 / 15 |    500 |
| Data          | JetBrains Mono         |     12 / 16 |    400 |
| Data strong   | JetBrains Mono         |     12 / 16 |    500 |
| Micro         | Inter / JetBrains Mono |    8-9 / 12 |    500 |

- The micro tier is documented in Foundations. It is for chips, diff labels, dock labels
  and status text only.
- Do not introduce SF, Roboto or another OS font. The custom trio is the brand.
- Do not set headings in monospace for effect.
- Do not use wide-tracked uppercase as a default decoration. Uppercase labels are
  reserved for real group labels and field labels.

### 3.3 Radius

| Radius | Use                                                       |
| -----: | :-------------------------------------------------------- |
|      4 | Small tags, badges                                        |
|      6 | Primary text buttons                                      |
|      8 | Secondary buttons, inputs, cards, tabs, chips, rail slots |
|     16 | Sheets, dock, large containers                            |
|    999 | Avatars, status dots, count badges only                   |

- The 16 is the maximum for a container. Do not use 20, 24 or 30 unless a documented
  exception exists.
- Do not make every control a pill. A pill is a badge or an avatar, not a default button.
- The desktop rail uses 8px slots. The mobile dock uses 16px, with a 10px active
  radius.
- The FAB uses 14px, not a circle, unless the design file explicitly says otherwise.

### 3.4 Spacing

Scale: 4, 8, 12, 16, 24, 32, 48.

- Mobile gutter: 16px.
- Desktop content gutter: 20px inside the content area, 24px in wider sections.
- Dock bottom inset: safe area plus 8px.
- Sheet padding: 16px mobile, 20-24px desktop.
- Table row height: 44-48px; mobile task rows 52px.
- Do not use an arbitrary spacing value when a scale value exists.

### 3.5 Elevation and motion

- One floating layer: the mobile dock and the context FAB.
- Sheets lift above the page with a scrim.
- Cards sit flat. Shadows are not a default decoration.
- Motion: 150-250ms for state changes; dock active pill 300ms ease-out. Respect
  `prefers-reduced-motion`.
- No perpetual pulses, floating loops or glow.

---

## 4. Desktop shell

### 4.1 Rail E: conservative rail

The chosen rail is **E · conservative**:

```
m;
+
Home
────────
Posts
Photos
Tags
────────
Tasks
Finance
────────
Vault
...
Users
```

- Width: 56px collapsed, 240px expanded.
- The rail is one fixed column. It is not a full sitemap.
- Compose is the purple plus under the wordmark. It opens `/posts/new`.
- Home is `/`.
- Posts, Photos and Tags are separate doors.
- Tasks and Finance are separate doors.
- Vault is one door. Configs, Values and Compare live inside it. The rail never shows
  separate Configs or Compare icons.
- Users is scope-gated and sits at the bottom. Settings lives in the account menu
  (and the mobile More sheet), not the rail.
- Group hairlines separate Content, Tools and Control plane.
- The plus sits 12px below the wordmark and 12px above Home.
- The active slot is a 44px square with the neutral `bg/active` wash and the icon in
  `ink`; no colored left stripe.
- The collapsed rail has tooltips. The expanded rail shows labels and group labels.
- The footer has the expand/collapse control. The collapsed state shows a
  panel-left-open icon; the expanded state shows panel-left-close and the word
  "Collapse".

Scope rules:

- Compose appears only with `content:manage`.
- Posts, Photos and Tags appear only with `content:manage`.
- Tasks appears with any of `tasks:create`, `tasks:update`, `tasks:manage`.
- Finance appears with any finance scope.
- Vault appears with `secrets:admin`.
- Users appears with `users:manage`.

The rail must never show an empty group. The palette remains the complete directory.

Implementation: `src/routes/(app)/app-sidebar.svelte` renders the rail from
`src/lib/destinations.ts`. That table is the ONE destination truth; the rail consumes
`visibleRailGroups` and the palette consumes `visibleDestinationGroups`.

### 4.2 Desktop active map

| Route                                            | Active rail door |
| :----------------------------------------------- | :--------------- |
| `/`                                              | Home             |
| `/posts`, `/posts/*`                             | Posts            |
| `/photos`, `/photos/*`                           | Photos           |
| `/tags`, `/tags/*`                               | Tags             |
| `/tasks`, `/tasks/*`                             | Tasks            |
| `/finance`, `/finance/*`                         | Finance          |
| `/configs`, `/configs/vault`, `/configs/compare` | Vault            |
| `/admin/users`, `/admin/users/*`                 | Users            |
| `/settings/*`, dialogs, palette, theming         | none             |

Compose is an action, never an active state. Settings is an account-menu (and
More-sheet) destination, never a rail slot. On a screen with no rail destination, the
rail is neutral.

### 4.3 Topbar and page grammar

- The topbar is global chrome: the desktop left zone carries the frames' page-context
  trail — `Content / Photos`, `Tasks / Family`, `Finance / Family`, `Vault`,
  `Dashboard`. Sections appear only where a frame shows one (Content, Admin,
  Settings); `Tools` and `Control plane` are rail group labels, never topbar copy.
  The LEAD segment is ink; the page segment carries `aria-current="page"` even when
  muted; trailing project/workspace context is muted. The mobile left zone carries
  the `m;` brand. The search field is centered on desktop; notifications and account
  sit on the right.
- The desktop search field is the palette door: 40px tall, 8px radius, a magnifier,
  the copy `Search or jump to…`, and the `⌘K` keycap. Content sits flat on the canvas
  (no card, border, shadow or inset margin) — the canvas runs to the viewport edge.
- No page-level tabs live in the topbar. The rejected D direction must not reappear.
- Breadcrumbs: the topbar carries the page context; sub-pages keep the in-page parent
  crumb, following the existing app pattern (`DESIGN.md` §11.1).
- Content screens use the page title, subtitle, filters and table. Do not add a dedicated
  Content surface tab row.
- 1024×768 uses the collapsed 56px rail, the topbar and the content. It is a small
  desktop, not a tablet layout.
- 1440×900 is the reference desktop.

### 4.4 Vault surface

- The rail's Vault door opens `/configs`.
- `/configs` is a surface with **Browse / Values / Compare** tabs.
- Browse is the existing Configs browse. Values is `/configs/vault`. Compare is
  `/configs/compare`.
- The labels are the owner's: the third tab is Compare, never Diff.
- Direct routes remain valid. `/configs/vault` and `/configs/compare` keep working.
- The palette keeps Configs, Vault and Compare as searchable destinations, even though
  the rail consolidates them.
- The rail's Vault is active on all three paths.
- Path copy is split so it is never shown twice: Browse, Values and Compare keep the
  topbar to `Vault`. Values and Compare both carry the in-page `app / env` crumb and
  pickers, and every tab preserves the live `app`/`env` query, so Compare → Values →
  Compare keeps its path. Browse keeps its app filter.
- The labels in the surface tabs use the same underline or segmented grammar as the rest
  of the app; they are not a new topbar switch.
- The tabs share ONE row with the page's right-hand controls (`VaultTabs`): Browse's
  filter and +App, Values' History/eye/env/Save, Compare's version pair/view switch/Show
  values. Nothing sits on a second toolbar row.

Implementation: `src/routes/(app)/configs/+layout.svelte` owns the shared path crumb;
`src/lib/components/vault/vault-tabs.svelte` owns the three real-link tabs and the page
actions slot.

### 4.5 Command palette

The palette is the complete directory. It is not a fallback for a missing rail.

- Every destination in the table appears in the palette, including Configs and Compare.
- Scope filtering still applies.
- New post is a palette action and is gated by `content:manage`.
- The palette remains the keyboard-first path to every route.

Implementation: `src/lib/destinations.ts` feeds `destinationCommands`; the rail and the
palette cannot disagree about what exists or who may see it.

---

## 5. Mobile shell

### 5.1 Global dock

The mobile shell has one global mobile dock of up to five doors:

```
Home   Posts   Finance   Tasks   More
```

- Five is the maximum, not a fixed set. Only the doors the principal can open render:
  Posts needs `content:manage`, Finance any finance scope, Tasks any of
  `tasks:create`/`tasks:update`/`tasks:manage`. Home and More always remain.
- The scope gate is the rail's gate: the dock takes the SAME filtered destination table
  (`visibleDestinationGroups` in `src/lib/destinations.ts`), never a second list. A
  scoped-out door is absent, never a dead slot that redirects or 403s.
- Fixed bottom, one floating layer, 16px radius.
- Visible slots 44px; 48px hit slop on Android. Labels are 9px.
- Active slot: a 44px square with a 10px radius in `accent/subtle`, icon and label in
  accent. The dock itself is 16px with the card surface, a hairline and a shadow.
- The dock hides on focus screens: Compose, Editor and Diff. The back control returns.
- The global dock replaces the Finance-only bottom tab bar. Finance views move to a top
  scrollable strip.
- The context FAB is a separate sibling, 52px with a 14px radius. The route owns the
  action; the dock only paints it.

Active map:

| Route                                                                     | Active slot |
| :------------------------------------------------------------------------ | :---------- |
| `/`                                                                       | Home        |
| `/posts`, `/posts/*`                                                      | Posts       |
| `/finance`, `/finance/*`                                                  | Finance     |
| `/tasks`, `/tasks/*`                                                      | Tasks       |
| `/photos`, `/tags`, `/configs`, `/configs/*`, `/admin/users`, `/settings` | More        |

On a route whose matching door is scoped out, no slot lights: the dock stays neutral
rather than inventing a hidden door.

`/photos` and `/tags` are content projections but live under More because the five-door
dock cannot hold every destination. The rail on desktop can show them separately.

Implementation: `src/lib/components/MobileDock.svelte` renders the dock;
`src/lib/mobile-dock.ts` is the route contract (active slot, hidden focus screens and
`visibleMobileDockSlots`, which maps the scope-filtered destination groups to doors);
`src/lib/dock-fab.svelte.ts` is the page-owned FAB seam; the `(app)` layout owns the
bottom reserve.

### 5.2 More sheet

The More slot opens the More sheet:

- Content: Photos, Tags.
- Control plane: Vault, one row. Configs and Compare live inside Vault and in the palette.
- Admin: Users, scope-gated.
- Settings and Theme.
- Sheet top radius 16px. No drag grabber because the sheet does not drag. X, Escape and
  backdrop close it.
- Rows and close control have at least 44px hit areas; the Settings and Theme rows
  are 56px.
- The sheet is a navigation surface, not a settings page.
- The sheet returns focus to the More slot when dismissed.

The More sheet is the mobile counterpart of the expanded rail. It is not the desktop
rail body reused as a full-height drawer.

Implemented in `src/lib/components/MobileMoreSheet.svelte` (branch
`feat/portal-redesign-mobile-more`, `d937214`), opened by the dock's More slot; the
branch lands on `feat/portal-redesign` with the integration merge.

### 5.3 Mobile topbar and Finance

- The mobile topbar's left zone carries the `m;` brand; the search icon,
  notifications and account sit on the right. Page context lives in the topbar on
  desktop, not below `lg`.
- The More slot owns navigation; there is no second hamburger navigation door on mobile.
- Finance has a horizontally scrollable top strip: Overview, Budget, Expenses, Analysis,
  Accounts, Settings.
- The workspace chip lives in the Finance header and opens the workspace sheet.
- The global dock stays at the bottom. There is no second Finance dock.

Implementation: `src/lib/components/finance/FinanceTabs.svelte` is the top strip;
`src/routes/(app)/finance/+page.svelte` owns the workspace chip and view routing.

### 5.4 Mobile compose and diff

- Compose is a focus screen. The dock is hidden.
- The title is inline and reads as text (a hairline underline on focus), not a card
  field. The subtitle/dek lives in the settings rail as a 36px field above the excerpt;
  the rail's media preview keeps the image's own aspect ratio (no cover crop).
- The preview header and body are one card: the header keeps a bottom hairline and the
  body's top corners stay square. The settings rail is a card on the page surface; the
  phone sheet is its equivalent.
- The typing state shows the formatting toolbar above the OS keyboard. The keyboard is
  owned by the OS; the app does not draw a fake keyboard.
- Markdown toolbar templates:
  - Bold `**bold text**` with `bold text` selected.
  - Italic `*italic text*`.
  - H2 `## `, list `- `, quote `> ` prefixes.
  - Link opens a small sheet with Link text and URL, inserting `[text](url)`.
  - Image opens the existing picker.
- The link sheet sits above the software keyboard.
- The publish confirm lists the changed metadata fields (Title, Subtitle, Tags, Cover) and
  points to the body diff.
- The recovered banner is one row: message + Review, Restore and Discard all at the
  40px primary visible height (Discard quiet); hit frames 44.
- Diff is a focus screen. The mobile body is unified: two line-number bars, one content
  column, − / + rows, tinted regions and gap bands. Desktop keeps the split table.

### 5.5 Mobile touch and shape

| Element                 | Visible | Hit            |
| :---------------------- | ------: | :------------- |
| Primary action          |      40 | 44             |
| Secondary action        |      40 | 44             |
| Tabs                    |      40 | 44             |
| Filter chips / env tabs |      36 | 44             |
| Topbar icon             |      44 | 44             |
| Dock slot               |      44 | 44 + 48dp slop |
| FAB                     |      52 | 52             |
| Sheet row               |   44-56 | 44-56          |
| Avatar                  |   28-44 | circle         |

- 48dp Android hit slop is an implementation requirement around 44px hit frames.
- No horizontal scroll. Tables stack into rows or cards.
- Safe areas: top and bottom insets; the dock sits above the bottom inset.
- Status bars, gesture pills and keyboards in the mock are phone-frame chrome. Do not
  implement them in the app.

---

## 6. Components

### 6.1 Buttons

| Variant   | Shape                                           | Use                                |
| :-------- | :---------------------------------------------- | :--------------------------------- |
| Primary   | 40 high, 6 radius, accent/ink                   | Compose Publish, Save, Add, Insert |
| Secondary | 40 high, 8 radius, card/white                   | Review, Cancel, Share              |
| Quiet     | 36-40 high, 8 radius, surface + border          | Secondary navigation actions       |
| Danger    | 40 high, 8 radius, danger border/text           | Delete, Unpublish                  |
| Icon      | 44 hit, 8 radius on mobile; desktop icon target | Topbar, toolbar                    |
| Link/Text | No surface, 44 hit                              | Discard, Add account               |

- No pill buttons.
- No shadow by default.
- Hover, focus-visible, pressed, disabled and loading states are required.
- Icon-only controls always have an accessible name and a tooltip on desktop.
- Button labels never wrap; use a compact label rather than a second line.
- Mobile sizes are opt-in at the call site (`size="mobile"`, `"mobile-chip"`,
  `"mobile-icon"`), never a global restyle; at 1024+ the desktop box holds.

### 6.2 Tabs and segments

- Underline tabs for page sections (Finance, Vault).
- Segmented control for small local switches (Write/Preview, Diff view).
- Track 40-48px; tabs 36-40px visible; 44px hit.
- Active state is ink text plus shape, not accent alone.
- No topbar segmented control.

### 6.3 Chips and badges

- Interactive filter chips: 36px visible, 8px radius, 44px hit.
- Status badges: small pill with a dot or label, 18-22px; not a button. Desktop
  keeps the neutral `bg/subtle` surface; below `lg` the pill surface carries the
  tone (the phone reference). The label stays ink; the dot marks the state.
  `unpublished`/`neutral` may use the quiet ink. The users table's dot+label state
  is the same primitive's `plain` variant, not a second badge.
- Pin chips: quiet surface, 8px radius.
- Do not put a decorative dot in a badge. The dot marks a real state.

### 6.4 Inputs and cards

- Inputs 44px, 8px radius, `bg/subtle`, border on focus.
- Cards 8px radius, `bg/card`, 1px border.
- Tables 8px radius; header 44px; rows 44-48px.
- Empty, loading and error states are explicit. Empty says why and what to do. Loading
  names what is loading. Error says what failed and what to do next.

### 6.5 Sheets

- Bottom sheet, 16px top radius, solid card, scrim.
- No grabber unless the sheet actually drags.
- X, Escape and backdrop close.
- Focus returns to the trigger.
- 44px close; every row has at least a 44px hit area.

### 6.6 Dock, compose bar, toolbar, diff

- Dock: 16px radius, 44px slots, 9px labels, 10px active radius, 52px FAB with 14px
  radius.
- Compose bar: 56px; Write/Preview 40px; word count; settings; primary action.
- Formatting toolbar: 52px; 44px buttons; markdown templates only.
- Diff row: two line-number bars, marker, one content column; tinted del/add rows; no
  side-by-side on mobile.

### 6.7 Rail

- 56 collapsed, 240 expanded.
- 8px slots, 19px icons, 44px hit.
- Active slot is the neutral active wash; no colored stripe.
- Group labels only in expanded mode.
- Hover/focus tooltips in collapsed mode.
- Expand/collapse control at the bottom.

---

## 7. Content and copy

- No em dashes in UI copy. The only exception is relayed lumen copy, for example
  `pinned at v13 — unpin first`.
- No en dashes as a substitute. Use a middle dot, comma, colon or sentence break.
- No buzzwords: no seamless, robust, powerful, effortless, unlock, leverage, elevate,
  revolutionise, cutting-edge, world-class, next-generation, game-changer, empower,
  supercharge.
- Lumen error copy is verbatim. Do not "improve" it.
- Dates: `29 Nov 2026` or `Nov 29, 2026` per the screen's existing grammar. Do not mix
  formats in one view.
- Numbers: Indonesian finance values use dot grouping (`10.250.000`). Durations use
  `4 min`.
- Placeholders: `absent`, `No date`, `Not published`, `Paste a URL`. No fake user names
  or fake content in production.
- Attribution: `BY J. R. R. TOLKIEN`.
- Uppercase is for group labels and field labels; not for emphasis.
- The recovered banner copy: `Recovered unsaved changes from 14:02.` Actions: Review,
  Restore, Discard.
- The empty diff shows `Nothing pending`, then `The editor is clean. No changes to
review.`, and `Back to editor`.

The owner's copy audit lives outside Git at
`/home/fzr/Projects/omicron/mellon/anti-slop/audit-001-2026-12-02.md`; this document
states the rules, the audit records the pass.

---

## 8. Accessibility

- Every interactive element has a keyboard path and a visible focus ring.
- No hover-only affordance.
- Icon-only controls have an accessible name. Collapsed rail items keep tooltips and
  `aria-label`.
- Touch targets: 44px minimum in the mock, 48dp Android slop in production.
- Contrast: normal text 4.5:1; large text 3:1; non-text 3:1. `ink/3` is not reading
  text. The shipped metadata token `--muted-foreground #6f6a80` on `bg/subtle` is
  **4.37:1** — known contrast debt (design `ink/2 #6A6578` is 4.7:1). The shipped
  `accent/amber #D97706` on the white card is **~3.19:1**; overdue labels use it at
  normal size — second known contrast debt. Do not claim 4.5:1 for either metadata
  or amber text until the tokens are darkened.
- Active state is never colour alone: shape, weight or underline accompanies it.
- Sheets trap focus, close on Escape, restore focus.
- `prefers-reduced-motion` disables the dock slide and other non-essential motion.
- Tables have header semantics; diff rows expose additions/deletions in text, not colour
  alone.
- Do not use `aria-label` to hide a visible label; the visible label is the name.

---

## 9. Responsive behaviour

| Viewport | Shell                                                                               |
| :------- | :---------------------------------------------------------------------------------- |
| 390×844  | Global dock, More sheet, 16px gutters, stacked tables, focus screens hide the dock  |
| 768×1024 | Tablet: rail or sheet according to the shell; compose split editor; no dock clipped |
| 1024×768 | Collapsed 56px rail, topbar, content; desktop controls                              |
| 1440×900 | Reference desktop: 56px rail expanded to 240 on demand, 1440 content                |

- No horizontal scroll at any width.
- Tables become stacked rows or cards below desktop.
- The rail becomes the mobile dock plus More sheet; the mobile More is the expanded
  rail's mobile counterpart.
- The desktop page tabs D are rejected. Do not add a Content tab row.
- The 768 tablet compose has two panes; the 1024 shell has the rail and the 2×2 dashboard.

---

## 10. Visual QA contract

Every screen is reviewed at its design viewport:

- 390×844 phone.
- 768×1024 tablet.
- 1024×768 small desktop.
- 1440×900 desktop.

The gate:

- Same type, spacing, radii, colours, borders, labels and active states.
- Side-by-side screenshot and overlay diff against the `.fig` export.
- One-pixel tolerance for layout; exact tokens and colours.
- No unexplained movement, clipping, overlap or horizontal scroll.
- Light and dark themes.
- Keyboard-only path and focus states.
- Real data in production; a dev/test fixture may be used for visual QA.

Deliberate exceptions:

1. **OS chrome.** App screenshots never include a fake status bar, home indicator or
   software keyboard. The 9:30 status bar, 108×4 gesture pill and software keyboard in
   the mock are phone-frame chrome. The app does not draw them.
2. **Real data.** The mock's post titles, counts and dates are sample data. Production
   uses lumen data. QA fixtures are dev/test-only and never production data; a fixture
   matching the mock is allowed only in a dev/test build.
3. **Browser chrome.** Toolbars and device frames are outside the app.

If a screen cannot meet the design without violating these exceptions, report the
conflict. Do not silently invent a workaround.

---

## 11. Decisions and rejected directions

| Decision                    | Result                                                                                                   |
| :-------------------------- | :------------------------------------------------------------------------------------------------------- |
| Rail direction              | **E · conservative rail**                                                                                |
| A · pinned launcher         | Rejected                                                                                                 |
| B · command-first           | Rejected as the primary rail                                                                             |
| C · surfaces                | Rejected as the final rail                                                                               |
| D · page tabs               | Rejected; no page-level Content tabs                                                                     |
| Vault                       | Combined: Browse / Values / Compare under one door                                                       |
| Configs / Compare           | Palette and Vault internals; no rail slots                                                               |
| Mobile dock                 | Global scope-filtered dock (up to five doors) with labels; More sheet; Finance views move to a top strip |
| Shape                       | Desktop house language: 6 / 8 / 16; no pill factory                                                      |
| Touch                       | 40 visible primary, 36 chips, 44 hit, 48dp Android slop                                                  |
| Platform                    | Neutral: labels, safe areas, no fake OS chrome                                                           |
| Plus                        | 12px below the wordmark and above Home                                                                   |
| Recovered banner            | One row; all 40 visible (Discard quiet); 44 hit                                                          |
| Status / gesture / keyboard | Mock chrome only; not app code                                                                           |

Known limits in the current `.fig`:

- The 1440 screens show the collapsed rail; a full expanded-screen reflow is not applied
  to every table. The expanded state is a control plus the 240px specimen.
- Dark-theme and Settings screens keep a neutral rail.
- Status badges remain pills; they are labels, not controls.
- The desktop Content and Finance screens carry pre-existing muted-text contrast
  warnings; the rail adds none.
- The mock's literal data is not production data.

---

## 12. Relationship to the existing code contract

[`DESIGN.md`](DESIGN.md) remains authoritative for:

- §2 doctrine: UI-only relay, no secrets, no content traffic.
- §6 route table and the secrets control plane.
- §8 and §9 wire contracts.
- §11 shell anatomy where it does not conflict with this document.

This document is authoritative for:

- The E rail and its active/scope rules.
- The combined Vault surface.
- The global mobile dock, More sheet and Finance top strip.
- The final tokens, shape, touch and platform-neutral rules.
- The visual QA contract.

Promotion (2026-12-03): this specification lives in the repo as `DESIGN-PORTAL.md` and
is linked from `DESIGN.md`, `AGENTS.md` and `README.md`. It does not replace the code,
route or wire contract, and it does not delete the doctrine.

---

## 13. Agent checklist before opening a PR

- [ ] The screen matches the `.fig` at its viewport.
- [ ] Tokens, radii, spacing and type are from this document.
- [ ] Rail E or mobile dock anatomy is exact.
- [ ] Vault is one door; Configs and Compare are internal/palette.
- [ ] 44px hit areas; 48dp Android slop where touch.
- [ ] No horizontal scroll, no clipping, no overlap.
- [ ] Keyboard path, focus ring and accessible names.
- [ ] No em dashes outside the relayed lumen copy.
- [ ] No invented data, fake controls, decorative dots, glows or pills.
- [ ] No fake OS chrome in screenshots; QA fixtures are dev/test-only.
- [ ] The design file and the code contract are not silently changed.
- [ ] Tests and the visual QA gate pass.

---

## 14. Full-matrix round (approved 2026-12-03)

The shell round is complete at `feat/portal-redesign` `3e32904`. This round covers
every remaining frame in the `.fig`.

### 14.1 Scope

- Desktop 1440×900 and 1024×768.
- Tablet 768×1024.
- Mobile 390×844.
- Content desks, compose, diff, settings, flows, palette, theming, login/error/states.
- Editor behavior changes where the design requires them.
- No backend/API/schema/lumen changes; real data only; QA fixtures dev-only.

### 14.2 Screen inventory

Desktop `Screens` page:

| Section            | Frames                                                                                                                                                                              |
| :----------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 System & shell  | Home, Login, Login light, Error · Not found, States · lists, User menu, Snackbars                                                                                                   |
| 02 Content         | Posts, Post detail, Compose Editor, Tags, Photos, Photos table, Photo detail, Photos upload, Compose tags, Compose published, Posts share, Posts diff markdown, Posts diff metadata |
| 03 Vault           | Browse, Values, Diff, Values editing                                                                                                                                                |
| 04 Tasks           | Tasks, Tasks all, Tasks detail, project settings, new project                                                                                                                       |
| 05 Finance         | Overview, Budget, Expenses, Analysis, Accounts, Settings, plans, contributions, workspace menu, new workspace and dialogs                                                           |
| 06 Admin           | Users, Users manage, new user, temp password                                                                                                                                        |
| 07 Flows           | Dialogs, Notifications                                                                                                                                                              |
| 09 Theming         | Home light/dark, Finance light/dark                                                                                                                                                 |
| 10 Command palette | Commands, content, pages, all                                                                                                                                                       |
| 11 Settings        | Profile, Appearance, Editor, Security, Scopes, Theme editor                                                                                                                         |

Mobile `Mobile` page:

Home, More, Login, Finance, Settings, Profile, Compose A write/keyboard, Compose B
write/keyboard, Compose preview/settings/publish confirm/recovered/link sheet, Diff
inline/metadata/conflict/empty, Posts, Post, Finance accounts, Tasks, Task detail,
Vault Values, Compose tablet, 1024 shell.

Keyboard, status bar and gesture bar are mock chrome. The app never draws them.

### 14.3 Shared content kit

Freeze the API before page branches:

- `PageHeader`
- `StatusBadge`
- `DataTable`
- `EmptyState`
- `LoadingState`
- `ErrorState`
- `SectionCard`

`ContentToolbar` and `FilterChips` were named here in the planning round but never
shipped: each desk owns its toolbar and filter row (Posts, Tags, Photos). They stay out
of the kit until a shared API earns two consumers; no page imports them.

Pages consume these; only the kit branches edit `src/lib/components/content/**`.

The table kit is frozen as follows (`data-table.svelte`):

- Two header grammars. The default is the 44px 12px sentence-case band on the
  card surface; a `sortable` column plus the table's `onSort` renders a sort
  button with a 44px hit frame and `aria-sort` (`sortKey`, `sortDir`). Posts,
  Users and Tags use this as-is. The second is a page-owned `head` snippet that
  receives the columns array inside the kit's band, so the header cannot drift
  off the grid. Photos is the reference use: the 44px `bg/subtle` band
  (`headTone="subtle"`), 10px uppercase labels, its own sortable CREATED cell
  with `aria-sort`, and the slim tinted footer (`footerTone="subtle"`,
  `footerCompact`). The band's top corners follow the card radius
  (`lg:rounded-t-lg`); phones drop the band, so the first row rounds its own
  top corners. Rows keep a 44px floor (a two-line identity may reach 56px).
- `role="table"` names only the header and the rows: the state snippets and the
  footer sit outside that role. Phones drop the header and every `hideOnMobile`
  column; rows keep the grow-left/trailing-right grammar (§9). The row click is
  pointer sugar; the keyboard path is the interactive control inside a cell. A
  selected-row wash re-asserts itself under the hover variant so hover cannot
  wash it out.
- The list states own the centered block grammar: a 16px title, a 13px
  description and page-owned actions. Empty says why and what to do next,
  loading names what is loading, error says what failed and what to do next.
  Relayed lumen copy renders verbatim; no diagnostics are invented.

Tasks keeps its own due-date grouped list (OVERDUE, TODAY, THIS WEEK bands with
checkboxes and per-row completion) in `src/lib/components/tasks/`: it is a list,
not a columnar table. `DataTable` is not required to grow group bands; a screen
that needs them composes its own list, or one table per group.

### 14.4 Content desk grammar

- Page header: title, subtitle, page actions on the right.
- Toolbar: search, filters, sort; compact on desktop, wrapping/scrollable on mobile.
- Table/list: title first, metadata second, status last; rows keep a 44px hit.
- Empty/loading/error states are explicit.
- No page-level Content tab row; the rail is the section navigation.

### 14.5 Compose and diff

Compose:

- Inline title and subtitle; no separate modal.
- Formatting toolbar templates only: bold, italic, H2, list, quote, link, image.
- Link opens a small sheet above the OS keyboard.
- Publish confirm lists changed metadata and points to the body diff.
- Recovered banner is one row: message + Review, Restore and Discard all at the
  40px primary visible height (Discard quiet); 44px hit frames.
- The OS keyboard is never drawn.

Diff:

- Desktop keeps the split table.
- Mobile uses one content column with two line-number bars, − / + rows, tinted
  regions and gap bands.
- Markdown, metadata, share, inline, conflict and empty are separate states.

### 14.6 QA

- Export the frame, capture the app at the same viewport, overlay/diff.
- Check the state, not only the default screen.
- Keyboard, focus, touch, labels and empty/error/loading.
- No fake OS chrome; no fabricated data.
- If a state needs unavailable data, stop and report; do not invent it.

---

## Appendix A. Implementation map

This is the durable plan for the portal redesign round. It records branch ownership and
the merge gate without committing the owner's local `PLAN.md`.

State at promotion (2026-12-03): `feat/portal-redesign` is at `cd23dbc`; the tokens,
nav, platform, vault, desktop-rail, finance-tabs, mobile-dock, mobile-more and docs
branches are merged into it. `feat/portal-redesign-final-fixes` follows `cd23dbc` with
the dock scope gates, the stale rail paragraph and the final cleanups; it is not merged
yet.

| Branch                              | Owns                                                                                                                                            |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| `feat/portal-redesign-tokens`       | Mobile size variants in `src/lib/components/ui/button/button.svelte` (`mobile`, `mobile-chip`, `mobile-icon`); visible box per §5.5/§6.1        |
| `feat/portal-redesign-nav`          | The ONE destination table (`src/lib/destinations.ts`) and the shell/palette wiring that derives rail and palette from it                        |
| `feat/portal-redesign-platform`     | Touch frames and safe-area utilities in `src/routes/layout.css`; shell hit targets and platform tests                                           |
| `feat/portal-redesign-vault`        | The combined Vault surface (`src/routes/(app)/configs/+layout.svelte`): Browse / Values / Compare, direct routes kept                           |
| `feat/portal-redesign-desktop-rail` | Rail E (`src/routes/(app)/app-sidebar.svelte`), Compose, neutral slots, sidebar constants and collapse persistence                              |
| `feat/portal-redesign-finance-tabs` | The Finance top strip (`src/lib/components/finance/FinanceTabs.svelte`) and the workspace chip in `src/routes/(app)/finance/+page.svelte`       |
| `feat/portal-redesign-mobile-dock`  | The global dock (`src/lib/components/MobileDock.svelte`), route contract (`src/lib/mobile-dock.ts`), FAB seam and shell reserve                 |
| `feat/portal-redesign-mobile-more`  | The More sheet (`src/lib/components/MobileMoreSheet.svelte`): Content / Control plane / Admin / Settings / Theme, scope gating and focus return |
| `feat/portal-redesign-docs`         | This document plus the `DESIGN.md`, `AGENTS.md` and `README.md` pointers. No runtime code.                                                      |
| `feat/portal-redesign-final-fixes`  | Dock scope gates (`MobileDock.svelte`, `mobile-dock.ts`), the stale rail paragraph in `DESIGN.md` §11.1 and final cleanups.                     |

Review and merge gate:

- **Fresh reviewer.** Every branch is reviewed by a reviewer with no part in authoring
  it, against this document and the matching `.fig` export.
- **Feature merge.** `git merge --no-ff <branch>` into `feat/portal-redesign`; the merge
  commits are kept. No squash and no rebase on this integration branch, so the round
  stays auditable branch by branch.
- **Gates.** `npm run check`, `npm run lint`, `npm run test:unit`, `npm run build`, plus
  the visual QA gate at each screen's stated viewport.
- **Publication.** Merging `feat/portal-redesign` itself is the owner's release gate;
  the repository's standing `main` merge rule applies there unless the owner records an
  override.
