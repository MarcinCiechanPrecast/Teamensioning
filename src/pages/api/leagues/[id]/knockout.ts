import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { errorFields, logServerEvent } from "@/lib/observability";
import { buildGroupViews, drawKnockout, isKnockoutDrawn } from "@/lib/services/group-stage";
import { KNOCKOUT_DRAWN_NOTICE, toSeedOutcome, type KnockoutErrorCode } from "@/lib/services/knockout-draw";
import { loadOrganizerLeague } from "@/lib/services/organizer-league";

/**
 * Draws the knockout of a group-stage tournament. The draw is computed here from the stored group results (never
 * taken from the form), then written once by seed_knockout, which re-checks ownership, completeness and the slots.
 */
export const POST: APIRoute = async (context) => {
  if (!context.locals.user) {
    return context.redirect("/auth/signin");
  }

  const id = context.params.id ?? "";
  const leaguePage = `/leagues/${encodeURIComponent(id)}`;
  const failWith = (code: KnockoutErrorCode) => context.redirect(`${leaguePage}?error=${code}`);
  const logContext = { leagueId: id, userId: context.locals.user.id };

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    logServerEvent("error", "supabase.not-configured", { route: "leagues.knockout" });
    return failWith("knockout-failed");
  }

  let loaded;
  try {
    loaded = await loadOrganizerLeague(supabase, id);
  } catch (error) {
    logServerEvent("error", "leagues.knockout.load", { ...logContext, ...errorFields(error) });
    return failWith("knockout-failed");
  }
  // Not the owner, deleted or not a group-stage tournament: the league page shows what is there.
  if (loaded?.format !== "groups" || !loaded.groupSettings) return context.redirect(leaguePage);
  if (isKnockoutDrawn(loaded.cupMatches)) return failWith("knockout-already-drawn");

  const groups = buildGroupViews({ league: loaded.league, players: loaded.players, fixtures: loaded.fixtures });
  const draw = drawKnockout(groups, loaded.groupSettings.advance, loaded.cupMatches);
  if (!draw) return failWith("groups-unfinished");

  const { data, error, status } = await supabase.rpc("seed_knockout", {
    p_tournament_id: loaded.league.id,
    p_slots: draw.map((match) => ({ position: match.position, a: match.a.id, b: match.b.id })),
  });
  const outcome = toSeedOutcome(data, error);

  if (outcome.kind === "seeded") return context.redirect(`${leaguePage}?notice=${KNOCKOUT_DRAWN_NOTICE}`);
  if (outcome.kind === "not-found") return context.redirect(leaguePage);
  if (outcome.code === "knockout-failed") {
    logServerEvent("error", "leagues.knockout.seed", { ...logContext, transportStatus: status, ...errorFields(error) });
  }
  return failWith(outcome.code);
};
