import { snakeGroups } from "@/lib/services/entry-order";
import { generateFixtures } from "@/lib/services/fixtures";
import { groupLabel } from "@/lib/services/player-profile";
import { computeStandings } from "@/lib/services/standings";
import type { CupMatchDTO, FixtureDTO, FixturePair, PlayerDTO, SharedLeagueDTO, StandingDTO } from "@/types";

export const GROUP_COUNTS = [2, 4] as const;
export const GROUP_ADVANCE = [1, 2] as const;
export type GroupCount = (typeof GROUP_COUNTS)[number];
export type GroupAdvance = (typeof GROUP_ADVANCE)[number];

/** The smallest field for a group count: every group needs at least 3 players. */
export const minPlayersForGroups = (groupCount: number) => groupCount * 3;

/** A knockout slot filled from the group tables: the `place`-th (1-based) of group `group`. */
export interface GroupSource {
  group: number;
  place: number;
}

/** One knockout match of a group-stage tournament. Slots start empty; round-1 slots name their group source. */
export interface GroupKnockoutMatch {
  round: number;
  position: number;
  nextPosition: number | null;
  nextSlot: "a" | "b" | null;
  /** Round 1 only: where each slot's player comes from. */
  sources: { a: GroupSource; b: GroupSource } | null;
}

export interface GroupStagePlan {
  /** 1-based group of each player, by entry index (snake seeding). */
  groups: number[];
  /** In-group pairs (0-based entry indices), group A's round robin first, then B, …: stored at positions 1..F. */
  fixtures: FixturePair[];
  knockout: GroupKnockoutMatch[];
}

/**
 * Round-1 pairings of the knockout, crossing groups so group-mates can only meet again late:
 * one qualifier — A1–B1 (and C1–D1); two qualifiers — A1–B2, B1–A2 (with four groups A1–B2, C1–D2, B1–A2, D1–C2,
 * so the two halves of the bracket each hold one winner and one runner-up of every pair of groups).
 */
function firstRoundPairs(groupCount: number, advance: number): { a: GroupSource; b: GroupSource }[] {
  const pairs: { a: GroupSource; b: GroupSource }[] = [];
  const duos = Array.from({ length: groupCount / 2 }, (_, index) => [index * 2 + 1, index * 2 + 2]);
  if (advance === 1) {
    for (const [x, y] of duos) pairs.push({ a: { group: x, place: 1 }, b: { group: y, place: 1 } });
    return pairs;
  }
  for (const [x, y] of duos) pairs.push({ a: { group: x, place: 1 }, b: { group: y, place: 2 } });
  for (const [x, y] of duos) pairs.push({ a: { group: y, place: 1 }, b: { group: x, place: 2 } });
  return pairs;
}

/** Builds the knockout for `groupCount × advance` qualifiers, with positions continuing after `offset`. */
export function generateGroupKnockout(groupCount: number, advance: number, offset: number): GroupKnockoutMatch[] {
  const matches: GroupKnockoutMatch[] = [];
  const create = (round: number, sources: GroupKnockoutMatch["sources"]) => {
    const match: GroupKnockoutMatch = {
      round,
      position: offset + matches.length + 1,
      nextPosition: null,
      nextSlot: null,
      sources,
    };
    matches.push(match);
    return match;
  };

  let current = firstRoundPairs(groupCount, advance).map((pair) => create(1, pair));
  for (let round = 2; current.length > 1; round++) {
    const next: GroupKnockoutMatch[] = [];
    for (let index = 0; index < current.length; index += 2) {
      const match = create(round, null);
      current[index].nextPosition = match.position;
      current[index].nextSlot = "a";
      current[index + 1].nextPosition = match.position;
      current[index + 1].nextSlot = "b";
      next.push(match);
    }
    current = next;
  }
  return matches;
}

/**
 * Plans a group-stage tournament for `playerCount` players in entry (seed) order: snake groups, each group's
 * round robin (circle method, so matchdays work per group) and the knockout after it.
 */
export function generateGroupStage(playerCount: number, groupCount: number, advance: number): GroupStagePlan {
  if (
    !(GROUP_COUNTS as readonly number[]).includes(groupCount) ||
    !(GROUP_ADVANCE as readonly number[]).includes(advance)
  ) {
    throw new Error(`generateGroupStage: unsupported ${groupCount} groups / ${advance} qualifiers`);
  }
  if (!Number.isInteger(playerCount) || playerCount < minPlayersForGroups(groupCount) || playerCount > 20) {
    throw new Error(`generateGroupStage: ${playerCount} players cannot fill ${groupCount} groups`);
  }

  const groups = snakeGroups(playerCount, groupCount);
  const fixtures: FixturePair[] = [];
  for (let group = 1; group <= groupCount; group++) {
    const members = groups.flatMap((g, index) => (g === group ? [index] : []));
    for (const { a, b } of generateFixtures(members.length)) fixtures.push({ a: members[a], b: members[b] });
  }

  return { groups, fixtures, knockout: generateGroupKnockout(groupCount, advance, fixtures.length) };
}

/** "Winner Group A", "Runner-up Group B". */
export function sourceLabel(source: GroupSource): string {
  return `${source.place === 1 ? "Winner" : "Runner-up"} ${groupLabel(source.group)}`;
}

/** One group of a group-stage tournament, as the pages show it. */
export interface GroupView {
  group: number;
  label: string;
  players: PlayerDTO[];
  /** This group's fixtures, in stored order. */
  fixtures: FixtureDTO[];
  standings: StandingDTO[];
  /** Position before this group's first fixture: local matchday position = position - offset. */
  positionOffset: number;
  complete: boolean;
}

/** Splits a group-stage tournament into its groups with their tables. */
export function buildGroupViews(shared: Pick<SharedLeagueDTO, "league" | "players" | "fixtures">): GroupView[] {
  const numbers = [...new Set(shared.players.map((player) => player.group ?? 0))].filter((n) => n > 0);
  return numbers
    .sort((x, y) => x - y)
    .map((group) => {
      const players = shared.players.filter((player) => player.group === group);
      const ids = new Set(players.map((player) => player.id));
      const fixtures = shared.fixtures.filter((f) => ids.has(f.playerA.id) && ids.has(f.playerB.id));
      const first = Math.min(...fixtures.map((fixture) => fixture.position));
      return {
        group,
        label: groupLabel(group),
        players,
        fixtures,
        standings: computeStandings({ league: shared.league, players, fixtures }),
        positionOffset: Number.isFinite(first) ? first - 1 : 0,
        complete: fixtures.every((fixture) => fixture.score !== null),
      };
    });
}

/** True once at least one knockout slot holds a player (the draw has happened). */
export function isKnockoutDrawn(knockout: CupMatchDTO[]): boolean {
  return knockout.some((match) => match.playerA !== null || match.playerB !== null);
}

/** The knockout draw: one entry per round-1 match, with its players taken from the final group tables. */
export interface KnockoutDraw {
  position: number;
  a: PlayerDTO;
  b: PlayerDTO;
  sources: { a: GroupSource; b: GroupSource };
}

/**
 * Draws the knockout from the group tables: the player at each source's place (table order: points, goal difference,
 * goals for, then name) goes into its slot. Returns null when a group is unfinished or too small, or when the
 * stored knockout does not match the generated one.
 */
export function drawKnockout(
  groups: GroupView[],
  advance: number,
  knockout: Pick<CupMatchDTO, "position" | "round">[],
): KnockoutDraw[] | null {
  if (groups.length === 0 || groups.some((group) => !group.complete)) return null;
  const offset = Math.min(...knockout.map((match) => match.position)) - 1;
  const plan = generateGroupKnockout(groups.length, advance, offset);
  const storedRoundOne = new Set(knockout.filter((match) => match.round === 1).map((match) => match.position));

  const pick = (source: GroupSource) => groups.find((g) => g.group === source.group)?.standings[source.place - 1];
  const draw: KnockoutDraw[] = [];
  for (const match of plan) {
    if (!match.sources) continue;
    const a = pick(match.sources.a);
    const b = pick(match.sources.b);
    if (!a || !b || !storedRoundOne.has(match.position)) return null;
    draw.push({ position: match.position, a: a.player, b: b.player, sources: match.sources });
  }
  return draw.length === storedRoundOne.size ? draw : null;
}

/** Placeholder names for empty round-1 knockout slots ("Winner Group A"), keyed by match position. */
export function knockoutPlaceholders(
  groupCount: number,
  advance: number,
  knockout: Pick<CupMatchDTO, "id" | "position">[],
): Record<string, { a: string; b: string }> {
  if (knockout.length === 0) return {};
  const offset = Math.min(...knockout.map((match) => match.position)) - 1;
  const byPosition = new Map(knockout.map((match) => [match.position, match.id]));
  const labels: Record<string, { a: string; b: string }> = {};
  for (const match of generateGroupKnockout(groupCount, advance, offset)) {
    const id = byPosition.get(match.position);
    if (id && match.sources) labels[id] = { a: sourceLabel(match.sources.a), b: sourceLabel(match.sources.b) };
  }
  return labels;
}
