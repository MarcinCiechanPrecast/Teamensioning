import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import type { CupMatchDTO, FixtureDTO, PlayerDTO, TournamentDTO, TournamentFormat } from "@/types";

// PostgREST answers a malformed uuid with 22P02; to the organizer that is simply "not found".
const INVALID_TEXT_REPRESENTATION = "22P02";

/** A tournament as its owner sees it, read through RLS. */
export interface OrganizerLeague {
  league: TournamentDTO;
  shareToken: string;
  format: TournamentFormat;
  players: PlayerDTO[];
  /** League matches, or the group matches of the group format (both players known). */
  fixtures: FixtureDTO[];
  /** Cup: every match. Group format: the knockout. Open slots included. Empty for a league. */
  cupMatches: CupMatchDTO[];
  /** Group format only. */
  groupSettings: { count: number; advance: number } | null;
}

/**
 * Loads one of the signed-in organizer's tournaments. RLS only returns the organizer's own rows, so "not the owner",
 * "deleted" and a malformed id all come back as null. Other database errors throw.
 */
export async function loadOrganizerLeague(
  supabase: SupabaseClient<Database>,
  id: string | undefined,
): Promise<OrganizerLeague | null> {
  if (!id) return null;

  const { data: league, error: leagueError } = await supabase
    .from("tournaments")
    .select("id, name, format, points_win, points_draw, points_loss, created_at, group_count, group_advance")
    .eq("id", id)
    .maybeSingle();

  if (leagueError) {
    if (leagueError.code === INVALID_TEXT_REPRESENTATION) return null;
    throw new Error(leagueError.message);
  }
  if (!league) return null;

  // Selected separately so TournamentDTO never carries the token.
  const { data: tokenRow, error: tokenError } = await supabase
    .from("tournaments")
    .select("share_token")
    .eq("id", league.id)
    .single();
  if (tokenError) throw new Error(tokenError.message);

  const [playersResult, matchesResult] = await Promise.all([
    supabase.from("players").select("id, name, group_no").eq("tournament_id", league.id),
    supabase
      .from("matches")
      .select("id, position, round, next_match_id, player_a_id, player_b_id, results(score_a, score_b)")
      .eq("tournament_id", league.id)
      .order("position", { ascending: true }),
  ]);

  if (playersResult.error) throw new Error(playersResult.error.message);
  if (matchesResult.error) throw new Error(matchesResult.error.message);

  const format: TournamentFormat = league.format === "cup" || league.format === "groups" ? league.format : "league";
  const players: PlayerDTO[] = playersResult.data
    .map((player) =>
      format === "groups"
        ? { id: player.id, name: player.name, group: player.group_no }
        : { id: player.id, name: player.name },
    )
    .sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id));
  const playersById = new Map<string, PlayerDTO>(players.map((player) => [player.id, player]));

  const fixtures: FixtureDTO[] = [];
  const cupMatches: CupMatchDTO[] = [];
  for (const match of matchesResult.data) {
    const playerA = match.player_a_id ? (playersById.get(match.player_a_id) ?? null) : null;
    const playerB = match.player_b_id ? (playersById.get(match.player_b_id) ?? null) : null;
    // results is one-to-one with matches: an object once played, null before.
    const score = match.results ? { a: match.results.score_a, b: match.results.score_b } : null;
    const isKnockout = format === "cup" || (format === "groups" && match.round !== null);

    if (isKnockout) {
      cupMatches.push({
        id: match.id,
        position: match.position,
        round: match.round ?? 1,
        playerA,
        playerB,
        score,
        nextMatchId: match.next_match_id,
      });
    }
    // A cup is rendered from cupMatches; league and group matches always have both players.
    if (format !== "cup" && !isKnockout && playerA && playerB) {
      fixtures.push({ id: match.id, position: match.position, playerA, playerB, score });
    }
  }

  return {
    league: {
      id: league.id,
      name: league.name,
      points_win: league.points_win,
      points_draw: league.points_draw,
      points_loss: league.points_loss,
      created_at: league.created_at,
    },
    shareToken: tokenRow.share_token,
    format,
    players,
    fixtures,
    cupMatches,
    groupSettings:
      format === "groups" && league.group_count !== null && league.group_advance !== null
        ? { count: league.group_count, advance: league.group_advance }
        : null,
  };
}
