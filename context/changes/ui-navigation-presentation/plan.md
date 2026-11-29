# Top menu, back/forward navigation, cup ladder and refreshed views — Implementation Plan

## Overview

Get Teamensioning ready for the final presentation. Today every page is an isolated card centred on the screen, and you move between pages through one text link ("Back to dashboard", "Cancel"). The landing page has its own `Topbar` and no other page has a menu. The cup bracket is a vertical list of rounds, and the dashboard and sign-in pages still look like the starter. This change adds:

1. **One app shell** (`AppLayout`) with a sticky **top menu** on every page: brand, section links with an active state, and the auth actions.
2. **Back/forward navigation**: breadcrumbs that show where you are and link back up the hierarchy, plus back/forward history buttons.
3. **A cup ladder**: rounds as columns from left to right ("Round 1 … Semi-finals → Final → Champion"), with connector stubs, winners highlighted and scores beside the names.
4. **New dashboard and auth designs**: "My leagues" as a page (stats, a grid of league cards, an empty state) instead of a card with a sign-out button, and a two-column sign-in/sign-up with a brand panel.

## Current State Analysis

- `src/layouts/Layout.astro` is only `<html>`, the config banners and `<slot/>`. Every page repeats `bg-cosmic flex min-h-screen items-center justify-center p-4` plus a `Card`.
- `src/components/Topbar.astro` is used only by `HomeView.astro`. It shows the email and Dashboard/Sign out, or Sign in/Sign up.
- `src/components/dashboard/DashboardView.astro`: one `max-w-lg` card with the heading "Dashboard", "Welcome, email", a list of links, "Create league" and a "Sign out" button.
- `src/components/cup/Bracket.astro`: rounds stacked vertically, each match one line, "Champion: X" as a paragraph at the bottom.
- `src/lib/services/bracket-view.ts` builds `BracketView` (rounds, slots, byes, champion). It has a unit test (`bracket-view.test.ts`).
- League pages (`leagues/[id]`, `new`, `[id]/edit`, `[id]/delete`) and the share page `t/[token]` are `max-w-lg` cards. The cup bracket is squeezed into 512 px.

### Contracts that must survive (tests and smoke)

- **Routes and redirects stay**: `/dashboard` (smoke steps, the middleware redirect, delete redirects `waitForURL("**/dashboard")`), sign-in redirects to `/`, and anonymous users are redirected to `/auth/signin`. The `migration-upgrade` CI job runs the **previous release's** smoke against the new build, so no URL or redirect changes.
- **Smoke**: the landing page keeps `<h1>Teamensioning</h1>` and the text "From sketch to standings". The dashboard body contains `href="/leagues/<id>"`.
- **E2E `cup-flow.spec.ts`**: `getByRole("list", { name: "Round N", exact: true })` (keep `aria-label="Round N"` on each round's `<ol>`); list items contain the text `"<A> vs <B>"` ("TBD" for an open slot); `"Bye: <name>"` with `margin-left: 8px` (`ml-2`); `"Result a–b"` in enter mode; `getByText("Champion: <name>", { exact: true })`; `getByText("4 matches")` appears exactly once; `getByLabel("Score of X")`; the "Save" button; the heading = the cup name; at most one `role="status"`/`role="alert"` per page.
- **E2E `us-01-league-flow.spec.ts`**: `table` named "Standings", `rowheader`, "No scores yet", "6 matches", "Score updated.", "League not found".
- **E2E `auth.setup.ts:30`**: `getByRole("heading", { name: "Dashboard" })`. **This change renames the heading to "My leagues" and updates this one assertion** (the only test edit allowed by this plan).
- Labels/buttons: "Email", "Password", "Sign in", "Create account", "Share link", "Delete permanently".

### Plan-review clarifications (2026-11-29)

- **Pairing text stays contiguous**: the cup card renders `<span>{A}</span> vs <span>{B}</span>` with literal spaces. The winner highlight is classes only. Scores appear only in the inputs or in the `Result a–b` span, never inside the pairing.
- **"Share link"**: the share card title is a plain `h2`/text. No `aria-label`/`aria-labelledby` containing "share link" anywhere except the existing `CopyLinkField` input.
- **Navigation API typing**: feature-detect with a local typed cast (`window as Window & { navigation?: { canGoBack: boolean; canGoForward: boolean; addEventListener(...) } }`), since lib.dom may not have it.
- **Icons**: lucide-react components are rendered in `.astro` files without any `client:*` directive (static SVG, no new `astro-island`).
- **Kitchen sink**: put `data-league-card` on every card link and target the first one with `:first-child` on its wrapper. Stat-tile and empty-state titles never contain "My leagues", so the `h1` stays the only match.
- `<main>` uses `min-h-screen`.

## Desired End State

- Every page renders inside `AppLayout`: a sticky top menu, an optional breadcrumb/history bar, a `<main>` of a given width.
- Signed-in menu: **Home**, **My leagues** (`/dashboard`), **New league** (`/leagues/new`), the email and **Sign out**. Signed-out menu: **Home**, **Sign in**, **Get started**. The current section is marked with `aria-current="page"`. On small screens the links collapse into a `<details>` menu, with no JS.
- Breadcrumbs on organizer pages: `My leagues › <league>` and `My leagues › <league> › Edit settings | Delete`. The breadcrumb/history bar has back/forward buttons that call `history.back()`/`history.forward()`, disabled when the Navigation API says that is impossible.
- The cup bracket is a horizontal ladder that scrolls sideways on narrow screens. Round names come from a tested helper. Winners are highlighted, and a trophy card shows the champion.
- "My leagues" is a `max-w-5xl` page with stat tiles, a responsive grid of league cards and an empty state. The sign-out button is no longer inside the page.
- Sign-in and sign-up use a two-column layout (brand panel + form card), with no change to the form fields.
- `Topbar.astro` is deleted. `AGENTS.md` describes the new shell. Screenshots of every page are in `context/changes/ui-navigation-presentation/screens/`.

## What We're NOT Doing

- No route renames, no API changes, no migrations, no auth logic changes.
- No light theme or theme toggle.
- No client framework router or SPA transitions. Pages stay server-rendered, and the history buttons are a small inline script.
- No changes to form validation or the React form islands' fields (labels, names, ids).
- No E2E assertion edits other than the dashboard heading in `auth.setup.ts`.

## Implementation Approach

Phase 1 builds the shell and the navigation helper. Phases 2–4 move the views onto it (dashboard/auth, cup ladder, league and share pages). Phase 5 updates the docs and runs the full browser suite. Each phase leaves CI green.

## Phase 1: App shell, top menu and history navigation

### Overview

Add the navigation model, the header, the breadcrumb/history bar and `AppLayout`. Move the landing page onto it and delete `Topbar`.

### Changes Required:

#### 1. Navigation model

**File**: `src/lib/navigation.ts` (new) + `src/lib/navigation.test.ts` (new)

- `type NavSection = "home" | "leagues" | "new-league"`.
- `interface NavItem { href: string; label: string; section: NavSection }`.
- `primaryNav(signedIn: boolean): NavItem[]`: signed in → Home `/`, My leagues `/dashboard`, New league `/leagues/new`. Signed out → Home only.
- `sectionForPath(pathname: string): NavSection | null`: `/` → home, `/dashboard` → leagues, `/leagues/new` → new-league, any other `/leagues/...` → leagues, anything else (auth, `/t/...`, `/dev/...`) → null. Trailing slashes are tolerated.
- `interface Crumb { label: string; href?: string }` (the last crumb has no href).
- `leagueCrumbs(league: { id: string; name: string } | null, page?: "edit" | "delete"): Crumb[]`: `[My leagues → /dashboard, <name> (→ /leagues/<id> when page is set)]`, plus "Edit settings"/"Delete" when page is set. A null league gives `[My leagues → /dashboard, Not found]`.
- Unit tests for every branch above.

#### 2. Header (top menu)

**File**: `src/components/nav/SiteHeader.astro` (new)

- `<header class="border-border bg-background/80 sticky top-0 z-40 border-b backdrop-blur">` with an inner `mx-auto flex max-w-6xl items-center gap-4 px-4 h-16`.
- Brand link to `/`: a small mark (token-coloured square with "T") and "Teamensioning". `aria-label="Teamensioning home"`.
- Desktop nav (`hidden md:flex`, `<nav aria-label="Main">`): `primaryNav(Boolean(user))` links. The active link (`sectionForPath(Astro.url.pathname)`) gets `aria-current="page"`, `text-foreground bg-accent`; the others get `text-muted-foreground hover:text-foreground`.
- Right side: signed in → email (`hidden lg:inline`, truncated) + a `<form method="POST" action="/api/auth/signout">` with an outline "Sign out" button. Signed out → ghost "Sign in" (`/auth/signin`) and primary "Get started" (`/auth/signup`).
- Mobile (`md:hidden`): `<details>` with a `<summary aria-label="Open menu">` (lucide `Menu` icon), and a panel listing the same links and auth actions.
- Focus pattern on every interactive element.

#### 3. Breadcrumb and history bar

**File**: `src/components/nav/PageNav.astro` (new)

- Props: `crumbs?: Crumb[]`.
- `<div class="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-6">`: two icon buttons (lucide `ArrowLeft`/`ArrowRight`, `aria-label="Go back"`/`"Go forward"`, `data-history="back"|"forward"`, `buttonVariants({ variant: "outline", size: "icon" })`). Then, when crumbs are given, `<nav aria-label="Breadcrumb"><ol>` with `›` separators. The last crumb is `aria-current="page"` text, the others are links.
- Inline `<script>`: buttons call `history.back()`/`history.forward()`. When `window.navigation` exists, the buttons are disabled from `navigation.canGoBack`/`canGoForward` (updated on `currententrychange`). Otherwise back is disabled when `history.length <= 1` and forward stays enabled.

#### 4. App layout

**File**: `src/layouts/AppLayout.astro` (new)

- Props: `title?`, `crumbs?: Crumb[]`, `history?: boolean` (default true), `width?: "sm" | "lg" | "3xl" | "5xl" | "full"` (default "lg"), `center?: boolean` (default false).
- Renders `Layout` → a "Skip to content" link (`sr-only focus:not-sr-only`) → `SiteHeader` → `PageNav` when `history` is true → `<main id="main" class="bg-cosmic min-h-...">` holding the content column (`mx-auto w-full px-4 py-8` + the width class; `flex flex-col items-center justify-center` when `center`) → a small footer ("Teamensioning · office leagues, to spec").
- `width: "full"` skips the column (the landing page provides its own).

#### 5. Landing page on the shell

**Files**: `src/pages/index.astro`, `src/components/home/HomeView.astro`, delete `src/components/Topbar.astro`

- `index.astro` uses `AppLayout` with `width="full"` and `history={false}`.
- `HomeView` drops `<Topbar />`. The signed-in primary CTA becomes "Open my leagues" (`/dashboard`). The smoke contract (`<h1>Teamensioning</h1>`, "From sketch to standings") stays.

### Success Criteria:

#### Automated Verification:

- `npx vitest run src/lib/navigation.test.ts` passes.
- `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass.
- `npm run build` succeeds.

#### Manual Verification:

- Landing page shows the sticky top menu (signed out: Home, Sign in, Get started). The mobile menu opens and closes.

---

## Phase 2: "My leagues" and auth pages redesign

### Overview

Replace the starter-looking dashboard card and the auth cards.

### Changes Required:

#### 1. My leagues

**Files**: `src/components/dashboard/DashboardView.astro`, `src/pages/dashboard.astro`

- `DashboardView` props: `email`, `tournaments: { id; name; format?; createdAt? }[]`, `errorCode?`. No outer `Card` wrapper any more.
- Header row: `<h1>My leagues</h1>`, "Signed in as <email>", and a primary "New league" button (`/leagues/new`).
- The destructive `Alert` when `errorCode` is set.
- Stat tiles (3 `Card`s, `grid sm:grid-cols-3`): Total, Leagues, Cups.
- League grid (`grid gap-4 sm:grid-cols-2 lg:grid-cols-3`): each item is an `<a href="/leagues/<id>">` card with the name, a format badge ("Cup"/"League", lucide `Trophy`/`ListOrdered`), the created date (`Intl.DateTimeFormat("en-GB", { dateStyle: "medium" })`) when known, and "Open →". Hover lift and the focus pattern.
- Empty state: a dashed-border card with "No leagues yet", one sentence and a "Create your first league" button.
- The "Sign out" button is removed (it is in the header).
- `dashboard.astro`: `AppLayout title="My leagues" width="5xl" crumbs={[{ label: "My leagues" }]}`, and passes `createdAt`.

#### 2. Kitchen sink

**File**: `src/pages/dev/dashboard-states.astro`

- Keeps every state. The fixtures get formats/dates. The hover/focus mirrors target the new card links (`[data-state] [data-league-card]:first-of-type`). The dashboard kitchen sink stays the visual gate for this view.

#### 3. Auth pages

**Files**: `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro`, `src/pages/auth/confirm-email.astro`, new `src/components/auth/AuthShell.astro`

- `AuthShell` (props: `heading`, `subheading`): `grid lg:grid-cols-2 gap-8 items-center max-w-5xl`. Left (`hidden lg:flex`): the brand panel ("Team + Dimensioning" eyebrow, the `DimensionLine`, three value points with lucide icons). Right: a `Card max-w-sm` with an `h1` heading, the subheading and a slot.
- Sign-in/up keep their React forms and the "Don't have an account? / Already have an account?" links. Their headings stay "Sign in"/"Sign up" (the E2E only needs the button names).
- confirm-email: the emoji is replaced by a lucide icon (`MailCheck`/`CircleCheck`) in a `Card`, inside `AppLayout center`.
- All on `AppLayout` with `history={false}`.

#### 4. E2E heading

**File**: `tests/e2e/auth.setup.ts`

- `getByRole("heading", { name: "Dashboard" })` → `{ name: "My leagues" }` (the planned rename; the only test edit).

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass.
- `npm run build` succeeds.

#### Manual Verification:

- My leagues (with leagues, empty, error) and sign-in/sign-up look finished on desktop and mobile (screenshots saved).

---

## Phase 3: Cup ladder

### Overview

Turn the vertical list of rounds into a left-to-right ladder.

### Changes Required:

#### 1. View model

**Files**: `src/lib/services/bracket-view.ts`, `src/lib/services/bracket-view.test.ts`

- `export function roundLabel(round: number, totalRounds: number): string`: `round === totalRounds` → "Final", `totalRounds - 1` → "Semi-finals", `totalRounds - 2` → "Quarter-finals", otherwise `Round ${round}`. When `totalRounds` is 1, the only round is "Final".
- `BracketRoundView` gains `label: string` (from `roundLabel`) and `played: number` (count of played matches).
- `BracketMatchView` gains `winner: "a" | "b" | null` (from the score, null for unplayed).
- Tests: labels for 1/2/3/4-round cups, `winner` for a played match, null for unplayed, the `played` count.

#### 2. Ladder component

**File**: `src/components/cup/Bracket.astro`

- Outer `<section aria-label="Cup bracket" class="overflow-x-auto pb-2">` → `<div class="flex min-w-max gap-8">`.
- One column per round (`flex w-72 flex-col`): a header with `<h2>` = `round.label`, a muted "Round N · x/y played" line, and an `<ol aria-label="Round N" class="flex flex-1 flex-col justify-around gap-4">`. `justify-around` lines later rounds up between their feeder matches.
- Each match `<li>` is a `relative` card (`border-border bg-card rounded-xl border p-3 shadow-sm`) with connector stubs: `after:` horizontal stub to the right (every round except the last), `before:` stub to the left (every round except the first), using the `border-border` token and spacing-scale offsets (`-right-8 w-8` etc., no arbitrary values).
- Card content keeps the E2E text: the pairing line `<span>{A}</span> vs <span>{B}</span>`. The winner span gets `text-primary font-semibold`, the loser `text-muted-foreground`, an open slot is muted "TBD". The form (when `hasForm`) shows the score inputs + Save below the pairing. In enter mode, `Result a–b` stays as a muted `ml-2` span. In correct mode, the stored score is already in the inputs. Bye badges stay `<span class="… ml-2 …">Bye: {name}</span>`.
- A last column "Champion": a `Card` with a lucide `Trophy` and `<p>Champion: {name}</p>` when known, otherwise "Champion: to be decided" muted, so the text `Champion: <name>` only renders when there is one.

### Success Criteria:

#### Automated Verification:

- `npx vitest run src/lib/services/bracket-view.test.ts` passes.
- `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass.

#### Manual Verification:

- A 5-player cup shows a 3-column ladder + champion card, scrolls sideways on mobile, and highlights winners (screenshots saved).

---

## Phase 4: League and share pages on the shell

### Overview

Move the organizer league pages and the share page into `AppLayout` with breadcrumbs, action bars and room for the ladder.

### Changes Required:

#### 1. League page

**File**: `src/pages/leagues/[id].astro`

- `AppLayout` with `crumbs={leagueCrumbs(league)}`. `width="5xl"` for a cup, `"3xl"` for a league.
- Page header: `h1` = league name, a format badge, a meta line (`"<n> matches"` exactly once, plus W/D/L points for a league), and actions: outline "Edit settings" button and a ghost/destructive "Delete league" link.
- A share-link `Card` ("Share link" title, a one-line hint "Players use this link to enter scores. No account needed.", `CopyLinkField`).
- The content `Card` holds the alerts + `Bracket`, or `OrganizerFixtureList`.
- The bottom "Back to dashboard / Edit / Delete" bar is removed (breadcrumbs and the header actions replace it).
- Not found: `AppLayout center` with the "League not found" heading and a "Back to My leagues" button.

#### 2. New / edit / delete

**Files**: `src/pages/leagues/new.astro`, `src/pages/leagues/[id]/edit.astro`, `src/pages/leagues/[id]/delete.astro`

- `AppLayout` with crumbs (`[My leagues → /dashboard, New league]`, `leagueCrumbs(league, "edit" | "delete")`), `width="lg"`.
- The "Back to dashboard" link on `new` is removed (breadcrumb + header). "Cancel" stays on edit/delete as an outline button.

#### 3. Share page

**File**: `src/pages/t/[token].astro`

- `AppLayout` with `history={false}` (a link holder arrives from a chat message, so there is no history to go back to) and `width="5xl"` for a cup, `"3xl"` for a league.
- Header block: name, format badge, points line. The cup ladder sits in its own wide `Card`. For a league, the standings `Card` (the leader row highlighted with `text-primary`), the filter, then the to-play and played lists in cards. Every existing text/role contract stays.

#### 4. Fixture list touch-up

**File**: `src/components/leagues/OrganizerFixtureList.astro`

- Only spacing: `space-y-2` → `flex flex-col gap-2`, and played rows get a muted "Played" tag. The text `"<n>. A vs B"` stays.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass.
- `npm run build` succeeds.

#### Manual Verification:

- League, cup, new, edit, delete and share pages show breadcrumbs (organizer), working back/forward buttons and the new layout (screenshots saved).

---

## Phase 5: Docs and full verification

### Overview

Write the new shell into the project rules and run the browser-level suites.

### Changes Required:

#### 1. Project rules

**File**: `AGENTS.md`

- UI → "Page shell": every view renders through `src/layouts/AppLayout.astro` (top menu, breadcrumb/history bar, `width`), forms/messages in `Card`s inside it. The `bg-cosmic` + centred `Card` rule is replaced. Navigation items live in `src/lib/navigation.ts`. The landing page uses `width="full"`.
- Architecture → mention `Topbar` removal implicitly by listing `SiteHeader`/`PageNav`.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check`, `npm run build` pass.
- `npm run test:integration` passes against local Supabase.
- `npm run test:e2e` passes (US-01 league flow and cup flow).

#### Manual Verification:

- Screenshots of landing, sign-in, sign-up, My leagues, new league, league, cup, edit, delete and the share pages (desktop + one mobile) are saved under `screens/`.
- Smoke (`npm run smoke`) passes against the production preview.

---

## Post-implementation adjustments (2026-11-29)

Found during the manual browser pass and the implementation review; recorded here so the next agent does not revert them.

- **Cup pages use `width="7xl"`** (not `5xl`): four ladder columns plus the champion card did not fit in 5xl and forced a sideways scroll on desktop. `AppLayout` gained `7xl`; header and footer columns widened to `max-w-7xl` to stay aligned.
- **Ladder columns** are `min-w-64 flex-1` with `gap-6` (stubs `-right-3 w-3`), scroll-snap on phones, `motion-safe:scroll-smooth`. Round and champion headings are `h3` (the card title "Bracket" is the `h2`).
- **`ScoreInput compact`** keeps the small steppers at every breakpoint so the score form fits a ladder column.
- **`scheme-dark`** on `<html>` so native scrollbars and selects follow the dark theme.
- **`PageNav widthClass`**: the breadcrumb/history bar uses the page column width so it lines up with the content.
- **`ariaCurrentFor`** (`src/lib/navigation.ts`, tested): `aria-current="page"` only on the exact page link, `"true"` for the section of a nested page (the breadcrumb owns "page").
- **confirm-email** picks its copy from the session first: a signed-in user (confirmation off) gets "Open my leagues", not "sign in".
- **My leagues stat tiles** sit in one row on phones (notes hidden below `sm`).
- Mobile menu summary label is "Menu" (state comes from the native `<details>` expanded state).

## References

- `context/archive/` / `context/changes/ui-unify-views/plan.md` — the previous token/shell migration and its test contracts.
- `tests/e2e/cup-flow.spec.ts`, `tests/e2e/us-01-league-flow.spec.ts`, `tests/e2e/auth.setup.ts`, `scripts/smoke.mjs` — the contracts listed above.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: App shell, top menu and history navigation

#### Automated

- [x] 1.1 Navigation model unit tests pass — fb4d2ef
- [x] 1.2 `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass — fb4d2ef
- [x] 1.3 `npm run build` succeeds — fb4d2ef

#### Manual

- [x] 1.4 Landing page shows the top menu; mobile menu opens and closes — 15fea6c

### Phase 2: "My leagues" and auth pages redesign

#### Automated

- [x] 2.1 `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass — c7b0a43
- [x] 2.2 `npm run build` succeeds — c7b0a43

#### Manual

- [x] 2.3 My leagues (list, empty, error) and sign-in/sign-up look finished (screenshots saved) — 15fea6c

### Phase 3: Cup ladder

#### Automated

- [x] 3.1 Bracket view unit tests pass — 5c51573
- [x] 3.2 `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass — 5c51573

#### Manual

- [x] 3.3 A 5-player cup shows the ladder with champion card, scrolls on mobile (screenshots saved) — 15fea6c

### Phase 4: League and share pages on the shell

#### Automated

- [x] 4.1 `npm run lint`, `npm run check:ui`, `npm test`, `npx astro check` pass — d48da63
- [x] 4.2 `npm run build` succeeds — d48da63

#### Manual

- [x] 4.3 League, cup, new, edit, delete and share pages show breadcrumbs and working back/forward (screenshots saved) — 15fea6c

### Phase 5: Docs and full verification

#### Automated

- [x] 5.1 Lint, check:ui, unit tests, astro check and build pass — 22d1bc7
- [x] 5.2 `npm run test:integration` passes — 22d1bc7
- [x] 5.3 `npm run test:e2e` passes — 22d1bc7

#### Manual

- [x] 5.4 Screenshots of every page saved under `screens/` — 15fea6c
- [x] 5.5 `npm run smoke` passes against the production preview — 15fea6c
