# Matchdays, player profiles, new season, share-link reset and groups → knockout — Implementation Plan

## Overview

Five features on top of M-1 (league) and M-2 (cup), one phase each, ordered from no-migration to the largest
schema change. Each phase leaves `npm test`, `astro check`, lint, `check:ui` and the integration suite green and
is committed on its own.

## Current state (what the plan relies on)

- `generateFixtures` (circle method, unchanged since S-01) emits pairs round by round: every block of
  `floor(n / 2)` consecutive positions has each player at most once. `create_league` stores the pairs in that
  order, so **matchdays can be derived from `position` for every stored league**, without a migration.
- Rows are frozen after creation (`20261107120000`): only `create_league` / `create_cup` write players and
  matches. `players` has no order column; entry order is recoverable from the deterministic generators
  (`generateFixtures` / `generateBracket`) and the stored match slots.
- The share token is the only secret of the anonymous path; `get_shared_league` and `submit_match_score` are
  the only anonymous RPCs. There is no way to change a token today (PRD non-goal, now lifted by the user).
- E2E contracts that must survive: `getByRole("listitem").filter({ hasText: "<A> vs <B>" })` must match **one**
  item (so matchday groups must not be list items themselves), "<n> matches" once per page, at most one
  alert and one status per page state, `table` "Standings" with `rowheader` = player name (a link inside the
  row header keeps the accessible name).

## Phase 1 — Matchdays (no migration)

- `src/lib/services/matchdays.ts`: `groupIntoMatchdays(fixtures, playerCount)` → `{ number, fixtures }[]`,
  matchday = `ceil(position / floor(n / 2))`. If any derived matchday repeats a player (a schedule not produced
  by the circle method) it returns one group with `number: null` (flat list, today's behaviour).
  `currentMatchday(groups)` = first group with an unplayed fixture.
- Share page "to play" list and the organizer fixture list render a `<section>` per matchday (`h3`
  "Matchday N", "current" tag on the current one) with an `<ol>` of the same rows as today.
- Unit tests: every player at most once per matchday for n = 3..20, every fixture kept, odd and even counts,
  fallback on a hand-made non-circle schedule, current matchday.

## Phase 2 — Player profile on the share link (no migration)

- Route `src/pages/t/[token]/players/[playerId].astro` (same `noindex` / `Referrer-Policy` headers, `history={false}`,
  crumbs `<league> › <player>`).
- `src/lib/services/player-profile.ts`: `buildPlayerProfile(shared, playerId)` → standing row (league), results
  (W/D/L per played match, opponent, score from the player's side), form = last 5 played in schedule order,
  upcoming matches; for a cup the knockout path: matches played, "Champion" / "Out in <round>" / "Still in".
- Standings row headers and bracket names link to the profile. Unknown player → 404 like an unknown token.
- Unit tests for the profile builder (league and cup).

## Phase 3 — New season: clone a tournament (no migration)

- `src/lib/services/entry-order.ts`: `recoverEntryOrder(format, players, matches)` maps generator indices onto
  the stored slots (league: fixture pair i ↔ match at position i+1; cup: only the generator's non-null slots,
  which advancement never rewrites). Falls back to name order if anything is inconsistent.
- `/leagues/new?from=<id>` loads the owner's tournament (RLS) and prefills `CreateLeagueForm` (format, name,
  points, players in entry order). `usePlayerList` accepts initial values. "New season" action on the league page.
- Unit tests for entry-order recovery (league, cup after advancement, fallback).

## Phase 4 — Reset the share link (migration)

- Migration `…_add_rotate_share_token.sql`: `rotate_share_token(p_tournament_id) returns jsonb`
  (`rotated` | `not_found`), security definer, owner check via `auth.uid()`, row lock `for update`
  (ordered against score writes that lock `for share`), new token from the same expression as the column default.
  Revoked from anon.
- `POST /api/leagues/[id]/share-link` → `/leagues/<id>?notice=link-reset` or `?error=link-reset-failed`; logs
  through `logServerEvent` without the token.
- Share card on the league page gets a `<details>` "Reset link" with the warning and a confirm button.
- Integration test: owner rotates → old token reads null and cannot write, new token works; another user and
  anon get `not_found` / permission denied.

## Phase 5 — Group stage → knockout (migration)

- Format `groups`: 2 or 4 groups (each ≥ 3 players, so 6-20 / 12-20 players), top 1 or 2 per group advance into
  a knockout of `groups × advance` (2, 4 or 8) slots. Group stage uses W/D/L points.
- Migration `…_add_groups_format.sql` (additive): `tournaments.format` allows `groups`; `tournaments.group_count`,
  `tournaments.group_advance`; `players.group_no`. `create_groups(name, points, players, groups, fixtures, bracket)`
  validates group sizes, every in-group pair exactly once, and a knockout of `K - 1` linked matches with empty
  round-1 slots. `seed_knockout(tournament_id, slots)` (owner only, `for update`): every group match played,
  knockout not yet seeded, exactly the round-1 positions, `K` distinct players of this tournament.
  `submit_match_score` and the cup correction guard switch their knockout branch from "format = cup" to
  "match has a round" (identical for existing data). A new trigger refuses group-result corrections once the
  knockout is seeded (55000 `groups_knockout_started`). `get_shared_league` adds `league.group_count`,
  `league.group_advance` and `players[].group` (additive keys).
- TS: `generateGroups` (snake seeding), `generateGroupKnockout` (cross-over pairing A1–B2, B1–A2 …, slot
  sources for labels), `qualifiers(groups standings)`; create form gets a third format with group settings;
  share and organizer pages show group cards (standings + matchdays) and the knockout ladder (`Bracket.astro`
  with "Winner Group A" placeholders); organizer gets "Start knockout" once every group match is played.
- Unit tests for the generators and qualifiers; integration test for create/seed/score/guards.

## Phase 6 — Docs and verification

- Roadmap M-3 entry, AGENTS.md notes, regenerated `src/db/database.types.ts`.
- Full gates: lint, `check:ui`, unit, `astro check`, build, integration, e2e; browser look at every new view
  with screenshots in `screens/`.

## What we're NOT doing

- No player accounts, notifications, score history, or head-to-head tiebreakers (still PRD non-goals).
- No editing of the player list or group assignment after creation (cloning covers "next season").
- Group-placement correctness of `seed_knockout` is computed in TypeScript and trusted for the owner's own
  tournament; the database checks membership, completeness and uniqueness, not the standings maths.

## Progress

### Automated

- [x] Phase 1 — Matchdays
- [x] Phase 2 — Player profile
- [x] Phase 3 — New season
- [x] Phase 4 — Reset share link
- [x] Phase 5 — Groups → knockout
- [x] Phase 6 — Docs and full verification

### Manual

- [x] Browse every new view in the browser and save screenshots (`screens/`)
