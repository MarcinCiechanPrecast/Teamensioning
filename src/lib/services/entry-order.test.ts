import { describe, expect, it } from "vitest";
import { generateBracket } from "./bracket";
import { generateFixtures } from "./fixtures";
import { groupsEntryOrder, recoverEntryOrder, snakeGroups, type StoredSlots } from "./entry-order";
import type { PlayerDTO } from "@/types";

/** Entry order Zed, Amy, Kim, … — deliberately not alphabetical, so name order can never pass by accident. */
const NAMES = ["Zed", "Amy", "Kim", "Bea", "Yan", "Cal", "Xia", "Dov"];
const entered = (count: number): PlayerDTO[] => NAMES.slice(0, count).map((name) => ({ id: `id-${name}`, name }));
/** The players as the database returns them: in no particular order. */
const shuffled = (players: PlayerDTO[]) => [...players].reverse();

function storedLeague(players: PlayerDTO[]): StoredSlots[] {
  return generateFixtures(players.length).map(({ a, b }, index) => ({
    position: index + 1,
    playerAId: players[a].id,
    playerBId: players[b].id,
  }));
}

function storedCup(players: PlayerDTO[]): StoredSlots[] {
  return generateBracket(players.length).map((match) => ({
    position: match.position,
    playerAId: match.a === null ? null : players[match.a].id,
    playerBId: match.b === null ? null : players[match.b].id,
  }));
}

describe("recoverEntryOrder", () => {
  it.each([3, 4, 5, 8])("recovers a league's entry order from its fixtures (%i players)", (count) => {
    const players = entered(count);
    expect(recoverEntryOrder("league", shuffled(players), storedLeague(players))).toEqual(players);
  });

  it.each([3, 5, 6, 8])("recovers a cup's seeding from its starting slots (%i players)", (count) => {
    const players = entered(count);
    expect(recoverEntryOrder("cup", shuffled(players), storedCup(players))).toEqual(players);
  });

  it("ignores slots filled later by winner advancement", () => {
    const players = entered(5);
    const stored = storedCup(players);
    // Fill every open slot with some winner, as advancement would.
    const advanced = stored.map((match) => ({
      ...match,
      playerAId: match.playerAId ?? players[3].id,
      playerBId: match.playerBId ?? players[0].id,
    }));
    expect(recoverEntryOrder("cup", shuffled(players), advanced)).toEqual(players);
  });

  it("falls back to name order when the stored schedule is not the generated one", () => {
    const players = entered(4);
    const stored = storedLeague(players);
    const swapped = stored.map((match, index) => (index === 0 ? { ...match, playerAId: players[1].id } : match));
    expect(recoverEntryOrder("league", shuffled(players), swapped).map((p) => p.name)).toEqual([
      "Amy",
      "Bea",
      "Kim",
      "Zed",
    ]);
    expect(recoverEntryOrder("league", players, []).map((p) => p.name)).toEqual(["Amy", "Bea", "Kim", "Zed"]);
  });
});

describe("snakeGroups", () => {
  it("deals seeds back and forth across the groups", () => {
    expect(snakeGroups(8, 2)).toEqual([1, 2, 2, 1, 1, 2, 2, 1]);
    expect(snakeGroups(13, 4)).toEqual([1, 2, 3, 4, 4, 3, 2, 1, 1, 2, 3, 4, 4]);
  });
});

describe("groupsEntryOrder", () => {
  it("rebuilds an order that snake-deals every player back into their own group", () => {
    const groups = snakeGroups(7, 2);
    const players = entered(7).map((player, index) => ({ ...player, group: groups[index] }));
    const order = groupsEntryOrder(shuffled(players));
    const regrouped = snakeGroups(order.length, 2);
    expect(order.map((player, index) => [player.name, regrouped[index]])).toEqual(
      expect.arrayContaining(players.map((player) => [player.name, player.group])),
    );
    expect(order).toHaveLength(7);
  });

  it("falls back to name order without groups", () => {
    expect(groupsEntryOrder(entered(3)).map((p) => p.name)).toEqual(["Amy", "Kim", "Zed"]);
  });
});
