import type { Json } from "@/db/database.types";
import type { CupMatchDTO, FixtureDTO, PlayerDTO, SharedLeagueDTO } from "@/types";

/** A share token is 64 lowercase hex chars (enforced by the tournaments_share_token_check constraint). */
const SHARE_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isValidShareToken(token: string | undefined): token is string {
  return token !== undefined && SHARE_TOKEN_PATTERN.test(token);
}

/** The share-link URL of one player's profile page. */
export function playerProfilePath(token: string, playerId: string): string {
  return `/t/${token}/players/${encodeURIComponent(playerId)}`;
}

/**
 * Headers of every page under /t/<token>. The token is the only secret: keep the pages out of search indexes and
 * never leak the URL via Referer. "same-origin", not "no-referrer": no-referrer makes browsers send `Origin: null`
 * on the score form POST, which Astro's CSRF origin check rejects. Cross-origin requests still get no Referer.
 */
export function setSharePageHeaders(headers: Headers): void {
  headers.set("X-Robots-Tag", "noindex");
  headers.set("Referrer-Policy", "same-origin");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toPlayer(value: unknown, withGroup: boolean): PlayerDTO | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  if (!withGroup) return { id: value.id, name: value.name };
  return typeof value.group === "number" ? { id: value.id, name: value.name, group: value.group } : null;
}

/** Both null means unplayed (null); both numbers is a score; anything else is malformed (undefined). */
function toScore(a: unknown, b: unknown): FixtureDTO["score"] | undefined {
  if (a === null && b === null) return null;
  if (typeof a === "number" && typeof b === "number") return { a, b };
  return undefined;
}

/** The ids of fixtures that already have a stored score, for `filterFixturesByPlayer`. */
export function playedMatchIds(fixtures: FixtureDTO[]): Set<string> {
  return new Set(fixtures.filter((fixture) => fixture.score !== null).map((fixture) => fixture.id));
}

/**
 * Turns the get_shared_league RPC payload into a SharedLeagueDTO.
 *
 * Returns null for a null or malformed payload. A payload without `league.format` is a league.
 * League matches whose players are missing are dropped, like the owner page does; a cup keeps every
 * match in `cupMatches` with null for an open slot. The group format splits its matches: group matches (no round)
 * go to `fixtures`, knockout matches (with a round) to `cupMatches`; every player must carry a group.
 */
export function toSharedLeague(payload: Json | null | undefined): SharedLeagueDTO | null {
  if (!isRecord(payload)) return null;

  const { league, players, matches } = payload;
  if (
    !isRecord(league) ||
    typeof league.name !== "string" ||
    typeof league.points_win !== "number" ||
    typeof league.points_draw !== "number" ||
    typeof league.points_loss !== "number" ||
    !Array.isArray(players) ||
    !Array.isArray(matches)
  ) {
    return null;
  }

  const format = league.format === "cup" || league.format === "groups" ? league.format : "league";
  const groupSettings =
    format === "groups" && typeof league.group_count === "number" && typeof league.group_advance === "number"
      ? { count: league.group_count, advance: league.group_advance }
      : null;
  if (format === "groups" && !groupSettings) return null;

  const playerList: PlayerDTO[] = [];
  for (const raw of players) {
    const player = toPlayer(raw, format === "groups");
    if (!player) return null;
    playerList.push(player);
  }
  const playersById = new Map(playerList.map((player) => [player.id, player]));

  const fixtures: FixtureDTO[] = [];
  const cupMatches: CupMatchDTO[] = [];
  for (const raw of matches) {
    if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.position !== "number") return null;
    // Knockout matches (every cup match, the group format's matches with a round) can have an open (null) slot.
    const isKnockout = format === "cup" || (format === "groups" && typeof raw.round === "number");
    const slotOk = (value: unknown) => typeof value === "string" || (isKnockout && value === null);
    if (!slotOk(raw.player_a_id) || !slotOk(raw.player_b_id)) return null;
    const score = toScore(raw.score_a, raw.score_b);
    if (score === undefined) return null;
    const playerA = typeof raw.player_a_id === "string" ? playersById.get(raw.player_a_id) : undefined;
    const playerB = typeof raw.player_b_id === "string" ? playersById.get(raw.player_b_id) : undefined;
    if (playerA && playerB && !(format === "groups" && isKnockout)) {
      fixtures.push({ id: raw.id, position: raw.position, playerA, playerB, score });
    }

    if (isKnockout) {
      if (typeof raw.round !== "number") return null;
      // A named player that is not in the players list is malformed, not an open slot.
      if ((typeof raw.player_a_id === "string" && !playerA) || (typeof raw.player_b_id === "string" && !playerB)) {
        return null;
      }
      cupMatches.push({
        id: raw.id,
        position: raw.position,
        round: raw.round,
        playerA: playerA ?? null,
        playerB: playerB ?? null,
        score,
        nextMatchId: typeof raw.next_match_id === "string" ? raw.next_match_id : null,
      });
    }
  }

  return {
    league: {
      name: league.name,
      points_win: league.points_win,
      points_draw: league.points_draw,
      points_loss: league.points_loss,
    },
    format,
    players: playerList,
    fixtures,
    ...(format !== "league" ? { cupMatches } : {}),
    ...(groupSettings ? { groupSettings } : {}),
  };
}

/**
 * Resolves a raw `?player=` value to a player id that exists in the league, or null for "no filter".
 * An unknown id is treated as no filter.
 */
export function resolvePlayerFilter(players: PlayerDTO[], rawPlayerId: string | null | undefined): string | null {
  if (!rawPlayerId) return null;
  return players.some((player) => player.id === rawPlayerId) ? rawPlayerId : null;
}

/**
 * Returns the unplayed fixtures involving `playerId` (as playerA or playerB), in their original order.
 * A null `playerId` returns all unplayed fixtures. Use `resolvePlayerFilter` first to drop unknown ids.
 */
export function filterFixturesByPlayer(
  fixtures: FixtureDTO[],
  playerId: string | null,
  playedMatchIds: ReadonlySet<string> = new Set(),
): FixtureDTO[] {
  return fixtures.filter(
    (fixture) =>
      !playedMatchIds.has(fixture.id) &&
      (playerId === null || fixture.playerA.id === playerId || fixture.playerB.id === playerId),
  );
}
