import type { AstroCookies } from "astro";
import { createClient } from "@/lib/supabase";
import { isValidShareToken, toSharedLeague } from "@/lib/services/shared-league";
import type { SharedLeagueDTO } from "@/types";

/**
 * Loads a tournament through its share token, as anon (get_shared_league is the only anonymous read path).
 * A malformed token never reaches the database and looks exactly like an unknown one: both return null.
 */
export async function loadSharedLeague(
  token: string | undefined,
  requestHeaders: Headers,
  cookies: AstroCookies,
): Promise<SharedLeagueDTO | null> {
  if (!isValidShareToken(token)) return null;

  const supabase = createClient(requestHeaders, cookies);
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("get_shared_league", { p_token: token });
  if (error) throw new Error(error.message);

  return toSharedLeague(data);
}
