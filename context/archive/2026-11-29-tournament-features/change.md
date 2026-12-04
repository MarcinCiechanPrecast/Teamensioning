---
change_id: tournament-features
title: Matchdays, player profiles, new season, share-link reset and the group stage → knockout format
status: archived
created: 2026-11-29
updated: 2026-12-04
archived_at: 2026-12-04T09:22:38Z
---

## Notes

User request (2026-11-29): after five suggested features ("player profile on the share link", "matchdays",
"new season: clone a tournament", "rotate/revoke the share link", "group stage → knockout format"):
"do all of that, plan work, do all the changes, work until finished, do not ask me, i allow you all".

Branched from `feat/ui-navigation-presentation` (not yet merged to `master`) so the new pages use the app shell.

## Verification (2026-11-29)

- Gates green: `npm run lint` (see note), `check:ui`, `npm test` (560), `astro check` (0 errors), `npm run build`,
  `npm run test:integration` (85, incl. `groups-format.integration.test.ts`), `npm run test:e2e` (3).
- Browser walk on the dev server (local Supabase): groups tournament created, all group scores entered on the share
  link, knockout drawn, group correction refused after the draw, knockout scored, player profile, New season to a
  league and a cup, share-link reset. Screenshots in `screens/`.
- Note: locally, `eslint .` also walks `.claude/worktrees/` (excluded only in `.git/info/exclude`) and runs out of
  heap; with `--ignore-pattern ".claude/worktrees/**"` it is clean. CI is unaffected.
