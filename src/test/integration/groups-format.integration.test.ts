import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateGroupStage } from "@/lib/services/group-stage";
import { deleteLeagueAs, signUpUser, type TestUser } from "./fixtures";
import { anonClient } from "./supabase-test-env";

/**
 * Phase 5 of tournament-features at the database, as anon and as two signed-in users: the `groups` format
 * (create_groups), the knockout draw (seed_knockout), the knockout branch of the anonymous score write and the
 * group-correction lock once the knockout is drawn.
 *
 * Six players in entry order Ann, Bob, Cid, Dan, Eve, Fay go into 2 groups by snake seeding:
 * Group A = Ann, Dan, Eve; Group B = Bob, Cid, Fay. Each group plays 3 matches (positions 1..6), then the
 * knockout of 2 × 2 = 4 qualifiers: two semi-finals (positions 7, 8) feeding the final (position 9).
 */

const NAMES = ["Ann", "Bob", "Cid", "Dan", "Eve", "Fay"];
const GROUP_COUNT = 2;
const ADVANCE = 2;

interface StoredMatch {
  id: string;
  position: number;
  round: number | null;
  playerAId: string | null;
  playerBId: string | null;
}

interface TestGroups {
  tournamentId: string;
  shareToken: string;
  playerIds: Record<string, string>;
  matches: StoredMatch[];
}

function createPayload(name: string) {
  const plan = generateGroupStage(NAMES.length, GROUP_COUNT, ADVANCE);
  return {
    p_name: name,
    p_points_win: 3,
    p_points_draw: 1,
    p_points_loss: 0,
    p_players: NAMES,
    p_groups: plan.groups,
    p_group_count: GROUP_COUNT,
    p_group_advance: ADVANCE,
    p_fixtures: plan.fixtures.map(({ a, b }) => ({ a, b })),
    p_bracket: plan.knockout.map((match) => ({
      round: match.round,
      position: match.position,
      next_position: match.nextPosition,
      next_slot: match.nextSlot,
    })),
  };
}

async function readMatches(owner: TestUser, tournamentId: string): Promise<StoredMatch[]> {
  const { data, error } = await owner.client
    .from("matches")
    .select("id, position, round, player_a_id, player_b_id")
    .eq("tournament_id", tournamentId)
    .order("position");
  if (error) throw new Error(`readMatches: ${error.message}`, { cause: error });
  return data.map((m) => ({
    id: m.id,
    position: m.position,
    round: m.round,
    playerAId: m.player_a_id,
    playerBId: m.player_b_id,
  }));
}

async function createGroupsAs(owner: TestUser): Promise<TestGroups> {
  const { data: tournamentId, error } = await owner.client.rpc(
    "create_groups",
    createPayload(`IT groups ${randomUUID().slice(0, 8)}`),
  );
  if (error) throw new Error(`createGroupsAs: ${error.message}`, { cause: error });

  const { data: tournament, error: tournamentError } = await owner.client
    .from("tournaments")
    .select("share_token")
    .eq("id", tournamentId)
    .single();
  if (tournamentError) throw new Error(`createGroupsAs (token): ${tournamentError.message}`);
  const { data: players, error: playersError } = await owner.client
    .from("players")
    .select("id, name")
    .eq("tournament_id", tournamentId);
  if (playersError) throw new Error(`createGroupsAs (players): ${playersError.message}`);

  return {
    tournamentId,
    shareToken: tournament.share_token,
    playerIds: Object.fromEntries(players.map((p) => [p.name, p.id])),
    matches: await readMatches(owner, tournamentId),
  };
}

const at = (groups: TestGroups, position: number) => {
  const found = groups.matches.find((m) => m.position === position);
  if (!found) throw new Error(`no match at position ${position}`);
  return found;
};

async function enterScore(groups: TestGroups, position: number, scoreA: number, scoreB: number): Promise<string> {
  const { data, error } = await anonClient().rpc("submit_match_score", {
    p_token: groups.shareToken,
    p_match_id: at(groups, position).id,
    p_score_a: scoreA,
    p_score_b: scoreB,
  });
  if (error) throw new Error(`enterScore: ${error.message}`, { cause: error });
  return (data as { status: string }).status;
}

describe("group stage → knockout at the database (tournament-features p5)", () => {
  const created: { owner: TestUser; tournamentId: string }[] = [];
  let owner: TestUser;
  let otherUser: TestUser;
  let groups: TestGroups;

  /** Semi-finals: Ann (A1) vs Fay (B2), Bob (B1) vs Dan (A2). The database trusts the owner's placement maths. */
  const slots = () => [
    { position: 7, a: groups.playerIds.Ann, b: groups.playerIds.Fay },
    { position: 8, a: groups.playerIds.Bob, b: groups.playerIds.Dan },
  ];
  const seed = (client: TestUser["client"]) =>
    client.rpc("seed_knockout", { p_tournament_id: groups.tournamentId, p_slots: slots() });

  beforeAll(async () => {
    [owner, otherUser] = await Promise.all([signUpUser(), signUpUser()]);
    groups = await createGroupsAs(owner);
    created.push({ owner, tournamentId: groups.tournamentId });
  });

  afterAll(async () => {
    await Promise.all(created.map(({ owner: o, tournamentId }) => deleteLeagueAs(o, tournamentId)));
  });

  it("stores 6 group matches without a round and an empty 3-match knockout", () => {
    const groupMatches = groups.matches.filter((m) => m.round === null);
    const knockout = groups.matches.filter((m) => m.round !== null);

    expect(groupMatches.map((m) => m.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(knockout.map((m) => [m.position, m.round])).toEqual([
      [7, 1],
      [8, 1],
      [9, 2],
    ]);
    expect(knockout.every((m) => m.playerAId === null && m.playerBId === null)).toBe(true);
  });

  it("refuses a fixture pairing players of different groups (22023), and nothing is stored", async () => {
    const name = `IT refused groups ${randomUUID().slice(0, 8)}`;
    const payload = createPayload(name);
    // Ann (index 0, group A) vs Bob (index 1, group B) replaces the first in-group pair.
    const result = await owner.client.rpc("create_groups", {
      ...payload,
      p_fixtures: [{ a: 0, b: 1 }, ...payload.p_fixtures.slice(1)],
    });

    expect(result.error?.code).toBe("22023");
    const { data } = await owner.client.from("tournaments").select("id").eq("name", name);
    expect(data ?? []).toHaveLength(0);
  });

  it("refuses to draw the knockout while a group match is unplayed", async () => {
    const result = await seed(owner.client);

    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: "groups_unfinished" });
  });

  it("lets a link holder score every group match", async () => {
    for (const position of [1, 2, 3, 4, 5, 6]) {
      expect(await enterScore(groups, position, 2, 1)).toBe("created");
    }
  });

  it("answers not_found to another user and permission denied to anon", async () => {
    const byOther = await seed(otherUser.client);
    const byAnon = await seed(anonClient());

    expect(byOther.data).toEqual({ status: "not_found" });
    expect(byAnon.error?.code).toBe("42501");
    const knockout = (await readMatches(owner, groups.tournamentId)).filter((m) => m.round !== null);
    expect(knockout.every((m) => m.playerAId === null && m.playerBId === null)).toBe(true);
  });

  it("seeds the knockout once, then answers already_seeded", async () => {
    const first = await seed(owner.client);
    const second = await seed(owner.client);

    expect(first.data).toEqual({ status: "seeded" });
    expect(second.data).toEqual({ status: "already_seeded" });
    groups.matches = await readMatches(owner, groups.tournamentId);
    expect([at(groups, 7).playerAId, at(groups, 7).playerBId]).toEqual([groups.playerIds.Ann, groups.playerIds.Fay]);
    expect([at(groups, 8).playerAId, at(groups, 8).playerBId]).toEqual([groups.playerIds.Bob, groups.playerIds.Dan]);
  });

  it("refuses a group-result correction once the knockout is drawn (groups_knockout_started)", async () => {
    const { data, error } = await owner.client
      .from("results")
      .update({ score_a: 0, score_b: 5 })
      .eq("match_id", at(groups, 1).id)
      .select();

    expect(data).toBeNull();
    expect(error?.message).toContain("groups_knockout_started");
    const { data: stored } = await owner.client
      .from("results")
      .select("score_a, score_b")
      .eq("match_id", at(groups, 1).id)
      .single();
    expect(stored).toEqual({ score_a: 2, score_b: 1 });
  });

  it("refuses a knockout draw and moves the winner on to the final", async () => {
    expect(await enterScore(groups, 7, 1, 1)).toBe("draw_not_allowed");
    expect(await enterScore(groups, 7, 3, 0)).toBe("created");

    groups.matches = await readMatches(owner, groups.tournamentId);
    expect(at(groups, 9).playerAId).toBe(groups.playerIds.Ann);
    expect(at(groups, 9).playerBId).toBeNull();
  });

  it("exposes the group settings and every player's group on the share link", async () => {
    const { data, error } = await anonClient().rpc("get_shared_league", { p_token: groups.shareToken });

    expect(error).toBeNull();
    const shared = data as {
      league: { format: string; group_count: number; group_advance: number };
      players: { name: string; group: number }[];
    };
    expect(shared.league).toMatchObject({ format: "groups", group_count: 2, group_advance: 2 });
    expect(Object.fromEntries(shared.players.map((p) => [p.name, p.group]))).toEqual({
      Ann: 1,
      Bob: 2,
      Cid: 2,
      Dan: 1,
      Eve: 1,
      Fay: 2,
    });
  });
});
