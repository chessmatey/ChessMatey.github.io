-- Multiplayer, matchmaking, clocks, ratings and progression: all server-side.
--
-- Trust model
--   * Clients call the RPCs below (as `authenticated`). Each RPC derives the caller from
--     auth.uid() and checks they are a player in the game.
--   * Chess move LEGALITY is checked by the `make-move` Edge Function (chess.js), which then
--     calls apply_move() with the service role. apply_move is not callable by browsers.
--   * Clocks, results, draw offers, timeouts and rating changes never depend on browser input.

alter table public.games
  add column white_seen_at timestamptz,
  add column black_seen_at timestamptz,
  add column challenged_id uuid references public.profiles(id) on delete set null,
  add column rematch_of uuid references public.games(id) on delete set null,
  add column via_matchmaking boolean not null default false;

create index games_waiting_code_idx on public.games (room_code) where status = 'waiting';

-- ───────────────────────── small pure helpers ─────────────────────────
create or replace function public.kind_for(p_base int, p_inc int) returns public.rating_kind
language sql immutable as $$
  select case
    when p_base + 40 * p_inc < 180  then 'bullet'
    when p_base + 40 * p_inc < 480  then 'blitz'
    when p_base + 40 * p_inc < 1500 then 'rapid'
    else 'classical'
  end::public.rating_kind
$$;

-- Can `p_side` ('w' or 'b') still deliver checkmate with the pieces in this FEN?
-- False for a bare king or king + a single minor piece (used to turn a timeout into a draw).
create or replace function public.side_can_mate(p_fen text, p_side text) returns boolean
language plpgsql immutable as $$
declare pieces text;
begin
  pieces := regexp_replace(split_part(p_fen, ' ', 1),
                           case p_side when 'w' then '[^PNBRQ]' else '[^pnbrq]' end, '', 'g');
  if length(pieces) = 0 then return false; end if;
  if length(pieces) = 1 and upper(pieces) in ('N', 'B') then return false; end if;
  return true;
end $$;

create or replace function public.new_room_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.games where room_code = code);
  end loop;
  return code;
end $$;

-- ───────────────────────── Glicko-2 (mirrors shared/rating.ts) ─────────────────────────
create or replace function public.glicko_f(x float8, delta float8, phi float8, v float8, a float8, tau float8)
returns float8 language sql immutable as $$
  select (exp(x) * (delta*delta - phi*phi - v - exp(x))) / (2 * power(phi*phi + v + exp(x), 2))
         - (x - a) / (tau*tau)
$$;

create or replace function public.glicko2_update(
  p_rating float8, p_rd float8, p_vol float8,
  o_rating float8, o_rd float8, p_score float8, p_tau float8 default 0.5
) returns table (rating float8, rd float8, vol float8)
language plpgsql immutable as $$
declare
  scale constant float8 := 173.7178;
  mu float8 := (p_rating - 1500) / scale;
  phi float8 := p_rd / scale;
  mu_j float8 := (o_rating - 1500) / scale;
  phi_j float8 := o_rd / scale;
  g_j float8; e float8; v float8; delta float8;
  a float8; big_a float8; big_b float8; f_a float8; f_b float8; c float8; f_c float8;
  k int; guard int := 0;
  new_sigma float8; phi_star float8; new_phi float8; new_mu float8;
begin
  g_j := 1 / sqrt(1 + 3 * phi_j * phi_j / (pi() * pi()));
  e := 1 / (1 + exp(-g_j * (mu - mu_j)));
  v := 1 / (g_j * g_j * e * (1 - e));
  delta := v * g_j * (p_score - e);

  a := ln(p_vol * p_vol);
  big_a := a;
  if delta * delta > phi * phi + v then
    big_b := ln(delta * delta - phi * phi - v);
  else
    k := 1;
    while public.glicko_f(a - k * p_tau, delta, phi, v, a, p_tau) < 0 loop k := k + 1; end loop;
    big_b := a - k * p_tau;
  end if;
  f_a := public.glicko_f(big_a, delta, phi, v, a, p_tau);
  f_b := public.glicko_f(big_b, delta, phi, v, a, p_tau);
  while abs(big_b - big_a) > 1e-6 and guard < 100 loop
    guard := guard + 1;
    c := big_a + (big_a - big_b) * f_a / (f_b - f_a);
    f_c := public.glicko_f(c, delta, phi, v, a, p_tau);
    if f_c * f_b <= 0 then
      big_a := big_b; f_a := f_b;
    else
      f_a := f_a / 2;
    end if;
    big_b := c; f_b := f_c;
  end loop;
  new_sigma := exp(big_a / 2);

  phi_star := sqrt(phi * phi + new_sigma * new_sigma);
  new_phi := 1 / sqrt(1 / (phi_star * phi_star) + 1 / v);
  new_mu := mu + new_phi * new_phi * g_j * (p_score - e);

  return query select greatest(100, new_mu * scale + 1500),
                      least(350, greatest(30, new_phi * scale)),
                      new_sigma;
end $$;

-- ───────────────────────── progression ─────────────────────────
create or replace function public.award_achievements(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  done_games int; wins int; mates int; streak int; recent_wins int; got text[];
  candidates text[] := '{}';
  reward int;
begin
  select count(*) into done_games from games
   where status = 'finished' and ply >= 4 and (white_id = p_user or black_id = p_user);
  select count(*) into wins from games
   where status = 'finished' and ply >= 4
     and ((white_id = p_user and result = 'white') or (black_id = p_user and result = 'black'));
  select count(*) into mates from games
   where status = 'finished' and end_reason = 'checkmate' and ply >= 4
     and ((white_id = p_user and result = 'white') or (black_id = p_user and result = 'black'));
  select streak_days into streak from profiles where id = p_user;
  -- Wins among the 5 most recent finished games (five in a row needs all five).
  select count(*) filter (where (white_id = p_user and result = 'white') or (black_id = p_user and result = 'black'))
    into recent_wins
    from (select * from games
           where status = 'finished' and ply >= 4 and (white_id = p_user or black_id = p_user)
           order by ended_at desc limit 5) l5;

  if wins >= 1 then candidates := array_append(candidates, 'first_win'::text); end if;
  if mates >= 1 then candidates := array_append(candidates, 'first_checkmate'::text); end if;
  if done_games >= 10 then candidates := array_append(candidates, 'games_10'::text); end if;
  if done_games >= 100 then candidates := array_append(candidates, 'games_100'::text); end if;
  if recent_wins >= 5 then candidates := array_append(candidates, 'win_streak_5'::text); end if;
  if coalesce(streak, 0) >= 7 then candidates := array_append(candidates, 'daily_player_7'::text); end if;
  if (select count(*) from puzzle_progress where user_id = p_user and solved) >= 100 then
    candidates := array_append(candidates, 'puzzle_master'::text);
  end if;

  with new_rows as (
    insert into user_achievements (user_id, achievement_id)
    select p_user, c from unnest(candidates) c
    on conflict do nothing returning achievement_id
  )
  select array_agg(achievement_id) into got from new_rows;

  if got is not null then
    select coalesce(sum(xp_reward), 0) into reward from achievements where id = any(got);
    update profiles set xp = xp + reward where id = p_user;
    insert into notifications (user_id, kind, payload)
    select p_user, 'achievement', jsonb_build_object('achievement_id', a) from unnest(got) a;
  end if;
  update profiles set level = 1 + floor(sqrt(xp / 50.0))::int where id = p_user;
end $$;

-- Record activity for the daily streak and grant XP.
create or replace function public.grant_activity(p_user uuid, p_xp int) returns void
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'utc')::date; last date; cur int;
begin
  select last_active_on, streak_days into last, cur from profiles where id = p_user for update;
  if last is distinct from today then
    cur := case when last = today - 1 then coalesce(cur, 0) + 1 else 1 end;
    update profiles set streak_days = cur, best_streak = greatest(best_streak, cur), last_active_on = today
     where id = p_user;
  end if;
  update profiles set xp = xp + greatest(p_xp, 0) where id = p_user;
end $$;

-- ───────────────────────── finishing a game ─────────────────────────
-- Idempotent: only the call that moves the game from 'active' to 'finished' does the work.
create or replace function public.finish_game(p_game uuid, p_result public.game_result, p_reason public.game_end_reason)
returns void language plpgsql security definer set search_path = public as $$
declare
  g public.games;
  pair_count int;
  eligible boolean;
  rw public.ratings; rb public.ratings;
  nw record; nb record;
  w_score float8;
  first_id uuid; second_id uuid;
begin
  update games set status = 'finished', result = p_result, end_reason = p_reason,
                   ended_at = now(), draw_offered_by = null
   where id = p_game and status = 'active'
   returning * into g;
  if not found then return; end if;
  if g.white_id is null or g.black_id is null then return; end if;

  select count(*) into pair_count from games
   where id <> g.id and status = 'finished' and ply >= 4 and ended_at > now() - interval '24 hours'
     and ((white_id = g.white_id and black_id = g.black_id) or (white_id = g.black_id and black_id = g.white_id));

  eligible := g.rated and g.white_id <> g.black_id and g.ply >= 4 and pair_count < 6;

  if eligible then
    -- Lock rating rows in a fixed order so concurrent finishes cannot deadlock.
    first_id := least(g.white_id, g.black_id);
    second_id := greatest(g.white_id, g.black_id);
    perform 1 from ratings where user_id in (first_id, second_id) and kind = g.time_kind order by user_id for update;
    select * into rw from ratings where user_id = g.white_id and kind = g.time_kind;
    select * into rb from ratings where user_id = g.black_id and kind = g.time_kind;
    w_score := case p_result when 'white' then 1 when 'black' then 0 else 0.5 end;
    select * into nw from public.glicko2_update(rw.rating, rw.rd, rw.vol, rb.rating, rb.rd, w_score);
    select * into nb from public.glicko2_update(rb.rating, rb.rd, rb.vol, rw.rating, rw.rd, 1 - w_score);

    update ratings set rating = nw.rating, rd = nw.rd, vol = nw.vol, peak = greatest(peak, nw.rating),
           games = games + 1,
           wins = wins + (p_result = 'white')::int,
           losses = losses + (p_result = 'black')::int,
           draws = draws + (p_result = 'draw')::int,
           updated_at = now()
     where user_id = g.white_id and kind = g.time_kind;
    update ratings set rating = nb.rating, rd = nb.rd, vol = nb.vol, peak = greatest(peak, nb.rating),
           games = games + 1,
           wins = wins + (p_result = 'black')::int,
           losses = losses + (p_result = 'white')::int,
           draws = draws + (p_result = 'draw')::int,
           updated_at = now()
     where user_id = g.black_id and kind = g.time_kind;

    insert into rating_history (user_id, kind, rating, delta, game_id) values
      (g.white_id, g.time_kind, nw.rating, nw.rating - rw.rating, g.id),
      (g.black_id, g.time_kind, nb.rating, nb.rating - rb.rating, g.id);
    update games set white_rating_before = rw.rating, black_rating_before = rb.rating,
                     white_rating_after = nw.rating, black_rating_after = nb.rating
     where id = g.id;
  end if;

  -- XP and streak: any reasonably long game, with the same anti-farming pair cap.
  if g.ply >= 4 and pair_count < 6 then
    perform public.grant_activity(g.white_id, 5 + case p_result when 'white' then 10 when 'draw' then 3 else 0 end);
    perform public.grant_activity(g.black_id, 5 + case p_result when 'black' then 10 when 'draw' then 3 else 0 end);
    perform public.award_achievements(g.white_id);
    perform public.award_achievements(g.black_id);
  end if;
end $$;

-- ───────────────────────── creating and joining games ─────────────────────────
create or replace function public.assert_time_control(p_base int, p_inc int) returns void
language plpgsql immutable as $$
begin
  if p_base is null or p_inc is null or p_base not between 10 and 10800 or p_inc not between 0 and 180 then
    raise exception 'invalid_time_control' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.create_game(
  p_base int, p_inc int, p_rated boolean default false, p_color text default 'random', p_public boolean default false
) returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.games; as_white boolean; r float8;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform public.assert_time_control(p_base, p_inc);
  if p_color not in ('white', 'black', 'random') then raise exception 'invalid_color' using errcode = 'P0001'; end if;

  update games set status = 'aborted', end_reason = 'aborted', ended_at = now()
   where status = 'waiting' and created_at < now() - interval '1 hour';
  if (select count(*) from games where status = 'waiting' and created_by = me) >= 3 then
    raise exception 'too_many_open_games' using errcode = 'P0001';
  end if;

  as_white := case p_color when 'white' then true when 'black' then false else random() < 0.5 end;
  insert into games (white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, is_public,
                     room_code, white_ms, black_ms, created_by)
  values (case when as_white then me end, case when not as_white then me end, 'waiting',
          public.kind_for(p_base, p_inc), p_base, p_inc, coalesce(p_rated, false), coalesce(p_public, false),
          public.new_room_code(), p_base * 1000, p_base * 1000, me)
  returning * into g;
  return g;
end $$;

create or replace function public.join_game(p_code text) returns public.games
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.games; creator uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into g from games where room_code = upper(trim(p_code)) and status = 'waiting' for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0001'; end if;
  creator := g.created_by;
  if me = g.white_id or me = g.black_id or me = creator then
    raise exception 'cannot_join_own_game' using errcode = 'P0001';
  end if;
  if g.challenged_id is not null and g.challenged_id <> me then
    raise exception 'not_invited' using errcode = 'P0001';
  end if;
  if exists (select 1 from blocks where (blocker_id = me and blocked_id = creator) or (blocker_id = creator and blocked_id = me)) then
    raise exception 'cannot_join' using errcode = 'P0001';
  end if;

  update games set
      white_id = coalesce(white_id, me),
      black_id = coalesce(black_id, me),
      status = 'active', started_at = now(), room_code = null,
      white_seen_at = now(), black_seen_at = now()
   where id = g.id
   returning * into g;
  return g;
end $$;

create or replace function public.cancel_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  update games set status = 'aborted', end_reason = 'aborted', ended_at = now(), room_code = null
   where id = p_game and status = 'waiting' and (created_by = me or challenged_id = me);
  if not found then raise exception 'game_not_found' using errcode = 'P0001'; end if;
end $$;

-- Challenge a specific player. The same call powers "rematch" (colours swapped).
create or replace function public.challenge_user(
  p_opponent uuid, p_base int, p_inc int, p_rated boolean default false, p_color text default 'random', p_rematch_of uuid default null
) returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.games;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if p_opponent = me or not exists (select 1 from profiles where id = p_opponent) then
    raise exception 'invalid_opponent' using errcode = 'P0001';
  end if;
  if exists (select 1 from blocks where (blocker_id = me and blocked_id = p_opponent) or (blocker_id = p_opponent and blocked_id = me)) then
    raise exception 'cannot_challenge' using errcode = 'P0001';
  end if;
  if (select count(*) from notifications where kind = 'game_invite' and payload ->> 'from' = me::text
        and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too_many_challenges' using errcode = 'P0001';
  end if;
  g := public.create_game(p_base, p_inc, p_rated, p_color, false);
  update games set challenged_id = p_opponent, rematch_of = p_rematch_of where id = g.id returning * into g;
  insert into notifications (user_id, kind, payload)
  values (p_opponent, 'game_invite',
          jsonb_build_object('game_id', g.id, 'code', g.room_code, 'from', me,
                             'base_seconds', p_base, 'increment_seconds', p_inc, 'rated', g.rated));
  return g;
end $$;

-- ───────────────────────── matchmaking ─────────────────────────
create or replace function public.try_match(me uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare s public.seeks; o public.seeks; k public.rating_kind; my_rating float8; g public.games; me_white boolean;
begin
  delete from seeks where created_at < now() - interval '3 minutes';
  select * into s from seeks where user_id = me for update;
  if not found then
    -- Someone else may already have paired us: hand back that fresh game.
    select * into g from games
     where status = 'active' and via_matchmaking and ply = 0 and started_at > now() - interval '60 seconds'
       and (white_id = me or black_id = me)
     order by started_at desc limit 1;
    return g;  -- null when there is none
  end if;

  k := public.kind_for(s.base_seconds, s.increment_seconds);
  select rating into my_rating from ratings where user_id = me and kind = k;

  select so.* into o from seeks so
   where so.user_id <> me and so.base_seconds = s.base_seconds and so.increment_seconds = s.increment_seconds
     and so.rated = s.rated
     and not exists (select 1 from blocks b
                      where (b.blocker_id = me and b.blocked_id = so.user_id) or (b.blocker_id = so.user_id and b.blocked_id = me))
     and (not s.rated or abs((select rating from ratings where user_id = so.user_id and kind = k) - my_rating)
                         <= least(500, 100 + 20 * extract(epoch from (now() - least(so.created_at, s.created_at)))))
   order by so.created_at
   limit 1
   for update skip locked;
  if not found then return null; end if;

  me_white := random() < 0.5;
  insert into games (white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, is_public,
                     white_ms, black_ms, started_at, white_seen_at, black_seen_at, via_matchmaking)
  values (case when me_white then me else o.user_id end, case when me_white then o.user_id else me end, 'active', k,
          s.base_seconds, s.increment_seconds, s.rated, true,
          s.base_seconds * 1000, s.base_seconds * 1000, now(), now(), now(), true)
  returning * into g;
  delete from seeks where id in (s.id, o.id);
  return g;
end $$;

create or replace function public.find_match(p_base int, p_inc int, p_rated boolean default true)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform public.assert_time_control(p_base, p_inc);
  if exists (select 1 from games where status = 'active' and (white_id = me or black_id = me) and ply < 2 and via_matchmaking
             and started_at > now() - interval '60 seconds') then
    return public.try_match(me);
  end if;
  insert into seeks (user_id, base_seconds, increment_seconds, rated)
  values (me, p_base, p_inc, coalesce(p_rated, true))
  on conflict (user_id) do update
    set base_seconds = excluded.base_seconds, increment_seconds = excluded.increment_seconds,
        rated = excluded.rated, created_at = now();
  return public.try_match(me);
end $$;

create or replace function public.poll_match() returns public.games
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  return public.try_match(auth.uid());
end $$;

create or replace function public.cancel_seek() returns void
language sql security definer set search_path = public as $$
  delete from public.seeks where user_id = auth.uid();
$$;

-- ───────────────────────── playing: moves, clocks ─────────────────────────
-- Called ONLY by the make-move Edge Function (service role) after chess.js approved the move.
create or replace function public.apply_move(
  p_game uuid, p_player uuid, p_expected_ply int, p_san text, p_uci text, p_fen_after text,
  p_result public.game_result default null, p_reason public.game_end_reason default null,
  p_now timestamptz default now()
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g public.games;
  mover_is_white boolean;
  elapsed_ms float8;
  remaining float8;
  inc_ms int;
  new_w int; new_b int;
  winner_side text;
begin
  select * into g from games where id = p_game for update;
  if not found or g.status <> 'active' then raise exception 'game_not_active' using errcode = 'P0001'; end if;
  if g.ply <> p_expected_ply then raise exception 'stale_ply' using errcode = 'P0001'; end if;
  mover_is_white := (g.ply % 2 = 0);
  if p_player is distinct from (case when mover_is_white then g.white_id else g.black_id end) then
    raise exception 'not_your_turn' using errcode = 'P0001';
  end if;

  -- The clocks only run once White has made the first move.
  elapsed_ms := case when g.ply >= 1 then greatest(0, extract(epoch from (p_now - g.last_move_at)) * 1000) else 0 end;
  remaining := (case when mover_is_white then g.white_ms else g.black_ms end) - elapsed_ms;

  if remaining <= 0 then
    winner_side := case when mover_is_white then 'b' else 'w' end;
    update games set white_ms = case when mover_is_white then 0 else white_ms end,
                     black_ms = case when mover_is_white then black_ms else 0 end
     where id = g.id;
    if public.side_can_mate(g.fen, winner_side) then
      perform public.finish_game(g.id, case when mover_is_white then 'black' else 'white' end::public.game_result, 'timeout');
    else
      perform public.finish_game(g.id, 'draw', 'insufficient_material');
    end if;
    return jsonb_build_object('ok', false, 'error', 'flagged');
  end if;

  inc_ms := case when g.ply = 0 then 0 else g.increment_seconds * 1000 end;
  new_w := case when mover_is_white then (remaining + inc_ms)::int else g.white_ms end;
  new_b := case when mover_is_white then g.black_ms else (remaining + inc_ms)::int end;

  insert into moves (game_id, ply, san, uci, fen_after, white_ms, black_ms, created_at)
  values (g.id, g.ply + 1, p_san, p_uci, p_fen_after, new_w, new_b, p_now);

  update games set fen = p_fen_after, ply = g.ply + 1, white_ms = new_w, black_ms = new_b,
                   last_move_at = p_now, draw_offered_by = null,
                   white_seen_at = case when mover_is_white then p_now else white_seen_at end,
                   black_seen_at = case when mover_is_white then black_seen_at else p_now end
   where id = g.id;

  if p_result is not null then
    perform public.finish_game(g.id, p_result, coalesce(p_reason, 'checkmate'));
  end if;
  return jsonb_build_object('ok', true, 'ply', g.ply + 1, 'white_ms', new_w, 'black_ms', new_b);
end $$;

-- ───────────────────────── player actions ─────────────────────────
create or replace function public.player_game(p_game uuid, p_lock boolean default true)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.games;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into g from games where id = p_game for update;
  if not found or g.status <> 'active' or (g.white_id is distinct from me and g.black_id is distinct from me) then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  return g;
end $$;

create or replace function public.resign(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game);
begin
  perform public.finish_game(g.id, case when auth.uid() = g.white_id then 'black' else 'white' end::public.game_result, 'resignation');
end $$;

create or replace function public.offer_draw(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game); me uuid := auth.uid();
begin
  if g.draw_offered_by = me then raise exception 'already_offered' using errcode = 'P0001'; end if;
  if g.draw_offered_by is not null then
    perform public.finish_game(g.id, 'draw', 'agreement');  -- both sides want it
  else
    update games set draw_offered_by = me where id = g.id;
  end if;
end $$;

create or replace function public.respond_draw(p_game uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game); me uuid := auth.uid();
begin
  if g.draw_offered_by is null or g.draw_offered_by = me then
    raise exception 'no_draw_offer' using errcode = 'P0001';
  end if;
  if p_accept then perform public.finish_game(g.id, 'draw', 'agreement');
  else update games set draw_offered_by = null where id = g.id; end if;
end $$;

create or replace function public.claim_timeout(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game); me uuid := auth.uid(); mover_is_white boolean; remaining float8;
begin
  if g.ply < 1 then raise exception 'clock_not_running' using errcode = 'P0001'; end if;
  mover_is_white := (g.ply % 2 = 0);
  if me = (case when mover_is_white then g.white_id else g.black_id end) then
    raise exception 'not_your_claim' using errcode = 'P0001';
  end if;
  remaining := (case when mover_is_white then g.white_ms else g.black_ms end)
               - greatest(0, extract(epoch from (now() - g.last_move_at)) * 1000);
  if remaining > 0 then raise exception 'not_flagged' using errcode = 'P0001'; end if;
  if public.side_can_mate(g.fen, case when mover_is_white then 'b' else 'w' end) then
    perform public.finish_game(g.id, case when mover_is_white then 'black' else 'white' end::public.game_result, 'timeout');
  else
    perform public.finish_game(g.id, 'draw', 'insufficient_material');
  end if;
end $$;

-- Heartbeat. Clients call this every ~15s while a game is open.
create or replace function public.touch_game(p_game uuid) returns void
language sql security definer set search_path = public as $$
  update public.games set
    white_seen_at = case when white_id = auth.uid() then now() else white_seen_at end,
    black_seen_at = case when black_id = auth.uid() then now() else black_seen_at end
  where id = p_game and status = 'active' and auth.uid() in (white_id, black_id);
$$;

create or replace function public.abort_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game);
begin
  if g.ply >= 2 then raise exception 'too_late_to_abort' using errcode = 'P0001'; end if;
  update games set status = 'aborted', end_reason = 'aborted', ended_at = now() where id = g.id;
end $$;

-- The opponent has been silent for over a minute while we are connected.
create or replace function public.claim_abandonment(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.games := public.player_game(p_game); me uuid := auth.uid(); opp_seen timestamptz;
begin
  opp_seen := case when me = g.white_id then g.black_seen_at else g.white_seen_at end;
  if opp_seen is null or opp_seen > now() - interval '60 seconds' then
    raise exception 'opponent_still_here' using errcode = 'P0001';
  end if;
  if g.ply < 2 then
    update games set status = 'aborted', end_reason = 'aborted', ended_at = now() where id = g.id;
  else
    perform public.finish_game(g.id, case when me = g.white_id then 'white' else 'black' end::public.game_result, 'abandonment');
  end if;
end $$;

-- ───────────────────────── privileges ─────────────────────────
-- Internal: no one but the database owner / service role.
revoke all on function public.finish_game(uuid, public.game_result, public.game_end_reason) from public, anon, authenticated;
revoke all on function public.award_achievements(uuid) from public, anon, authenticated;
revoke all on function public.grant_activity(uuid, int) from public, anon, authenticated;
revoke all on function public.try_match(uuid) from public, anon, authenticated;
revoke all on function public.player_game(uuid, boolean) from public, anon, authenticated;
revoke all on function public.assert_time_control(int, int) from public, anon, authenticated;
revoke all on function public.new_room_code() from public, anon, authenticated;
revoke all on function public.apply_move(uuid, uuid, int, text, text, text, public.game_result, public.game_end_reason, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_move(uuid, uuid, int, text, text, text, public.game_result, public.game_end_reason, timestamptz)
  to service_role;

-- Client API: signed-in users only.
do $$
declare f text;
begin
  foreach f in array array[
    'create_game(int,int,boolean,text,boolean)', 'join_game(text)', 'cancel_game(uuid)',
    'challenge_user(uuid,int,int,boolean,text,uuid)', 'find_match(int,int,boolean)', 'poll_match()',
    'cancel_seek()', 'resign(uuid)', 'offer_draw(uuid)', 'respond_draw(uuid,boolean)', 'claim_timeout(uuid)',
    'touch_game(uuid)', 'abort_game(uuid)', 'claim_abandonment(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Lets clients correct for clock skew between their device and the server.
create or replace function public.server_time() returns timestamptz
language sql stable as $$ select now() $$;
grant execute on function public.server_time() to anon, authenticated;

-- ───────────────────────── social glue ─────────────────────────
-- Tell the recipient about a new friend request.
create or replace function public.notify_friend_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, kind, payload)
  values (new.to_user, 'friend_request', jsonb_build_object('request_id', new.id, 'from', new.from_user));
  return new;
end $$;
create trigger friend_request_notify after insert on public.friend_requests
  for each row execute function public.notify_friend_request();
revoke all on function public.notify_friend_request() from public, anon, authenticated;

-- Presence heartbeat for the "online" dot. Clients call it about once a minute.
create or replace function public.touch_presence() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;
revoke all on function public.touch_presence() from public, anon;
grant execute on function public.touch_presence() to authenticated;
