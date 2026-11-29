import { describe, expect, it } from "vitest";
import { generateFixtures } from "./fixtures";
import { currentMatchday, groupIntoMatchdays } from "./matchdays";
import type { FixtureDTO } from "@/types";

const player = (index: number) => ({ id: `p${index}`, name: `Player ${index}` });

/** Stored fixtures exactly as create_league writes them: generator order, position = index + 1. */
function storedLeague(playerCount: number): FixtureDTO[] {
  return generateFixtures(playerCount).map(({ a, b }, index) => ({
    id: `m${index + 1}`,
    position: index + 1,
    playerA: player(a),
    playerB: player(b),
    score: null,
  }));
}

describe("groupIntoMatchdays", () => {
  it.each(Array.from({ length: 18 }, (_, i) => i + 3))(
    "puts every player at most once per matchday and keeps every fixture (%i players)",
    (playerCount) => {
      const fixtures = storedLeague(playerCount);
      const groups = groupIntoMatchdays(fixtures, playerCount);

      // Even: n-1 matchdays of n/2; odd: n matchdays of (n-1)/2 (one player rests each matchday).
      const expectedDays = playerCount % 2 === 0 ? playerCount - 1 : playerCount;
      expect(groups.map((group) => group.number)).toEqual(Array.from({ length: expectedDays }, (_, i) => i + 1));
      expect(groups.flatMap((group) => group.fixtures)).toEqual(fixtures);
      for (const group of groups) {
        const ids = group.fixtures.flatMap((fixture) => [fixture.playerA.id, fixture.playerB.id]);
        expect(new Set(ids).size).toBe(ids.length);
        expect(group.fixtures).toHaveLength(Math.floor(playerCount / 2));
      }
    },
  );

  it("keeps matchday numbers of a filtered list and drops empty matchdays", () => {
    const fixtures = storedLeague(4); // 3 matchdays of 2
    const onlyPlayer0 = fixtures.filter((f) => f.playerA.id === "p0" || f.playerB.id === "p0");
    const groups = groupIntoMatchdays(onlyPlayer0, 4);
    expect(groups.map((group) => [group.number, group.fixtures.length])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
  });

  it("falls back to one ungrouped list when positions are not a circle-method schedule", () => {
    // 0-1 and 0-2 would share matchday 1 for 4 players: not a schedule this app ever stored.
    const fixtures: FixtureDTO[] = [
      { id: "a", position: 1, playerA: player(0), playerB: player(1), score: null },
      { id: "b", position: 2, playerA: player(0), playerB: player(2), score: null },
    ];
    expect(groupIntoMatchdays(fixtures, 4)).toEqual([{ number: null, fixtures }]);
  });

  it("returns nothing for no fixtures", () => {
    expect(groupIntoMatchdays([], 6)).toEqual([]);
  });
});

describe("currentMatchday", () => {
  it("is the first matchday with an unplayed fixture, null once everything is played", () => {
    const fixtures = storedLeague(4).map((fixture) =>
      fixture.position <= 3 ? { ...fixture, score: { a: 1, b: 0 } } : fixture,
    );
    // Positions 1-2 are matchday 1 (played), 3-4 matchday 2 (3 played, 4 not).
    expect(currentMatchday(groupIntoMatchdays(fixtures, 4))).toBe(2);

    const allPlayed = fixtures.map((fixture) => ({ ...fixture, score: { a: 0, b: 0 } }));
    expect(currentMatchday(groupIntoMatchdays(allPlayed, 4))).toBeNull();
  });
});
