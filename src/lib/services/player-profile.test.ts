import { describe, expect, it } from "vitest";
import { buildPlayerProfile, groupLabel } from "./player-profile";
import type { CupMatchDTO, FixtureDTO, PlayerDTO, SharedLeagueDTO } from "@/types";

const ann: PlayerDTO = { id: "ann", name: "Ann" };
const bob: PlayerDTO = { id: "bob", name: "Bob" };
const cid: PlayerDTO = { id: "cid", name: "Cid" };
const dan: PlayerDTO = { id: "dan", name: "Dan" };

const POINTS = { name: "Office", points_win: 3, points_draw: 1, points_loss: 0 };

const fixture = (
  position: number,
  playerA: PlayerDTO,
  playerB: PlayerDTO,
  score: FixtureDTO["score"] = null,
): FixtureDTO => ({ id: `m${position}`, position, playerA, playerB, score });

function league(fixtures: FixtureDTO[]): SharedLeagueDTO {
  return { league: POINTS, format: "league", players: [ann, bob, cid, dan], fixtures };
}

describe("buildPlayerProfile — league", () => {
  const shared = league([
    fixture(1, ann, dan, { a: 2, b: 0 }),
    fixture(2, bob, cid, { a: 1, b: 1 }),
    fixture(3, ann, cid, { a: 1, b: 1 }),
    fixture(4, dan, bob),
    fixture(5, bob, ann, { a: 3, b: 0 }),
    fixture(6, cid, dan),
  ]);

  it("returns null for a player outside the tournament", () => {
    expect(buildPlayerProfile(shared, "nobody")).toBeNull();
  });

  it("reads every result from the player's own side, in schedule order", () => {
    const profile = buildPlayerProfile(shared, "ann");
    expect(profile?.played.map((m) => [m.opponent?.name, m.score, m.outcome])).toEqual([
      ["Dan", { for: 2, against: 0 }, "W"],
      ["Cid", { for: 1, against: 1 }, "D"],
      // Ann is slot b here: Bob's 3 is Ann's "against".
      ["Bob", { for: 0, against: 3 }, "L"],
    ]);
    expect(profile?.form).toEqual(["W", "D", "L"]);
    expect(profile?.upcoming).toEqual([]);
    expect(profile?.knockout).toBeNull();
    expect(profile?.group).toBeNull();
  });

  it("carries the player's standing row and the matches still to play", () => {
    const profile = buildPlayerProfile(shared, "dan");
    expect(profile?.standing).toMatchObject({ played: 1, lost: 1, points: 0, goalsAgainst: 2 });
    expect(profile?.tableSize).toBe(4);
    expect(profile?.upcoming.map((m) => [m.position, m.opponent?.name, m.stage])).toEqual([
      [4, "Bob", "League"],
      [6, "Cid", "League"],
    ]);
  });

  it("keeps only the last five outcomes as form, oldest first", () => {
    const many = league(
      [1, 2, 3, 4, 5, 6, 7].map((position) =>
        fixture(position, ann, bob, position % 2 ? { a: 1, b: 0 } : { a: 0, b: 1 }),
      ),
    );
    expect(buildPlayerProfile(many, "ann")?.form).toEqual(["W", "L", "W", "L", "W"]);
  });
});

describe("buildPlayerProfile — cup", () => {
  const cupMatch = (
    position: number,
    round: number,
    playerA: PlayerDTO | null,
    playerB: PlayerDTO | null,
    score: CupMatchDTO["score"] = null,
  ): CupMatchDTO => ({ id: `c${position}`, position, round, playerA, playerB, score, nextMatchId: null });

  const cup = (matches: CupMatchDTO[]): SharedLeagueDTO => ({
    league: { ...POINTS, points_win: 0, points_draw: 0, points_loss: 0 },
    format: "cup",
    players: [ann, bob, cid, dan],
    fixtures: [],
    cupMatches: matches,
  });

  it("names the round a player went out in and labels knockout stages", () => {
    const shared = cup([
      cupMatch(1, 1, ann, dan, { a: 3, b: 1 }),
      cupMatch(2, 1, bob, cid, { a: 0, b: 2 }),
      cupMatch(3, 2, ann, cid),
    ]);
    expect(buildPlayerProfile(shared, "bob")?.knockout).toEqual({ kind: "eliminated", round: "Semi-finals" });
    const ann_ = buildPlayerProfile(shared, "ann");
    expect(ann_?.knockout).toEqual({ kind: "active" });
    expect(ann_?.standing).toBeNull();
    expect(ann_?.upcoming.map((m) => [m.stage, m.opponent?.name])).toEqual([["Final", "Cid"]]);
  });

  it("shows TBD opponents as null and crowns the final's winner", () => {
    const open = cup([cupMatch(1, 1, ann, dan), cupMatch(2, 1, bob, cid), cupMatch(3, 2, null, null)]);
    expect(buildPlayerProfile(open, "ann")?.upcoming.map((m) => m.opponent)).toEqual([dan]);

    const done = cup([
      cupMatch(1, 1, ann, dan, { a: 3, b: 1 }),
      cupMatch(2, 1, bob, cid, { a: 0, b: 2 }),
      cupMatch(3, 2, ann, cid, { a: 0, b: 1 }),
    ]);
    expect(buildPlayerProfile(done, "cid")?.knockout).toEqual({ kind: "champion" });
    expect(buildPlayerProfile(done, "ann")?.knockout).toEqual({ kind: "eliminated", round: "Final" });
  });
});

describe("buildPlayerProfile — groups", () => {
  const grouped = (players: PlayerDTO[], fixtures: FixtureDTO[], cupMatches: CupMatchDTO[]): SharedLeagueDTO => ({
    league: POINTS,
    format: "groups",
    players,
    fixtures,
    cupMatches,
  });
  const a1 = { ...ann, group: 1 };
  const a2 = { ...bob, group: 1 };
  const b1 = { ...cid, group: 2 };
  const b2 = { ...dan, group: 2 };

  it("ranks the player inside their own group and has no knockout status before the draw", () => {
    const shared = grouped(
      [a1, a2, b1, b2],
      [fixture(1, a1, a2, { a: 0, b: 1 }), fixture(2, b1, b2, { a: 5, b: 0 })],
      [{ id: "k1", position: 3, round: 1, playerA: null, playerB: null, score: null, nextMatchId: null }],
    );
    const profile = buildPlayerProfile(shared, "bob");
    expect(profile?.group).toBe("Group A");
    expect(profile?.tableSize).toBe(2);
    expect(profile?.standing?.rank).toBe(1);
    expect(profile?.played.map((m) => m.stage)).toEqual(["Group A"]);
    expect(profile?.knockout).toBeNull();
  });

  it("reports not-qualified once the knockout is drawn without the player", () => {
    const shared = grouped(
      [a1, a2, b1, b2],
      [fixture(1, a1, a2, { a: 0, b: 1 }), fixture(2, b1, b2, { a: 5, b: 0 })],
      [{ id: "k1", position: 3, round: 1, playerA: a2, playerB: b1, score: null, nextMatchId: null }],
    );
    expect(buildPlayerProfile(shared, "ann")?.knockout).toEqual({ kind: "not-qualified" });
    expect(buildPlayerProfile(shared, "bob")?.upcoming.map((m) => [m.stage, m.opponent?.name])).toEqual([
      ["Final", "Cid"],
    ]);
  });

  it("labels groups with letters", () => {
    expect([1, 2, 3, 4].map(groupLabel)).toEqual(["Group A", "Group B", "Group C", "Group D"]);
  });
});
