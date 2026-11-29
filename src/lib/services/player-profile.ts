import { roundLabel } from "@/lib/services/bracket-view";
import { computeStandings } from "@/lib/services/standings";
import type { CupMatchDTO, FixtureDTO, PlayerDTO, SharedLeagueDTO, StandingDTO } from "@/types";

export type MatchOutcome = "W" | "D" | "L";

/** One match seen from the profile player's side. */
export interface ProfileMatch {
  id: string;
  position: number;
  /** "Matchday"-free label of where the match sits: "League", "Group A", or a knockout round name. */
  stage: string;
  /** Null while a knockout slot is still open (TBD). */
  opponent: PlayerDTO | null;
  /** The player's own goals first; null while unplayed. */
  score: { for: number; against: number } | null;
  outcome: MatchOutcome | null;
}

/** Where a player stands in a knockout: still in it, out in a named round, or the champion. */
export type KnockoutStatus =
  { kind: "champion" } | { kind: "eliminated"; round: string } | { kind: "active" } | { kind: "not-qualified" };

export interface PlayerProfile {
  player: PlayerDTO;
  /** Group label ("Group A"), only in the group-stage format. */
  group: string | null;
  /** League table row (or group table row); null for a cup. */
  standing: StandingDTO | null;
  /** How many players share the table the standing comes from. */
  tableSize: number;
  /** Played matches in schedule order (league/group first, then knockout rounds). */
  played: ProfileMatch[];
  /** Matches still to play, in schedule order. Knockout matches appear once the player sits in the slot. */
  upcoming: ProfileMatch[];
  /** Outcomes of the last five played matches, oldest first. */
  form: MatchOutcome[];
  /** Knockout status; null for a league. */
  knockout: KnockoutStatus | null;
}

const FORM_LENGTH = 5;

/** "Group A", "Group B", … for a 1-based group number. */
export function groupLabel(group: number): string {
  return `Group ${String.fromCharCode(64 + group)}`;
}

function outcomeOf(goalsFor: number, goalsAgainst: number): MatchOutcome {
  if (goalsFor > goalsAgainst) return "W";
  return goalsFor < goalsAgainst ? "L" : "D";
}

function fromSide(
  id: string,
  position: number,
  stage: string,
  isA: boolean,
  playerA: PlayerDTO | null,
  playerB: PlayerDTO | null,
  score: { a: number; b: number } | null,
): ProfileMatch {
  const own = score ? (isA ? { for: score.a, against: score.b } : { for: score.b, against: score.a }) : null;
  return {
    id,
    position,
    stage,
    opponent: isA ? playerB : playerA,
    score: own,
    outcome: own ? outcomeOf(own.for, own.against) : null,
  };
}

function leagueMatches(fixtures: FixtureDTO[], playerId: string, stage: string): ProfileMatch[] {
  return fixtures
    .filter((fixture) => fixture.playerA.id === playerId || fixture.playerB.id === playerId)
    .map((fixture) =>
      fromSide(
        fixture.id,
        fixture.position,
        stage,
        fixture.playerA.id === playerId,
        fixture.playerA,
        fixture.playerB,
        fixture.score,
      ),
    );
}

function knockoutMatches(matches: CupMatchDTO[], playerId: string): ProfileMatch[] {
  const totalRounds = Math.max(0, ...matches.map((match) => match.round));
  return matches
    .filter((match) => match.playerA?.id === playerId || match.playerB?.id === playerId)
    .sort((x, y) => x.position - y.position)
    .map((match) =>
      fromSide(
        match.id,
        match.position,
        roundLabel(match.round, totalRounds),
        match.playerA?.id === playerId,
        match.playerA,
        match.playerB,
        match.score,
      ),
    );
}

function knockoutStatus(matches: CupMatchDTO[], own: ProfileMatch[]): KnockoutStatus {
  if (own.length === 0) return { kind: "not-qualified" };
  const lost = own.find((match) => match.outcome === "L");
  if (lost) return { kind: "eliminated", round: lost.stage };
  const final = matches.reduce<CupMatchDTO | null>(
    (best, match) => (best === null || match.position > best.position ? match : best),
    null,
  );
  if (final && own.some((match) => match.id === final.id && match.outcome === "W")) return { kind: "champion" };
  return { kind: "active" };
}

/**
 * Builds the share-link profile of one player: their table row (league or own group), results from their side,
 * recent form, matches still to play and, for a cup or the knockout stage, how far they got.
 * Returns null when the player is not part of the tournament.
 */
export function buildPlayerProfile(shared: SharedLeagueDTO, playerId: string): PlayerProfile | null {
  const player = shared.players.find((candidate) => candidate.id === playerId);
  if (!player) return null;

  const isCup = shared.format === "cup";
  const groupNo = shared.format === "groups" ? (player.group ?? null) : null;
  const group = groupNo === null ? null : groupLabel(groupNo);

  const tablePlayers = groupNo === null ? shared.players : shared.players.filter((p) => p.group === groupNo);
  const standing = isCup
    ? null
    : (computeStandings({ league: shared.league, players: tablePlayers, fixtures: shared.fixtures }).find(
        (row) => row.player.id === playerId,
      ) ?? null);

  const tableMatches = isCup ? [] : leagueMatches(shared.fixtures, playerId, group ?? "League");
  const cupMatches = shared.cupMatches ?? [];
  const bracketMatches = shared.format === "league" ? [] : knockoutMatches(cupMatches, playerId);
  const all = [...tableMatches, ...bracketMatches];

  const played = all.filter((match) => match.score !== null);
  // A knockout match is "upcoming" once the player sits in it; the opponent may still be TBD.
  const upcoming = all.filter((match) => match.score === null);
  const form = played.slice(-FORM_LENGTH).flatMap((match) => (match.outcome ? [match.outcome] : []));

  let knockout: KnockoutStatus | null = null;
  if (isCup) knockout = knockoutStatus(cupMatches, bracketMatches);
  else if (shared.format === "groups" && cupMatches.some((m) => m.playerA !== null || m.playerB !== null)) {
    knockout = knockoutStatus(cupMatches, bracketMatches);
  }

  return { player, group, standing, tableSize: tablePlayers.length, played, upcoming, form, knockout };
}
