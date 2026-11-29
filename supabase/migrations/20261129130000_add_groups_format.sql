-- Add the group stage → knockout format next to the league and the cup.
--
-- A 'groups' tournament splits its players into 2 or 4 groups that each play a round robin (matches with a null
-- round, exactly like a league), then the top 1 or 2 of every group meet in a single-elimination knockout
-- (matches with a round, exactly like a cup). The knockout's round-1 slots start empty and are filled once, by the
-- owner, through seed_knockout after every group match has a result.
--
-- Invariants enforced here (independent of application code):
--   * a 'groups' tournament has group_count in (2, 4) and group_advance in (1, 2); other formats have neither
--   * create_groups is the only way to create one: 6-20 players, every group has at least 3 players and group sizes
--     differ by at most one, every pair inside a group meets exactly once and no pair across groups meets, and the
--     knockout is group_count * group_advance - 1 consistently linked matches with empty slots
--   * seed_knockout is owner only, runs once, only after every group match has a result, and fills exactly the
--     round-1 knockout slots with distinct players of the tournament
--   * once the knockout is drawn, a group result can no longer be corrected (55000 groups_knockout_started)
--   * knockout matches follow the cup rules: no draw, no score until both slots are filled, the winner moves on in the
--     same transaction, and a change of winner is refused once the next match has a result
--
-- Additive and backward compatible: league and cup behaviour, every existing RPC signature and grant stay.
-- submit_match_score and the cup correction guard now decide "knockout or not" by the match's round instead of the
-- tournament's format; for every existing row the two are the same (cup matches always have a round, league matches
-- never do).

-- ---------------------------------------------------------------------------
-- tournaments: the 'groups' format and its settings
-- ---------------------------------------------------------------------------
alter table public.tournaments
  drop constraint tournaments_format_check,
  add constraint tournaments_format_check check (format in ('league', 'cup', 'groups')),
  add column group_count smallint,
  add column group_advance smallint,
  add constraint tournaments_group_settings_check check (
    case
      when format = 'groups' then group_count in (2, 4) and group_advance in (1, 2)
      else group_count is null and group_advance is null
    end
  );

-- ---------------------------------------------------------------------------
-- players.group_no: 1-based group of a player in a 'groups' tournament (null otherwise)
-- ---------------------------------------------------------------------------
alter table public.players
  add column group_no smallint,
  add constraint players_group_no_check check (group_no is null or group_no between 1 and 4);

-- ---------------------------------------------------------------------------
-- create_groups: writes a whole group-stage tournament in one transaction (security definer, caller is the owner).
-- p_groups[i] is the 1-based group of p_players[i].
-- p_fixtures is a JSON array of {"a": int, "b": int}: 0-based indices into p_players, both in the same group;
--   stored at positions 1..F in array order.
-- p_bracket is a JSON array of {round, position, next_position, next_slot} for the knockout, positions F+1..F+K-1,
--   next_position/next_slot null for the final. Its slots start empty.
-- Raises 22023 for bad counts, groups, fixtures or links, 42501 without a signed-in user, 23505 for duplicate names.
-- ---------------------------------------------------------------------------
create function public.create_groups(
  p_name text,
  p_points_win int,
  p_points_draw int,
  p_points_loss int,
  p_players text[],
  p_groups int[],
  p_group_count int,
  p_group_advance int,
  p_fixtures jsonb,
  p_bracket jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := (select auth.uid());
  v_player_count int := coalesce(array_length(p_players, 1), 0);
  v_knockout_size int;
  v_fixture_count int;
  v_expected_fixtures int;
  v_tournament_id uuid;
  v_player_ids uuid[];
  v_match_ids uuid[];
begin
  if v_owner_id is null then
    raise exception 'create_groups: a signed-in user is required' using errcode = '42501';
  end if;

  if p_group_count is null or p_group_count not in (2, 4) or p_group_advance is null or p_group_advance not in (1, 2) then
    raise exception 'create_groups: expected 2 or 4 groups and 1 or 2 qualifiers per group' using errcode = '22023';
  end if;

  if v_player_count not between 3 * p_group_count and 20 then
    raise exception 'create_groups: expected %-20 players for % groups, got %', 3 * p_group_count, p_group_count, v_player_count
      using errcode = '22023';
  end if;

  if coalesce(array_length(p_groups, 1), 0) <> v_player_count
     or exists (select 1 from unnest(p_groups) as g (no) where g.no is null or g.no not between 1 and p_group_count) then
    raise exception 'create_groups: every player needs a group between 1 and %', p_group_count using errcode = '22023';
  end if;

  if (
    select count(distinct g.no) <> p_group_count or max(g.size) - min(g.size) > 1 or min(g.size) < 3
    from (select no, count(*) as size from unnest(p_groups) as u (no) group by no) as g
  ) then
    raise exception 'create_groups: every group needs at least 3 players and sizes may differ by one at most'
      using errcode = '22023';
  end if;

  -- Fixtures: shape, range, same group, no self-pairing, every in-group pair exactly once.
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' then
    raise exception 'create_groups: fixtures must be an array' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_fixtures) as e (value)
    where jsonb_typeof(e.value) <> 'object'
       or coalesce(jsonb_typeof(e.value -> 'a'), '') <> 'number'
       or coalesce(jsonb_typeof(e.value -> 'b'), '') <> 'number'
       or (e.value ->> 'a') !~ '^[0-9]{1,4}$'
       or (e.value ->> 'b') !~ '^[0-9]{1,4}$'
  ) then
    raise exception 'create_groups: each fixture must be {"a": int, "b": int}' using errcode = '22023';
  end if;

  create temporary table pg_temp.groups_fixtures on commit drop as
  select f.ord::int as position, (f.value ->> 'a')::int as a, (f.value ->> 'b')::int as b
  from jsonb_array_elements(p_fixtures) with ordinality as f (value, ord);

  select count(*) into v_fixture_count from pg_temp.groups_fixtures;
  select coalesce(sum(g.size * (g.size - 1) / 2), 0)::int into v_expected_fixtures
  from (select count(*) as size from unnest(p_groups) as u (no) group by no) as g;

  if v_fixture_count <> v_expected_fixtures
     or exists (
       select 1 from pg_temp.groups_fixtures
       where a not between 0 and v_player_count - 1 or b not between 0 and v_player_count - 1 or a = b
          or p_groups[a + 1] <> p_groups[b + 1]
     )
     or (select count(distinct (least(a, b), greatest(a, b))) from pg_temp.groups_fixtures) <> v_fixture_count then
    raise exception 'create_groups: every pair inside a group must meet exactly once (% matches)', v_expected_fixtures
      using errcode = '22023';
  end if;

  -- Knockout: K slots, K - 1 matches at positions F+1..F+K-1, consistent links, round 1 has K/2 unfed matches.
  v_knockout_size := p_group_count * p_group_advance;

  if p_bracket is null or jsonb_typeof(p_bracket) <> 'array' or jsonb_array_length(p_bracket) <> v_knockout_size - 1 then
    raise exception 'create_groups: expected % knockout matches', v_knockout_size - 1 using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_bracket) as e (value)
    where jsonb_typeof(e.value) <> 'object'
       or coalesce(e.value ->> 'round', '') !~ '^[0-9]{1,4}$'
       or coalesce(e.value ->> 'position', '') !~ '^[0-9]{1,4}$'
       or coalesce(jsonb_typeof(e.value -> 'next_position'), 'null') not in ('number', 'null')
       or coalesce(jsonb_typeof(e.value -> 'next_slot'), 'null') not in ('string', 'null')
       or coalesce(e.value ->> 'next_position', '0') !~ '^[0-9]{1,4}$'
  ) then
    raise exception 'create_groups: each knockout match must be {round, position, next_position, next_slot}'
      using errcode = '22023';
  end if;

  create temporary table pg_temp.groups_bracket on commit drop as
  select x.round, x.position, x.next_position, x.next_slot
  from jsonb_to_recordset(p_bracket) as x (round int, position int, next_position int, next_slot text);

  if (select count(distinct position) <> v_knockout_size - 1
             or min(position) <> v_fixture_count + 1
             or max(position) <> v_fixture_count + v_knockout_size - 1
      from pg_temp.groups_bracket)
     or exists (select 1 from pg_temp.groups_bracket where round < 1)
     or (select count(*) <> v_knockout_size / 2 from pg_temp.groups_bracket where round = 1)
     or (select count(*) filter (where next_position is null) <> 1 from pg_temp.groups_bracket)
     or exists (
       select 1 from pg_temp.groups_bracket
       where (next_position is null) <> (next_slot is null) or next_slot not in ('a', 'b')
     )
     or exists (
       select 1
       from pg_temp.groups_bracket s
       left join pg_temp.groups_bracket t on t.position = s.next_position
       where s.next_position is not null and (t.position is null or t.round <= s.round or t.round = 1)
     )
     or exists (
       select 1 from pg_temp.groups_bracket
       where next_position is not null
       group by next_position, next_slot
       having count(*) > 1
     ) then
    -- K - 2 unique links into the K - 2 slots of rounds 2+ (none into round 1): every later slot is fed exactly once.
    raise exception 'create_groups: inconsistent knockout links' using errcode = '22023';
  end if;

  insert into public.tournaments (owner_id, name, points_win, points_draw, points_loss, format, group_count, group_advance)
  values (v_owner_id, btrim(p_name), p_points_win, p_points_draw, p_points_loss, 'groups', p_group_count, p_group_advance)
  returning id into v_tournament_id;

  -- Duplicate names (case-insensitive) fail here with 23505 from players_tournament_id_lower_name_key.
  v_player_ids := array(select gen_random_uuid() from generate_series(1, v_player_count));
  v_match_ids := array(select gen_random_uuid() from generate_series(1, v_knockout_size - 1));

  insert into public.players (id, tournament_id, name, group_no)
  select p.id, v_tournament_id, btrim(p.name), p.group_no
  from unnest(v_player_ids, p_players, p_groups) as p (id, name, group_no);

  insert into public.matches (tournament_id, position, player_a_id, player_b_id)
  select v_tournament_id, f.position, v_player_ids[f.a + 1], v_player_ids[f.b + 1]
  from pg_temp.groups_fixtures f;

  insert into public.matches (id, tournament_id, position, round)
  select v_match_ids[b.position - v_fixture_count], v_tournament_id, b.position, b.round
  from pg_temp.groups_bracket b;

  update public.matches m
  set next_match_id = v_match_ids[b.next_position - v_fixture_count],
      next_slot = b.next_slot
  from pg_temp.groups_bracket b
  where m.id = v_match_ids[b.position - v_fixture_count] and b.next_position is not null;

  drop table pg_temp.groups_fixtures;
  drop table pg_temp.groups_bracket;

  return v_tournament_id;
end;
$$;

revoke execute on function public.create_groups(text, int, int, int, text[], int[], int, int, jsonb, jsonb)
  from public, anon;
grant execute on function public.create_groups(text, int, int, int, text[], int[], int, int, jsonb, jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- seed_knockout: the owner draws the knockout from the final group tables (computed by the app).
-- p_slots is a JSON array of {"position": int, "a": uuid, "b": uuid}, one per round-1 knockout match.
-- Returns {"status": "seeded" | "not_found" | "groups_unfinished" | "already_seeded"}; 22023 for a bad payload.
-- Locks the tournament FOR UPDATE: ordered against score writes (FOR SHARE) and group corrections (FOR UPDATE).
-- ---------------------------------------------------------------------------
create function public.seed_knockout(p_tournament_id uuid, p_slots jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := (select auth.uid());
  v_size int;
begin
  if v_owner_id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  select t.group_count * t.group_advance
  into v_size
  from public.tournaments t
  where t.id = p_tournament_id and t.owner_id = v_owner_id and t.format = 'groups'
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (
    select 1 from public.matches m
    where m.tournament_id = p_tournament_id and m.round = 1
      and (m.player_a_id is not null or m.player_b_id is not null)
  ) then
    return jsonb_build_object('status', 'already_seeded');
  end if;

  if exists (
    select 1
    from public.matches m
    left join public.results r on r.match_id = m.id
    where m.tournament_id = p_tournament_id and m.round is null and r.match_id is null
  ) then
    return jsonb_build_object('status', 'groups_unfinished');
  end if;

  if p_slots is null or jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) <> v_size / 2
     or exists (
       select 1
       from jsonb_array_elements(p_slots) as e (value)
       where jsonb_typeof(e.value) <> 'object'
          or coalesce(e.value ->> 'position', '') !~ '^[0-9]{1,4}$'
          or coalesce(jsonb_typeof(e.value -> 'a'), '') <> 'string'
          or coalesce(jsonb_typeof(e.value -> 'b'), '') <> 'string'
          or (e.value ->> 'a') !~ '^[0-9a-f-]{36}$'
          or (e.value ->> 'b') !~ '^[0-9a-f-]{36}$'
     ) then
    raise exception 'seed_knockout: expected % slots of {"position": int, "a": uuid, "b": uuid}', v_size / 2
      using errcode = '22023';
  end if;

  create temporary table pg_temp.knockout_slots on commit drop as
  select x.position, x.a, x.b
  from jsonb_to_recordset(p_slots) as x (position int, a uuid, b uuid);

  -- Exactly the round-1 positions, each once.
  if (select count(distinct s.position) <> v_size / 2 from pg_temp.knockout_slots s)
     or exists (
       select 1 from pg_temp.knockout_slots s
       left join public.matches m on m.tournament_id = p_tournament_id and m.position = s.position and m.round = 1
       where m.id is null
     ) then
    raise exception 'seed_knockout: slots must name every round-1 knockout match once' using errcode = '22023';
  end if;

  -- K distinct players, all of this tournament.
  if (
    select count(distinct u.player_id) <> v_size
    from (select a as player_id from pg_temp.knockout_slots union all select b from pg_temp.knockout_slots) u
  ) or exists (
    select 1
    from (select a as player_id from pg_temp.knockout_slots union all select b from pg_temp.knockout_slots) u
    left join public.players p on p.id = u.player_id and p.tournament_id = p_tournament_id
    where p.id is null
  ) then
    raise exception 'seed_knockout: slots need % distinct players of this tournament', v_size using errcode = '22023';
  end if;

  update public.matches m
  set player_a_id = s.a, player_b_id = s.b
  from pg_temp.knockout_slots s
  where m.tournament_id = p_tournament_id and m.position = s.position and m.round = 1;

  drop table pg_temp.knockout_slots;

  return jsonb_build_object('status', 'seeded');
end;
$$;

revoke execute on function public.seed_knockout(uuid, jsonb) from public, anon;
grant execute on function public.seed_knockout(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- submit_match_score: the knockout branch now applies to any match with a round (every cup match, the knockout of a
-- 'groups' tournament). Same signature, statuses, lock and grants as 20261112120000_add_cup_format.sql.
-- ---------------------------------------------------------------------------
create or replace function public.submit_match_score(
  p_token text,
  p_match_id uuid,
  p_score_a int,
  p_score_b int
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_id uuid;
  v_match_id uuid;
  v_round int;
  v_player_a uuid;
  v_player_b uuid;
  v_next_match_id uuid;
  v_next_slot text;
begin
  -- Lock the tournament row in its own statement first, so the match and slot values below are read after the
  -- lock (a concurrent owner correction or knockout draw has committed or is waiting on us).
  select t.id
  into v_tournament_id
  from public.tournaments t
  where t.share_token = p_token
  for share;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select m.id, m.round, m.player_a_id, m.player_b_id, m.next_match_id, m.next_slot
  into v_match_id, v_round, v_player_a, v_player_b, v_next_match_id, v_next_slot
  from public.matches m
  where m.id = p_match_id and m.tournament_id = v_tournament_id;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_round is not null then
    if v_player_a is null or v_player_b is null then
      return jsonb_build_object('status', 'not_ready');
    end if;

    if p_score_a = p_score_b then
      return jsonb_build_object('status', 'draw_not_allowed');
    end if;
  end if;

  -- Race-safe write-once: the primary key arbitrates concurrent submissions; no row means we lost.
  insert into public.results (match_id, score_a, score_b)
  values (v_match_id, p_score_a, p_score_b)
  on conflict (match_id) do nothing
  returning match_id into v_match_id;

  if not found then
    return jsonb_build_object('status', 'already_entered');
  end if;

  if v_round is not null and v_next_match_id is not null then
    update public.matches
    set player_a_id = case when v_next_slot = 'a' then case when p_score_a > p_score_b then v_player_a else v_player_b end
                           else player_a_id end,
        player_b_id = case when v_next_slot = 'b' then case when p_score_a > p_score_b then v_player_a else v_player_b end
                           else player_b_id end
    where id = v_next_match_id;
  end if;

  return jsonb_build_object('status', 'created');
end;
$$;

revoke execute on function public.submit_match_score(text, uuid, int, int) from public;
grant execute on function public.submit_match_score(text, uuid, int, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- guard_cup_result_update: replaced. League results still pass untouched (no lock).
--   * a knockout match (round is not null; any cup match): the cup rules, unchanged
--   * a group match of a 'groups' tournament: refused with 55000 'groups_knockout_started' once the knockout is drawn
-- The trigger itself (results_guard_cup_update) keeps pointing at this function.
-- ---------------------------------------------------------------------------
create or replace function public.guard_cup_result_update() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_id uuid;
  v_format text;
  v_round int;
  v_player_a uuid;
  v_player_b uuid;
  v_next_match_id uuid;
  v_next_slot text;
  v_new_winner uuid;
begin
  -- Format and round never change after creation, so read them without a lock: a league correction takes no lock.
  select t.id, t.format, m.round
  into v_tournament_id, v_format, v_round
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  where m.id = new.match_id;

  if not found or (v_round is null and v_format <> 'groups') then
    return new;
  end if;

  -- Same lock as submit_match_score (FOR SHARE), seed_knockout and update_tournament_settings (FOR UPDATE), taken in
  -- its own statement before the slot values are read.
  perform 1 from public.tournaments t where t.id = v_tournament_id for update;

  if v_round is null then
    -- A group match: free to correct until the knockout is drawn (its round-1 slots are only filled by the draw).
    if exists (
      select 1 from public.matches m
      where m.tournament_id = v_tournament_id and m.round = 1
        and (m.player_a_id is not null or m.player_b_id is not null)
    ) then
      raise exception 'groups_knockout_started' using errcode = '55000';
    end if;
    return new;
  end if;

  select m.player_a_id, m.player_b_id, m.next_match_id, m.next_slot
  into v_player_a, v_player_b, v_next_match_id, v_next_slot
  from public.matches m
  where m.id = new.match_id;

  if new.score_a = new.score_b then
    -- P0001 with its own hint, so callers never have to tell a draw from a range check (23514) by message text.
    raise exception 'a cup match cannot end in a draw' using errcode = 'P0001', hint = 'cup_draw_not_allowed';
  end if;

  -- The old result was never a draw (same rule on insert), so the winner flips only when the order flips.
  if (new.score_a > new.score_b) = (old.score_a > old.score_b) then
    return new;
  end if;

  if v_next_match_id is null then
    return new;
  end if;

  if exists (select 1 from public.results r where r.match_id = v_next_match_id) then
    raise exception 'cup_next_round_played' using errcode = '55000';
  end if;

  v_new_winner := case when new.score_a > new.score_b then v_player_a else v_player_b end;

  update public.matches
  set player_a_id = case when v_next_slot = 'a' then v_new_winner else player_a_id end,
      player_b_id = case when v_next_slot = 'b' then v_new_winner else player_b_id end
  where id = v_next_match_id;

  return new;
end;
$$;

revoke execute on function public.guard_cup_result_update() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- get_shared_league: replaced with the group settings. Every existing key and the match order stay.
-- Adds league.group_count, league.group_advance (null unless 'groups') and players[].group (null unless 'groups').
-- Still exposes no owner_id, tournament id or share token.
-- ---------------------------------------------------------------------------
create or replace function public.get_shared_league(p_token text) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'league', jsonb_build_object(
      'name', t.name,
      'points_win', t.points_win,
      'points_draw', t.points_draw,
      'points_loss', t.points_loss,
      'format', t.format,
      'group_count', t.group_count,
      'group_advance', t.group_advance
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'group', p.group_no) order by p.name, p.id)
      from public.players p
      where p.tournament_id = t.id
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'position', m.position,
          'player_a_id', m.player_a_id,
          'player_b_id', m.player_b_id,
          'score_a', r.score_a,
          'score_b', r.score_b,
          'round', m.round,
          'next_match_id', m.next_match_id
        )
        order by m.position
      )
      from public.matches m
      left join public.results r on r.match_id = m.id
      where m.tournament_id = t.id
    ), '[]'::jsonb)
  )
  from public.tournaments t
  where t.share_token = p_token;
$$;

revoke execute on function public.get_shared_league(text) from public;
grant execute on function public.get_shared_league(text) to anon, authenticated;
