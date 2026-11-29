-- Add rotate_share_token: the owner can replace a tournament's share token, so a leaked link stops working.
--
-- Invariants enforced here (independent of application code):
--   * only the owner can rotate; anyone else (or no session) gets not_found and nothing changes
--   * the new token has the same shape and source as the column default (64 lowercase hex chars from two
--     gen_random_uuid() values) and stays unique (tournaments_share_token_key)
--   * the old token stops resolving in the same transaction: get_shared_league and submit_match_score only
--     look tokens up in tournaments.share_token
--   * the row lock (FOR UPDATE) orders a rotation against score writes (submit_match_score locks FOR SHARE)
--   * there is still no UPDATE policy on tournaments; direct table updates stay impossible
--
-- Additive: a new function only. No existing signature, grant or column changes.

-- ---------------------------------------------------------------------------
-- rotate_share_token
-- Returns {"status": "rotated" | "not_found"}. The new token is not returned: the owner page reads it through
-- the existing tournaments_select_own policy, so the token never travels in an RPC payload or a redirect URL.
-- ---------------------------------------------------------------------------
create function public.rotate_share_token(p_tournament_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := (select auth.uid());
begin
  if v_owner_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  perform 1
  from public.tournaments t
  where t.id = p_tournament_id and t.owner_id = v_owner_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.tournaments
  set share_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where id = p_tournament_id;

  return jsonb_build_object('status', 'rotated');
end;
$$;

revoke execute on function public.rotate_share_token(uuid) from public, anon;
grant execute on function public.rotate_share_token(uuid) to authenticated;
