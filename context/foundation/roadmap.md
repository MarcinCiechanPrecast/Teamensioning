---
project: Teamensioning
version: 1
status: draft
created: 2026-10-16
updated: 2026-12-04
prd_version: 3
main_goal: speed
top_blocker: time
milestone_id: tournament-features
milestone_seq: 3
milestone_status: done
---

# Roadmap: Teamensioning

> Derived from `context/foundation/prd.md` (v3) + auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Milestone

**M-3: Tournament features** — Status: done

- **Intent:** Make a running tournament easier to follow and to repeat: matchdays in the schedule, a profile per player on the share link, a new season cloned from an existing tournament, a reset for a leaked share link, and a third format, group stage → knockout.
- **Source materials:** user request of 2026-11-29 (`context/archive/2026-11-29-tournament-features/change.md`), `context/archive/2026-11-29-tournament-features/plan.md`
- **Done when:** every S-NN of this milestone (S-09 – S-13) is `done`.
- **Scope anchors:** lifts two PRD non-goals (link rotation, other formats: group → knockout only); FR-002, FR-005, FR-014 – FR-018 extended.

## Vision recap

Office league organizers track matches in spreadsheets and chat, which wastes time when building the schedule, collecting results and recalculating standings. Teamensioning lets a signed-in organizer create a league, generates every pairing automatically, and lets players enter scores through a shared link so the leaderboard stays correct without manual work.

## North star

**S-01: Organizer can create a league and immediately see its full fixture list** — the first slice to ship, because it proves the system can turn a list of players into a correct schedule (the "every pair meets exactly once" guardrail) with the fewest prerequisites, which suits the speed-to-deadline goal.

> "North star" here means the smallest end-to-end slice whose delivery proves the core of the product works; it is placed as early as its prerequisites allow because everything else builds on it.

## At a glance

| ID   | Change ID                   | Outcome (user can …)                                                                                         | Prerequisites | PRD refs                                       | Status |
| ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------- | ---------------------------------------------- | ------ |
| S-01 | create-league-with-fixtures | organizer can create a league with players and see all its fixtures                                          | —             | US-01, FR-001, FR-002, FR-003, FR-007          | done   |
| S-02 | my-tournaments-list         | organizer can find their tournaments and delete one after confirming                                         | S-01          | FR-004, FR-012                                 | done   |
| S-03 | shared-league-link          | anyone with the link can view fixtures and filter a player's unplayed matches                                | S-01          | US-01, FR-005, FR-010                          | done   |
| S-04 | link-score-entry            | a link holder can enter a match score once                                                                   | S-03          | US-01, FR-009                                  | done   |
| S-05 | live-leaderboard            | a link holder can view a leaderboard that reflects every entered score                                       | S-04          | US-01, FR-008, FR-011                          | done   |
| S-06 | organizer-score-correction  | organizer can correct an already-entered score                                                               | S-04          | US-01, FR-006                                  | done   |
| S-07 | edit-tournament-settings    | organizer can rename a tournament and change points before the first score                                   | S-01, S-04    | FR-013                                         | done   |
| S-08 | add-cup-format              | organizer can create a single-elimination cup; link holders enter scores and watch the bracket to a champion | S-01 – S-07   | FR-002, FR-014, FR-015, FR-016, FR-017, FR-018 | done   |
| S-09 | tournament-features (p1)    | fixtures of a league (and of each group) are grouped into matchdays, the current one marked                  | S-03, S-06    | FR-005, FR-010                                 | done   |
| S-10 | tournament-features (p2)    | a link holder can open a player's profile: record, form, results, next matches, knockout path                | S-05, S-08    | FR-008, FR-011, FR-017                         | done   |
| S-11 | tournament-features (p3)    | organizer can start a new season from an existing tournament (format, settings and players prefilled)        | S-01, S-08    | FR-001, FR-002, FR-014                         | done   |
| S-12 | tournament-features (p4)    | organizer can reset a leaked share link; the old link stops working, scores stay                             | S-03          | FR-005                                         | done   |
| S-13 | tournament-features (p5)    | organizer can run a group stage (2 or 4 groups) whose top 1 or 2 per group play a knockout                   | S-08, S-09    | FR-002, FR-014 – FR-018                        | done   |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering still lives in the dependency graph below; this table is the proposed reading order across parallel tracks.

| Stream | Theme               | Chain                                      | Note                                                                                 |
| ------ | ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| A      | Organizer setup     | `S-01` → `S-02`                            | Shortest path to a usable league; S-02 is the organizer's way back.                  |
| B      | Player result loop  | `S-03` → `S-04` → `S-05` → `S-06`          | Joins Stream A at `S-01`; carries the primary success flow (steps 4–6).              |
| C      | Tournament admin    | `S-07`                                     | Joins Stream B at `S-04` (the points lock depends on the first score).               |
| D      | Cup format          | `S-08`                                     | Joins all of M-1 (`S-01` – `S-07`); extends creation, score write and views.         |
| E      | Tournament features | `S-09` → `S-10` → `S-11` → `S-12` → `S-13` | One change (`tournament-features`), one commit per phase; no-migration slices first. |

## Baseline

What's already in place in the codebase as of `2026-10-16` (auto-researched + user-confirmed).
Slices below assume these are present and do NOT re-scaffold them.

- **Frontend:** present — Astro 7 SSR with React 19 islands, Tailwind 4, shadcn/ui (per tech-stack.md; `src/pages`, `src/components/ui`).
- **Backend / API:** partial — only auth endpoints (`src/pages/api/auth/*`); no domain routes.
- **Data:** absent — local Supabase config exists (`supabase/config.toml`), but there are no migrations or tables.
- **Auth:** present — Supabase SSR cookie sessions (`src/lib/supabase.ts`), route protection in `src/middleware.ts`, sign-in/sign-up pages.
- **Deploy / infra:** present — `wrangler.jsonc` (Workers + assets, SESSION KV), `.github/workflows/ci.yml` (lint, check, build, smoke), auto-deploy via Workers Builds.
- **Observability:** partial — Workers platform observability enabled in `wrangler.jsonc`; no app-level logging or error tracking.

## Foundations

None in this milestone. Auth and deploy are present per the Baseline. The absent data layer, the domain-logic test path and the link-based anonymous access are each introduced inside the first slice that needs them (S-01 for data and fixture tests, S-03 for link access, S-05 for standings tests). Under the speed goal, a standalone foundation would only delay the first usable slice.

## Slices

### S-01: Create a league with its fixtures

- **Outcome:** organizer can sign in, create a league with a name, win/draw/loss points (prefilled 3/1/0) and uniquely named players, and on save see the complete list of fixtures.
- **Change ID:** create-league-with-fixtures
- **PRD refs:** US-01, FR-001, FR-002, FR-003, FR-007
- **Prerequisites:** — (sign-in already present per Baseline)
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - Minimum and maximum player count per league — Owner: user. Block: no.
- **Risk:** First slice to create tables and ownership rules from scratch; the fixture generator must be proven correct (every pair exactly once, odd counts included) by automated tests, since the guardrail depends on it.
- **Status:** done

### S-02: Find and delete my tournaments

- **Outcome:** organizer can see a list of their own tournaments, open one, and delete one after explicitly confirming.
- **Change ID:** my-tournaments-list
- **PRD refs:** FR-004, FR-012
- **Prerequisites:** S-01
- **Parallel with:** S-03
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Low; sequenced right after S-01 so the organizer is never stranded without a bookmark. Deletion is permanent, so the confirmation step must be reliable.
- **Status:** done

### S-03: Share the league link and browse fixtures

- **Outcome:** organizer can copy an unlisted tournament link; anyone with it, without signing in, can view the fixtures and filter them by player to see that player's unplayed matches.
- **Change ID:** shared-league-link
- **PRD refs:** US-01, FR-005, FR-010
- **Prerequisites:** S-01
- **Parallel with:** S-02
- **Blockers:** —
- **Unknowns:** —
- **Risk:** First anonymous access path into the app; the link must grant read access to one tournament only, and must not be guessable or listable — there is no rotation in MVP (PRD Non-Goal), so a weak link cannot be repaired later.
- **Status:** done

### S-04: Enter a match score through the link

- **Outcome:** a link holder can enter the score of an unplayed match; the first submission wins, and a later attempt shows that the score is already entered.
- **Change ID:** link-score-entry
- **PRD refs:** US-01, FR-009
- **Prerequisites:** S-03
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - What counts as a valid score (non-negative integers only? an upper bound?) — Owner: user. Block: no.
- **Risk:** First anonymous write; concurrent submissions for the same match must resolve to exactly one stored score, and link holders must never be able to overwrite one.
- **Status:** done

### S-05: See the live leaderboard

- **Outcome:** a link holder can view a leaderboard with played, won/drawn/lost, goals for/against, goal difference and points, ordered by points, then goal difference, then goals scored, reflecting every entered score on the next view.
- **Change ID:** live-leaderboard
- **PRD refs:** US-01, FR-008, FR-011
- **Prerequisites:** S-04
- **Parallel with:** S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Carries the "leaderboard always matches results" guardrail and the no-stale-standings NFR; the standings calculation needs automated tests covering ties and unplayed matches.
- **Status:** done

### S-06: Correct an entered score

- **Outcome:** organizer can change an already-entered match score, and the leaderboard reflects the correction on the next view.
- **Change ID:** organizer-score-correction
- **PRD refs:** US-01, FR-006
- **Prerequisites:** S-04
- **Parallel with:** S-05, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Only the tournament's owner may overwrite a score; a correction overwrites without history (PRD Non-Goal).
- **Status:** done

### S-07: Edit tournament name and points

- **Outcome:** organizer can rename a tournament at any time, and change its win/draw/loss points only while no score has been entered.
- **Change ID:** edit-tournament-settings
- **PRD refs:** FR-013
- **Prerequisites:** S-01, S-04
- **Parallel with:** S-05, S-06
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The points lock depends on knowing whether any score exists, so it is sequenced after S-04; small slice, safe to drop last if the deadline tightens.
- **Status:** done

### S-08: Single-elimination cup

- **Outcome:** organizer can create a single-elimination cup, link holders enter scores and watch the bracket to a champion.
- **Change ID:** add-cup-format
- **PRD refs:** FR-002, FR-014, FR-015, FR-016, FR-017, FR-018
- **Prerequisites:** S-01, S-02, S-03, S-04, S-05, S-06, S-07
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The additive migration must not break the deployed league path (Workers Builds deploys in parallel with `migrate`; the `migration-upgrade` gate runs the previous release's smoke against the new schema).
- **Status:** done

### S-09 – S-13: Tournament features

- **Outcome:** matchdays (S-09), player profiles at `/t/<token>/players/<id>` (S-10), "New season" via `/leagues/new?from=<id>` (S-11), share-link reset through `rotate_share_token` (S-12), and the `groups` format with `create_groups` / `seed_knockout` and a knockout drawn by the organizer once every group match has a score (S-13).
- **Change ID:** tournament-features (one change, one phase per slice)
- **Prerequisites:** M-1, M-2
- **Risk:** two additive migrations (`rotate_share_token`, `add_groups_format`) must stay compatible with the deployed Worker; `get_shared_league` only gains keys. Group corrections lock once the knockout is drawn (55000 `groups_knockout_started`).
- **Status:** done

## Backlog Handoff

| Roadmap ID | Change ID                   | Issue | Suggested issue title                               | Ready for `/10x-plan` | Notes                                                        |
| ---------- | --------------------------- | ----- | --------------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| S-01       | create-league-with-fixtures | #7    | Organizer creates a league and sees all fixtures    | done                  | Archived 2026-10-23                                          |
| S-02       | my-tournaments-list         | #8    | Organizer lists and deletes their tournaments       | done                  | Archived 2026-10-25                                          |
| S-03       | shared-league-link          | #9    | Shared tournament link with player fixture filter   | done                  | Archived 2026-10-25                                          |
| S-04       | link-score-entry            | #10   | Link holder enters a match score once               | done                  | Archived 2026-10-25                                          |
| S-05       | live-leaderboard            | #11   | Leaderboard with tiebreakers from entered scores    | done                  | Archived 2026-11-02                                          |
| S-06       | organizer-score-correction  | #12   | Organizer corrects an entered score                 | done                  | Archived 2026-11-02                                          |
| S-07       | edit-tournament-settings    | #13   | Organizer edits tournament name and points          | done                  | Archived 2026-11-02                                          |
| —          | dashboard-ui-tokens         | —     | Dashboard on the Jamaica design tokens              | done                  | Archived 2026-10-27; not a slice (cross-cutting UI contract) |
| S-08       | add-cup-format              | —     | Single-elimination cup format                       | done                  | Archived 2026-11-12; merged in PR 40 (2026-11-13)            |
| S-09–S-13  | tournament-features         | —     | Matchdays, profiles, new season, link reset, groups | done                  | Archived 2026-12-04; merged in PR 48 (2026-11-29)            |

Issues live in GitHub milestones `M-1: First playable league` and `M-2: Cup format` with labels `roadmap:slice`, `status:*` and `stream:*`. This file stays canonical; issue labels are a view.

## Open Roadmap Questions

None open. The three PRD v1 questions were resolved on 2026-10-16 and moved to `## Parked` (PRD v2 §Non-Goals).

## Parked

- **Player accounts and notifications** — Why parked: PRD §Non-Goals; players are names only.
- **Head-to-head tiebreaker and score-change history** — Why parked: PRD §Non-Goals; corrections overwrite.
- ~~**Tournament link rotation**~~ — Done by S-12 (`tournament-features`, 2026-11-29): the organizer can reset the share link; the old link stops working.
- **Changing the player list after creation** — Why parked: PRD §Non-Goals; recreate the tournament instead, keeping fixtures tied to a fixed player list.
- ~~**Other formats (group→knockout…)**~~ — Group → knockout done by S-13 (`tournament-features`, 2026-11-29). Double elimination and Swiss stay parked (PRD §Non-Goals).
- **App-level logging and error tracking** — Why parked: speed goal; Workers platform observability covers the MVP.
- ~~**Migrating the remaining views to the design tokens**~~ — Done by `ui-unify-views` (2026-11-13): every view uses the Jamaica tokens and shared components, and `npm run check:ui` guards all of them (`context/archive/2026-11-13-ui-unify-views/`).

## Milestone History

### M-1: First playable league — Status: closed (2026-11-12)

- **Intent:** An organizer can run a complete office league end to end: create it, share it, let players report scores, and trust the standings. This delivers the PRD's primary success flow.
- **Source materials:** `context/foundation/prd.md` (v2)
- **Outcome:** every slice S-01 – S-07 is `done`; scope anchors FR-001 – FR-013, US-01.
- **Slices:** S-01, S-02, S-03, S-04, S-05, S-06, S-07 (details under `## Slices` and `## Done`).

### M-2: Cup format — Status: closed (2026-11-13)

- **Intent:** An organizer can run a single-elimination cup next to the league: pick the format, create it with 3 to 20 players, share the link, let players report scores, and watch the bracket to a champion.
- **Source materials:** `context/foundation/prd.md` (v3), `context/changes/add-cup-format/frame.md`
- **Outcome:** slice S-08 is `done` and merged (PR 40); scope anchors FR-002, FR-014 – FR-018.
- **Slices:** S-08 (details under `## Slices` and `## Done`).

### M-3: Tournament features — Status: closed (2026-11-29)

- **Intent:** matchdays, player profiles, new season, share-link reset and the group → knockout format.
- **Source materials:** `context/archive/2026-11-29-tournament-features/`
- **Outcome:** slices S-09 – S-13 are `done` and merged (PR 48).
- **Slices:** S-09, S-10, S-11, S-12, S-13 (details under `## Slices`).

## Done

- **S-01: organizer can sign in, create a league with a name, win/draw/loss points (prefilled 3/1/0) and uniquely named players, and on save see the complete list of fixtures.** — Archived 2026-10-23 → `context/archive/2026-10-16-create-league-with-fixtures/`. Lesson: —.
- **S-03: organizer can copy an unlisted tournament link; anyone with it, without signing in, can view the fixtures and filter them by player to see that player's unplayed matches.** — Archived 2026-10-25 → `context/archive/2026-10-25-shared-league-link/`. Lesson: —.
- **S-04: a link holder can enter the score of an unplayed match; the first submission wins, and a later attempt shows that the score is already entered.** — Archived 2026-10-25 → `context/archive/2026-10-25-link-score-entry/`. Lesson: —.
- **S-02: organizer can see a list of their own tournaments, open one, and delete one after explicitly confirming.** — Archived 2026-10-25 → `context/archive/2026-10-25-my-tournaments-list/`. Lesson: —.
- **UI: the dashboard is built from the Jamaica design tokens and shared components (Card, Alert, Button), dark by default; `?error=` carries fixed codes, and a scoped `check:ui` guard plus an `AGENTS.md` UI block keep new views on the tokens.** — Archived 2026-10-27 → `context/archive/2026-10-25-dashboard-ui-tokens/`. Lesson: a visual gate (screenshots of every state) caught an Alert layout bug that text-only checks missed.
- **S-05: a link holder can view a leaderboard with played, won/drawn/lost, goals for/against, goal difference and points, ordered by points, then goal difference, then goals scored, reflecting every entered score on the next view.** — Archived 2026-11-02 → `context/archive/2026-10-25-live-leaderboard/`. Lesson: —.
- **S-06: organizer can change an already-entered match score, and the leaderboard reflects the correction on the next view.** — Archived 2026-11-02 → `context/archive/2026-11-02-organizer-score-correction/`. Lesson: —.
- **S-07: organizer can rename a tournament at any time, and change its win/draw/loss points only while no score has been entered.** — Archived 2026-11-02 → `context/archive/2026-11-02-edit-tournament-settings/`. Lesson: —.
- **S-08: organizer can create a single-elimination cup, link holders enter scores and watch the bracket to a champion.** — Archived 2026-11-12 → `context/archive/2026-10-25-add-cup-format/`. Lesson: a manual browser look caught `class:list="…"` (a plain string) rendering an empty class, so bye labels ran into the pairing text; unit, integration and text-only e2e all passed. The cup e2e now asserts the label's computed margin.
- **S-09 – S-13: matchdays, player profiles on the share link, new season from an existing tournament, share-link reset, and the group stage → knockout format.** — Archived 2026-12-04 → `context/archive/2026-11-29-tournament-features/`. Lesson: —.
