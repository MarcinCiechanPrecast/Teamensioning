import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leagueCleanup, signUpUser, type TestLeague, type TestUser } from "./fixtures";
import { anonClient } from "./supabase-test-env";

/**
 * Share-link reset (rotate_share_token) at the database. Expected outcomes come from the feature, not the SQL:
 * after a reset the old link reads and writes nothing, the new link works, scores survive, and only the owner can
 * reset. Every refusal has an owner read-back showing the token did not change.
 */
describe("share-link reset", () => {
  const leagues = leagueCleanup();
  let owner: TestUser;
  let otherUser: TestUser;

  beforeAll(async () => {
    [owner, otherUser] = await Promise.all([signUpUser(), signUpUser()]);
  });

  afterAll(() => leagues.run());

  const freshLeague = () => leagues.create(owner, ["Ania", "Bogdan", "Cezary"]);

  async function storedToken(league: TestLeague): Promise<string> {
    const { data, error } = await owner.client
      .from("tournaments")
      .select("share_token")
      .eq("id", league.tournamentId)
      .single();
    expect(error).toBeNull();
    return data?.share_token ?? "";
  }

  const read = (token: string) => anonClient().rpc("get_shared_league", { p_token: token });
  const write = (token: string, matchId: string) =>
    anonClient().rpc("submit_match_score", { p_token: token, p_match_id: matchId, p_score_a: 1, p_score_b: 0 });

  it("retires the old link, keeps the scores and makes the new link work", async () => {
    const league = await freshLeague();
    const [played, open] = league.matchIds;
    expect((await write(league.shareToken, played)).data).toEqual({ status: "created" });

    const { data, error } = await owner.client.rpc("rotate_share_token", { p_tournament_id: league.tournamentId });
    expect(error).toBeNull();
    expect(data).toEqual({ status: "rotated" });

    const newToken = await storedToken(league);
    expect(newToken).toMatch(/^[0-9a-f]{64}$/);
    expect(newToken).not.toBe(league.shareToken);

    // Old link: no read, no write.
    expect((await read(league.shareToken)).data).toBeNull();
    expect((await write(league.shareToken, open)).data).toEqual({ status: "not_found" });

    // New link: the earlier score is still there and a new one is accepted.
    const shared = (await read(newToken)).data as { matches: { id: string; score_a: number | null }[] };
    expect(shared.matches.find((m) => m.id === played)?.score_a).toBe(1);
    expect((await write(newToken, open)).data).toEqual({ status: "created" });
  });

  it("refuses another signed-in user and anon, leaving the token unchanged", async () => {
    const league = await freshLeague();

    const other = await otherUser.client.rpc("rotate_share_token", { p_tournament_id: league.tournamentId });
    expect(other.error).toBeNull();
    expect(other.data).toEqual({ status: "not_found" });

    const anon = await anonClient().rpc("rotate_share_token", { p_tournament_id: league.tournamentId });
    expect(anon.data).toBeNull();
    expect(anon.error?.code).toBe("42501");

    expect(await storedToken(league)).toBe(league.shareToken);
    expect((await read(league.shareToken)).data).not.toBeNull();
  });

  it("answers not_found for an unknown tournament", async () => {
    const { data, error } = await owner.client.rpc("rotate_share_token", {
      p_tournament_id: "00000000-0000-4000-8000-000000000000",
    });
    expect(error).toBeNull();
    expect(data).toEqual({ status: "not_found" });
  });
});
