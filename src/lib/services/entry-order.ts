import { generateBracket } from "@/lib/services/bracket";
import { generateFixtures } from "@/lib/services/fixtures";
import type { PlayerDTO, TournamentFormat } from "@/types";

/** A stored match as read by the owner: its position and the player ids in its two slots. */
export interface StoredSlots {
  position: number;
  playerAId: string | null;
  playerBId: string | null;
}

const byName = (players: PlayerDTO[]) =>
  [...players].sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id));

/**
 * Recovers the order players were entered in when the tournament was created (`players` has no order column).
 *
 * The generators are deterministic, so generator index i ↔ stored slot: a league's fixture pair at index k is the
 * match at position k + 1; a cup's non-null generator slots are the starting slots, which winner advancement never
 * rewrites. For the group format the order is rebuilt from the groups (see `groupsEntryOrder`).
 * Anything inconsistent (a stored schedule this app did not generate) falls back to name order.
 */
export function recoverEntryOrder(format: TournamentFormat, players: PlayerDTO[], matches: StoredSlots[]): PlayerDTO[] {
  const n = players.length;
  if (format === "groups") return groupsEntryOrder(players);
  if (n < 3 || n > 20) return byName(players);

  const byPosition = new Map(matches.map((match) => [match.position, match]));
  const indexToId = new Map<number, string>();
  const assign = (index: number | null, playerId: string | null | undefined): boolean => {
    if (index === null) return true;
    if (!playerId) return false;
    const known = indexToId.get(index);
    if (known !== undefined) return known === playerId;
    indexToId.set(index, playerId);
    return true;
  };

  const slots =
    format === "cup"
      ? generateBracket(n).map((match) => ({ position: match.position, a: match.a, b: match.b }))
      : generateFixtures(n).map((pair, index) => ({ position: index + 1, a: pair.a, b: pair.b }));

  for (const slot of slots) {
    const stored = byPosition.get(slot.position);
    if (!stored || !assign(slot.a, stored.playerAId) || !assign(slot.b, stored.playerBId)) return byName(players);
  }

  const playersById = new Map(players.map((player) => [player.id, player]));
  const ordered = Array.from({ length: n }, (_, index) => playersById.get(indexToId.get(index) ?? ""));
  if (ordered.some((player) => player === undefined) || new Set(ordered).size !== n) return byName(players);
  return ordered as PlayerDTO[];
}

/**
 * Snake order of group numbers for `playerCount` players in `groupCount` groups: entry index i joins group
 * `snakeGroups(n, g)[i]` (1-based). Seeds 1..g go to groups 1..g, seeds g+1..2g back from g to 1, and so on.
 */
export function snakeGroups(playerCount: number, groupCount: number): number[] {
  return Array.from({ length: playerCount }, (_, index) => {
    const lap = Math.floor(index / groupCount);
    const offset = index % groupCount;
    return lap % 2 === 0 ? offset + 1 : groupCount - offset;
  });
}

/**
 * An entry order that puts every player back into their own group under `snakeGroups`: walk the snake and take the
 * next player (by name) of the group it asks for. Players without a group fall back to name order.
 */
export function groupsEntryOrder(players: PlayerDTO[]): PlayerDTO[] {
  const groups = new Map<number, PlayerDTO[]>();
  for (const player of byName(players)) {
    if (!player.group) return byName(players);
    groups.set(player.group, [...(groups.get(player.group) ?? []), player]);
  }
  const groupCount = groups.size;
  const order: PlayerDTO[] = [];
  for (const group of snakeGroups(players.length, groupCount)) {
    const next = groups.get(group)?.shift();
    if (!next) return byName(players);
    order.push(next);
  }
  return order;
}
