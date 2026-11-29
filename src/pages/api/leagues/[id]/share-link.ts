import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { errorFields, logServerEvent } from "@/lib/observability";
import { LINK_RESET_NOTICE, toRotateOutcome } from "@/lib/services/share-link";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Replaces a tournament's share token (owner only, enforced by rotate_share_token). The new token is never put in
 * the redirect: the league page reads it back through RLS.
 */
export const POST: APIRoute = async (context) => {
  if (!context.locals.user) {
    return context.redirect("/auth/signin");
  }

  const id = context.params.id ?? "";
  const leaguePage = `/leagues/${encodeURIComponent(id)}`;
  // A malformed id is no league of this organizer: the league page answers it with "not found".
  if (!UUID_PATTERN.test(id)) return context.redirect(leaguePage);

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    logServerEvent("error", "supabase.not-configured", { route: "leagues.share-link" });
    return context.redirect(`${leaguePage}?error=link-reset-failed`);
  }

  const { data, error, status } = await supabase.rpc("rotate_share_token", { p_tournament_id: id });
  const outcome = toRotateOutcome(data, error);

  switch (outcome.kind) {
    case "rotated":
      return context.redirect(`${leaguePage}?notice=${LINK_RESET_NOTICE}`);
    case "not-found":
      // Not the owner, or deleted meanwhile: the league page shows "not found" for both.
      return context.redirect(leaguePage);
    default:
      logServerEvent("error", "leagues.share-link.rotate", {
        leagueId: id,
        userId: context.locals.user.id,
        transportStatus: status,
        ...errorFields(error),
      });
      return context.redirect(`${leaguePage}?error=link-reset-failed`);
  }
};
