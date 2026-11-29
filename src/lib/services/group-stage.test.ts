import { describe, expect, it } from "vitest";
import {
  buildGroupViews,
  drawKnockout,
  generateGroupKnockout,
  generateGroupStage,
  isKnockoutDrawn,
  knockoutPlaceholders,
  sourceLabel,
} from "./group-stage";
import { groupIntoMatchdays } from "./matchdays";
import type { CupMatchDTO, FixtureDTO, PlayerDTO, SharedLeagueDTO } from "@/types";

const label = (s: { group: number; place: number } | undefined) => (s ? sourceLabel(s) : "none");

describe("generateGroupStage", () => {
  it.each([
    [6, 2],
    [7, 2],
    [12, 4],
    [13, 4],
    [20, 2],
    [20, 4],
  ])("deals %i players into %i groups and pairs everyone in a group exactly once", (players, groupCount) => {
    const plan = generateGroupStage(players, groupCount, 2);
    const sizes = Array.from({ length: groupCount }, (_, g) => plan.groups.filter((x) => x === g + 1).length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(3);

    const expected = sizes.reduce((sum, k) => sum + (k * (k - 1)) / 2, 0);
    expect(plan.fixtures).toHaveLength(expected);
    const keys = new Set(plan.fixtures.map(({ a, b }) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    expect(keys.size).toBe(expected);
    for (const { a, b } of plan.fixtures) expect(plan.groups[a]).toBe(plan.groups[b]);
  });

  it("keeps each group's fixtures contiguous and in circle-method matchday order", () => {
    const plan = generateGroupStage(8, 2, 1);
    const players: PlayerDTO[] = plan.groups.map((group, index) => ({ id: `p${index}`, name: `P${index}`, group }));
    const fixtures: FixtureDTO[] = plan.fixtures.map(({ a, b }, index) => ({
      id: `m${index + 1}`,
      position: index + 1,
      playerA: players[a],
      playerB: players[b],
      score: null,
    }));
    const groups = buildGroupViews({
      league: { name: "x", points_win: 3, points_draw: 1, points_loss: 0 },
      players,
      fixtures,
    });
    expect(groups.map((g) => [g.label, g.fixtures.length, g.positionOffset])).toEqual([
      ["Group A", 6, 0],
      ["Group B", 6, 6],
    ]);
    // Group B's matchdays are numbered 1..3 again and never repeat a player.
    const matchdays = groupIntoMatchdays(groups[1].fixtures, groups[1].players.length, groups[1].positionOffset);
    expect(matchdays.map((m) => m.number)).toEqual([1, 2, 3]);
  });

  it("refuses fields that cannot fill the groups and unsupported settings", () => {
    expect(() => generateGroupStage(5, 2, 1)).toThrow();
    expect(() => generateGroupStage(11, 4, 1)).toThrow();
    expect(() => generateGroupStage(21, 2, 1)).toThrow();
    expect(() => generateGroupStage(9, 3, 1)).toThrow();
    expect(() => generateGroupStage(9, 2, 3)).toThrow();
  });
});

describe("generateGroupKnockout", () => {
  it("crosses winners and runners-up of paired groups and keeps group winners A and B apart until the final", () => {
    const knockout = generateGroupKnockout(4, 2, 100);
    expect(knockout.map((m) => [m.position, m.round])).toEqual([
      [101, 1],
      [102, 1],
      [103, 1],
      [104, 1],
      [105, 2],
      [106, 2],
      [107, 3],
    ]);
    expect(knockout.filter((m) => m.sources).map((m) => [label(m.sources?.a), label(m.sources?.b)])).toEqual([
      ["Winner Group A", "Runner-up Group B"],
      ["Winner Group C", "Runner-up Group D"],
      ["Winner Group B", "Runner-up Group A"],
      ["Winner Group D", "Runner-up Group C"],
    ]);
    expect(knockout.map((m) => [m.nextPosition, m.nextSlot])).toEqual([
      [105, "a"],
      [105, "b"],
      [106, "a"],
      [106, "b"],
      [107, "a"],
      [107, "b"],
      [null, null],
    ]);
  });

  it("is a single final for two group winners", () => {
    const [final] = generateGroupKnockout(2, 1, 12);
    expect(final).toMatchObject({ round: 1, position: 13, nextPosition: null });
    expect([label(final.sources?.a), label(final.sources?.b)]).toEqual(["Winner Group A", "Winner Group B"]);
  });
});

describe("drawKnockout", () => {
  const league = { name: "Cup", points_win: 3, points_draw: 1, points_loss: 0 };

  /** 6 players in 2 groups, every group match played so that within a group the lower index always wins. */
  function finishedGroups() {
    const plan = generateGroupStage(6, 2, 2);
    const players: PlayerDTO[] = plan.groups.map((group, index) => ({ id: `p${index}`, name: `P${index}`, group }));
    const fixtures: FixtureDTO[] = plan.fixtures.map(({ a, b }, index) => ({
      id: `m${index + 1}`,
      position: index + 1,
      playerA: players[a],
      playerB: players[b],
      score: a < b ? { a: 1, b: 0 } : { a: 0, b: 1 },
    }));
    const knockout: CupMatchDTO[] = plan.knockout.map((m) => ({
      id: `k${m.position}`,
      position: m.position,
      round: m.round,
      playerA: null,
      playerB: null,
      score: null,
      nextMatchId: null,
    }));
    return { players, fixtures, knockout, groups: buildGroupViews({ league, players, fixtures }) };
  }

  it("puts each group's placed players into their crossed slots", () => {
    const { groups, knockout } = finishedGroups();
    // Snake for 6 into 2: groups [1,2,2,1,1,2] -> A = p0,p3,p4; B = p1,p2,p5.
    const draw = drawKnockout(groups, 2, knockout);
    expect(draw?.map((d) => [d.position, d.a.id, d.b.id])).toEqual([
      [7, "p0", "p2"],
      [8, "p1", "p3"],
    ]);
  });

  it("waits for every group match", () => {
    const { players, fixtures, knockout } = finishedGroups();
    const open = fixtures.map((f, i) => (i === 0 ? { ...f, score: null } : f));
    expect(drawKnockout(buildGroupViews({ league, players, fixtures: open }), 2, knockout)).toBeNull();
  });

  it("labels empty round-1 slots and knows when the draw happened", () => {
    const { knockout } = finishedGroups();
    expect(knockoutPlaceholders(2, 2, knockout)).toEqual({
      k7: { a: "Winner Group A", b: "Runner-up Group B" },
      k8: { a: "Winner Group B", b: "Runner-up Group A" },
    });
    expect(isKnockoutDrawn(knockout)).toBe(false);
    expect(isKnockoutDrawn([{ ...knockout[0], playerA: { id: "x", name: "X" } }])).toBe(true);
  });

  it("works on a SharedLeagueDTO shape", () => {
    const { players, fixtures } = finishedGroups();
    const shared: Pick<SharedLeagueDTO, "league" | "players" | "fixtures"> = { league, players, fixtures };
    expect(buildGroupViews(shared).every((g) => g.complete)).toBe(true);
  });
});
