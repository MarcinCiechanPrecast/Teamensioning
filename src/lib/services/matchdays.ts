import type { FixtureDTO } from "@/types";

/** One matchday: fixtures in which every player appears at most once. `number` is null for an ungrouped list. */
export interface Matchday<T extends Pick<FixtureDTO, "position" | "playerA" | "playerB" | "score">> {
  number: number | null;
  fixtures: T[];
}

/**
 * Groups a round-robin's fixtures into matchdays by their stored position.
 *
 * `generateFixtures` (circle method) emits pairs round by round, `floor(playerCount / 2)` per round, and
 * create_league stores them in that order, so matchday = ceil(position / floor(playerCount / 2)).
 * If a derived matchday would contain a player twice (a schedule not made by the circle method) the whole
 * list is returned as one group with `number: null`, which renders exactly as an ungrouped list.
 * Fixtures keep their input order inside a matchday; empty matchdays (e.g. after filtering) are dropped.
 * `positionOffset` is subtracted first: a group's round robin is stored after the groups before it.
 */
export function groupIntoMatchdays<T extends Pick<FixtureDTO, "position" | "playerA" | "playerB" | "score">>(
  fixtures: T[],
  playerCount: number,
  positionOffset = 0,
): Matchday<T>[] {
  const perMatchday = Math.floor(playerCount / 2);
  if (fixtures.length === 0) return [];
  if (perMatchday < 1) return [{ number: null, fixtures }];

  const byNumber = new Map<number, T[]>();
  for (const fixture of fixtures) {
    const number = Math.ceil((fixture.position - positionOffset) / perMatchday);
    byNumber.set(number, [...(byNumber.get(number) ?? []), fixture]);
  }

  for (const group of byNumber.values()) {
    const seen = new Set<string>();
    for (const fixture of group) {
      if (seen.has(fixture.playerA.id) || seen.has(fixture.playerB.id)) return [{ number: null, fixtures }];
      seen.add(fixture.playerA.id);
      seen.add(fixture.playerB.id);
    }
  }

  return [...byNumber.entries()].sort(([x], [y]) => x - y).map(([number, list]) => ({ number, fixtures: list }));
}

/** The number of the first matchday that still has an unplayed fixture, or null when all are played. */
export function currentMatchday(groups: Matchday<Pick<FixtureDTO, "position" | "playerA" | "playerB" | "score">>[]) {
  return groups.find((group) => group.fixtures.some((fixture) => fixture.score === null))?.number ?? null;
}
