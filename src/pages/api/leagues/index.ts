import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { errorFields, logServerEvent } from "@/lib/observability";
import { generateBracket } from "@/lib/services/bracket";
import { generateFixtures } from "@/lib/services/fixtures";
import { generateGroupStage } from "@/lib/services/group-stage";
import { createTournamentSchema } from "@/lib/validation/league";

function formString(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

export const POST: APIRoute = async (context) => {
  const failWith = (message: string) => context.redirect(`/leagues/new?error=${encodeURIComponent(message)}`);

  if (!context.locals.user) {
    return context.redirect("/auth/signin");
  }

  const form = await context.request.formData();
  // A missing or unknown format means league, so a post from an old form keeps working.
  const rawFormat = formString(form.get("format"));
  const format = rawFormat === "cup" || rawFormat === "groups" ? rawFormat : "league";
  const parsed = createTournamentSchema.safeParse({
    format,
    name: formString(form.get("name")),
    pointsWin: formString(form.get("pointsWin")),
    pointsDraw: formString(form.get("pointsDraw")),
    pointsLoss: formString(form.get("pointsLoss")),
    groupCount: formString(form.get("groupCount")),
    groupAdvance: formString(form.get("groupAdvance")),
    players: form
      .getAll("players")
      .map(formString)
      .filter((player) => player.trim() !== ""),
  });

  if (!parsed.success) {
    return failWith(parsed.error.issues[0]?.message ?? "Invalid league data");
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    logServerEvent("error", "supabase.not-configured", { route: "leagues.create" });
    return failWith("Supabase is not configured");
  }

  const input = parsed.data;
  const userId = context.locals.user.id;
  const logCreateFailure = (error: unknown, transportStatus: number) => {
    logServerEvent("error", "leagues.create", {
      format: input.format,
      userId,
      playerCount: input.players.length,
      transportStatus,
      ...errorFields(error),
    });
  };

  if (input.format === "cup") {
    // Re-map to the snake_case plain objects the RPC reads; BracketMatch is not assignable to the Json type.
    const bracket = generateBracket(input.players.length).map((match) => ({
      round: match.round,
      position: match.position,
      a: match.a,
      b: match.b,
      next_position: match.nextPosition,
      next_slot: match.nextSlot,
    }));

    const {
      data: cupId,
      error: cupError,
      status: cupStatus,
    } = await supabase.rpc("create_cup", {
      p_name: input.name,
      p_players: input.players,
      p_bracket: bracket,
    });

    if (cupError) {
      logCreateFailure(cupError, cupStatus);
      return failWith(cupError.code === "23505" ? "Player names must be unique" : cupError.message);
    }

    return context.redirect(`/leagues/${cupId}`);
  }

  if (input.format === "groups") {
    const plan = generateGroupStage(input.players.length, input.groupCount, input.groupAdvance);
    // Re-map to plain snake_case objects: the generator's interfaces are not assignable to the RPC's Json type.
    const {
      data: groupsId,
      error: groupsError,
      status: groupsStatus,
    } = await supabase.rpc("create_groups", {
      p_name: input.name,
      p_points_win: input.pointsWin,
      p_points_draw: input.pointsDraw,
      p_points_loss: input.pointsLoss,
      p_players: input.players,
      p_groups: plan.groups,
      p_group_count: input.groupCount,
      p_group_advance: input.groupAdvance,
      p_fixtures: plan.fixtures.map(({ a, b }) => ({ a, b })),
      p_bracket: plan.knockout.map((match) => ({
        round: match.round,
        position: match.position,
        next_position: match.nextPosition,
        next_slot: match.nextSlot,
      })),
    });

    if (groupsError) {
      logCreateFailure(groupsError, groupsStatus);
      return failWith(groupsError.code === "23505" ? "Player names must be unique" : groupsError.message);
    }

    return context.redirect(`/leagues/${groupsId}`);
  }

  const { name, pointsWin, pointsDraw, pointsLoss, players } = input;
  // Re-map to plain object literals: the FixturePair interface is not assignable to the RPC's Json type.
  const fixtures = generateFixtures(players.length).map(({ a, b }) => ({ a, b }));

  const {
    data: tournamentId,
    error,
    status: leagueStatus,
  } = await supabase.rpc("create_league", {
    p_name: name,
    p_points_win: pointsWin,
    p_points_draw: pointsDraw,
    p_points_loss: pointsLoss,
    p_players: players,
    p_fixtures: fixtures,
  });

  if (error) {
    logCreateFailure(error, leagueStatus);
    return failWith(error.code === "23505" ? "Player names must be unique" : error.message);
  }

  return context.redirect(`/leagues/${tournamentId}`);
};
