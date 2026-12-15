-- Fair play: layered, evidence-based cheat detection with human review. Nothing here bans anyone automatically.
--
--  1. The server times every move itself (moves.created_at), so think times cannot be faked by the browser.
--  2. The browser reports, per move, how often the window lost focus (advisory only: it can be spoofed or innocent).
--  3. When a rated game ends, simple transparent statistics are computed for each player (timing regularity, share of
--     moves played while the window was away, performance far above rating). Anything scoring 40 or more becomes a flag.
--  4. A daily sweep looks for win-trading pairs and for accounts performing far above their rating over many games.
--  5. Moderators open a flag, run Stockfish on the game in their browser (top-move match, average centipawn loss) and
--     record the result, then clear the player or confirm cheating. Confirming suspends the account and reverses the
--     rating changes of that game (the opponent gets their points back).
-- None of these signals proves cheating on its own; the score only decides what a human looks at first.

alter table public.games add column rating_voided_at timestamptz;

-- ───────────────────────── per-move telemetry (advisory) ─────────────────────────
create table public.move_telemetry (
  game_id     uuid not null references public.games(id) on delete cascade,
  ply         integer not null check (ply >= 1),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  blur_events smallint not null default 0 check (blur_events between 0 and 100),
  hidden_ms   integer not null default 0 check (hidden_ms between 0 and 3600000),
  primary key (game_id, ply)
);
alter table public.move_telemetry enable row level security;
revoke all on public.move_telemetry from anon, authenticated;

create or replace function public.record_move_telemetry(p_game uuid, p_ply int, p_user uuid, p_blur int, p_hidden_ms int)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into move_telemetry (game_id, ply, user_id, blur_events, hidden_ms)
  select p_game, p_ply, p_user, least(greatest(coalesce(p_blur, 0), 0), 100), least(greatest(coalesce(p_hidden_ms, 0), 0), 3600000)
   where exists (select 1 from moves m where m.game_id = p_game and m.ply = p_ply)
  on conflict (game_id, ply) do nothing
$$;
revoke all on function public.record_move_telemetry(uuid, int, uuid, int, int) from public, anon, authenticated;
grant execute on function public.record_move_telemetry(uuid, int, uuid, int, int) to service_role;

-- ───────────────────────── flags ─────────────────────────
create table public.fair_play_flags (
  id         bigint generated always as identity primary key,
  game_id    uuid not null references public.games(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  score      integer not null check (score between 0 and 100),
  reasons    jsonb not null default '[]'::jsonb,
  metrics    jsonb not null default '{}'::jsonb,
  engine     jsonb,
  status     text not null default 'open' check (status in ('open', 'cleared', 'confirmed')),
  source     text not null default 'game' check (source in ('game', 'sweep')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  note       text,
  created_at timestamptz not null default now(),
  unique (game_id, user_id)
);
create index fair_play_flags_open_idx on public.fair_play_flags (status, score desc);
create index fair_play_flags_user_idx on public.fair_play_flags (user_id);
alter table public.fair_play_flags enable row level security;
revoke all on public.fair_play_flags from anon, authenticated;

-- ───────────────────────── measurements ─────────────────────────
-- Move times for one player in one game, measured by the server. Think time of ply n = created_at(n) - created_at(n-1)
-- (ply 1 is measured from the game start). "reflex" moves (an immediate reply to a capture or a check) are marked,
-- because quick replies there are normal.
create or replace function public.fp_move_times(p_game uuid, p_user uuid)
returns table (ply int, san text, think_ms int, reflex boolean, blur_events int, hidden_ms int)
language sql stable security definer set search_path = public, pg_temp as $$
  with g as (select * from games where id = p_game),
  m as (
    select mv.ply, mv.san, mv.created_at,
           lag(mv.created_at) over (order by mv.ply) as prev_at,
           lag(mv.san) over (order by mv.ply) as prev_san
      from moves mv where mv.game_id = p_game
  )
  select m.ply, m.san,
         case when m.prev_at is null and (select started_at from g) is null then null
              else greatest(0, round(extract(epoch from (m.created_at - coalesce(m.prev_at, (select started_at from g)))) * 1000))::int end,
         coalesce(m.prev_san ~ '[x+#]', false),
         coalesce(t.blur_events, 0)::int, coalesce(t.hidden_ms, 0)::int
    from m
    left join move_telemetry t on t.game_id = p_game and t.ply = m.ply
   where (m.ply % 2 = 1) = ((select white_id from g) = p_user)
   order by m.ply
$$;
revoke all on function public.fp_move_times(uuid, uuid) from public, anon, authenticated;

-- Performance against rating over the player's last finished rated games: how many standard deviations above what their
-- rating predicts (Elo expectation), needing at least 15 games. NULL when there is not enough data.
create or replace function public.fp_performance_z(p_user uuid, p_before timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  n int; actual float8; expected float8; variance float8; z float8;
begin
  with recent as (
    select case when g.white_id = p_user then g.white_rating_before else g.black_rating_before end as me,
           case when g.white_id = p_user then g.black_rating_before else g.white_rating_before end as opp,
           case when g.result = 'draw' then 0.5
                when (g.result = 'white') = (g.white_id = p_user) then 1 else 0 end as s
      from games g
     where g.status = 'finished' and g.rated and g.rating_voided_at is null and g.ended_at <= p_before
       and (g.white_id = p_user or g.black_id = p_user)
       and g.white_rating_before is not null and g.black_rating_before is not null and g.ply >= 10
     order by g.ended_at desc limit 30
  ), e as (
    select s, 1 / (1 + power(10, (opp - me) / 400.0)) as ex from recent
  )
  select count(*), sum(s), sum(ex), sum(ex * (1 - ex)) into n, actual, expected, variance from e;
  if n is null or n < 15 or variance is null or variance <= 0 then return null; end if;
  z := (actual - expected) / sqrt(variance);
  return jsonb_build_object('games', n, 'score', round(actual::numeric, 1), 'expected', round(expected::numeric, 1), 'z', round(z::numeric, 2));
end $$;
revoke all on function public.fp_performance_z(uuid, timestamptz) from public, anon, authenticated;

-- The score for one player in one game, with the reasons (each reason lists its points, so a human can see exactly why).
create or replace function public.fp_assess(p_game uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  g games;
  n int; med float8; mean float8; sd float8; cv float8;
  near_med float8; fast_rel float8; blur_share float8; hidden_total int; blur_moves int;
  perf jsonb; z float8;
  reasons jsonb := '[]'::jsonb;
  score int := 0;
  per_move_ms float8;
begin
  select * into g from games where id = p_game;
  if not found or g.status <> 'finished' or (p_user is distinct from g.white_id and p_user is distinct from g.black_id) then return null; end if;

  per_move_ms := g.base_seconds * 1000.0 / 40;

  -- only moves after the opening, and not quick replies to a capture or a check
  with t as (
    select think_ms, blur_events, hidden_ms from public.fp_move_times(p_game, p_user)
     where ply >= 11 and not reflex and think_ms is not null
  ), s as (
    select count(*) as n, percentile_cont(0.5) within group (order by think_ms) as med, avg(think_ms) as mean, stddev_samp(think_ms) as sd from t
  )
  select s.n, s.med, s.mean, s.sd,
         (select avg((abs(think_ms - s.med) <= 0.25 * greatest(s.med, 500))::int) from t),
         (select avg((think_ms < 0.5 * per_move_ms)::int) from t),
         (select count(*) filter (where blur_events > 0 or hidden_ms > 1500) from t),
         (select coalesce(sum(hidden_ms), 0) from t)
    into n, med, mean, sd, near_med, fast_rel, blur_moves, hidden_total from s;

  if n >= 15 and mean > 0 and sd is not null then
    cv := sd / mean;
    -- unusually even move times (engines and scripts are far more regular than people)
    if cv < 0.25 then score := score + 30; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'regular_timing', 'points', 30, 'detail', format('move-time variation %s (people are usually above 0.6)', round(cv::numeric, 2))));
    elsif cv < 0.4 then score := score + 15; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'regular_timing', 'points', 15, 'detail', format('move-time variation %s (people are usually above 0.6)', round(cv::numeric, 2))));
    end if;
    if near_med >= 0.75 then score := score + 15; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'same_time_every_move', 'points', 15, 'detail', format('%s%% of moves took about the same time', round((near_med * 100)::numeric))));
    end if;
    -- very fast moves in a game that is not bullet: a slow time control answered at premove speed
    if g.time_kind <> 'bullet' and fast_rel >= 0.8 and per_move_ms >= 3000 then
      score := score + 10; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'fast_in_slow_game', 'points', 10, 'detail', format('%s%% of moves took under half the average time per move', round((fast_rel * 100)::numeric))));
    end if;
  end if;

  -- window focus lost while it was the player's move (advisory: can be innocent, and can be spoofed)
  if n >= 15 then
    blur_share := blur_moves::float8 / n;
    if blur_share >= 0.6 then score := score + 30; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'window_away', 'points', 30, 'detail', format('window lost focus on %s%% of moves', round((blur_share * 100)::numeric))));
    elsif blur_share >= 0.4 then score := score + 15; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'window_away', 'points', 15, 'detail', format('window lost focus on %s%% of moves', round((blur_share * 100)::numeric))));
    end if;
  end if;

  perf := public.fp_performance_z(p_user, coalesce(g.ended_at, now()));
  if perf is not null then
    z := (perf ->> 'z')::float8;
    if z >= 4 then score := score + 30; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'performance', 'points', 30, 'detail', format('scored %s from %s games where their rating predicts %s (z = %s)', perf ->> 'score', perf ->> 'games', perf ->> 'expected', perf ->> 'z')));
    elsif z >= 3 then score := score + 15; reasons := reasons || jsonb_build_array(jsonb_build_object('code', 'performance', 'points', 15, 'detail', format('scored %s from %s games where their rating predicts %s (z = %s)', perf ->> 'score', perf ->> 'games', perf ->> 'expected', perf ->> 'z')));
    end if;
  end if;

  return jsonb_build_object(
    'score', least(score, 100), 'reasons', reasons,
    'metrics', jsonb_build_object('moves', n, 'median_ms', round(coalesce(med, 0)::numeric), 'mean_ms', round(coalesce(mean, 0)::numeric), 'cv', round(coalesce(cv, 0)::numeric, 2),
                                  'blur_moves', coalesce(blur_moves, 0), 'hidden_ms', coalesce(hidden_total, 0), 'performance', perf));
end $$;
revoke all on function public.fp_assess(uuid, uuid) from public, anon, authenticated;

-- Stores a flag when a score reaches 40 (never for games with fewer than 20 half-moves: too little to judge).
create or replace function public.fp_flag_game(p_game uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g games; uid uuid; a jsonb;
begin
  select * into g from games where id = p_game;
  if not found or g.status <> 'finished' or not g.rated or g.ply < 20 or g.white_id is null or g.black_id is null then return; end if;
  foreach uid in array array[g.white_id, g.black_id] loop
    a := public.fp_assess(p_game, uid);
    if a is not null and (a ->> 'score')::int >= 40 then
      insert into fair_play_flags (game_id, user_id, score, reasons, metrics)
      values (p_game, uid, (a ->> 'score')::int, a -> 'reasons', a -> 'metrics')
      on conflict (game_id, user_id) do nothing;
    end if;
  end loop;
end $$;
revoke all on function public.fp_flag_game(uuid) from public, anon, authenticated;

create or replace function public.fp_on_game_finished() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.fp_flag_game(new.id);
  exception when others then
    -- the fair-play check must never be able to break finishing a game
    raise warning 'fair-play check failed for game %: %', new.id, sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.fp_on_game_finished() from public, anon, authenticated;
create trigger games_fair_play after update of status on public.games
  for each row when (old.status = 'active' and new.status = 'finished')
  execute function public.fp_on_game_finished();

-- ───────────────────────── daily sweep ─────────────────────────
create or replace function public.fair_play_sweep() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; added int := 0; k int;
begin
  -- (a) win-trading: the same two accounts playing many short rated games in a week that one of them nearly always wins
  for r in
    with pairs as (
      select least(white_id, black_id) as a, greatest(white_id, black_id) as b,
             count(*) as n,
             count(*) filter (where (result = 'white' and white_id = least(white_id, black_id)) or (result = 'black' and black_id = least(white_id, black_id))) as a_wins,
             count(*) filter (where (result = 'white' and white_id = greatest(white_id, black_id)) or (result = 'black' and black_id = greatest(white_id, black_id))) as b_wins,
             avg(ply) as avg_ply,
             (array_agg(id order by ended_at desc))[1] as latest
        from games
       where status = 'finished' and rated and rating_voided_at is null and ended_at > now() - interval '7 days'
         and white_id is not null and black_id is not null
       group by 1, 2
    )
    select * from pairs where n >= 8 and greatest(a_wins, b_wins)::float8 / n >= 0.85 and avg_ply < 30
  loop
    begin
      for k in 1..2 loop
        insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
        values (r.latest, case when k = 1 then r.a else r.b end, 60,
                jsonb_build_array(jsonb_build_object('code', 'win_trading', 'points', 60,
                  'detail', format('%s rated games between the same two accounts in 7 days, one side won %s%%, average length %s half-moves', r.n, round((greatest(r.a_wins, r.b_wins)::float8 / r.n * 100)::numeric), round(r.avg_ply::numeric)))),
                jsonb_build_object('pair_games', r.n, 'a_wins', r.a_wins, 'b_wins', r.b_wins), 'sweep')
        on conflict (game_id, user_id) do nothing;
        if found then added := added + 1; end if;
      end loop;
    end;
  end loop;

  -- (b) accounts performing far above their rating over their recent games
  for r in
    select distinct u.user_id, (select id from games where status = 'finished' and rated and (white_id = u.user_id or black_id = u.user_id) order by ended_at desc limit 1) as latest,
           public.fp_performance_z(u.user_id) as perf
      from (select white_id as user_id from games where status = 'finished' and rated and ended_at > now() - interval '2 days' and white_id is not null
            union select black_id from games where status = 'finished' and rated and ended_at > now() - interval '2 days' and black_id is not null) u
  loop
    if r.perf is not null and (r.perf ->> 'z')::float8 >= 4 and r.latest is not null then
      insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
      values (r.latest, r.user_id, 55,
              jsonb_build_array(jsonb_build_object('code', 'performance', 'points', 55,
                'detail', format('scored %s from %s games where their rating predicts %s (z = %s)', r.perf ->> 'score', r.perf ->> 'games', r.perf ->> 'expected', r.perf ->> 'z'))),
              jsonb_build_object('performance', r.perf), 'sweep')
      on conflict (game_id, user_id) do nothing;
      if found then added := added + 1; end if;
    end if;
  end loop;
  return added;
end $$;
revoke all on function public.fair_play_sweep() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobname) from cron.job where jobname = 'chessmatey-fair-play-sweep';
    perform cron.schedule('chessmatey-fair-play-sweep', '15 3 * * *', 'select public.fair_play_sweep()');
  end if;
end $$;

-- ───────────────────────── moderator tools ─────────────────────────
create or replace function public.mod_fp_list(p_status text default 'open', p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if p_status not in ('open', 'cleared', 'confirmed') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select f.id, f.game_id, f.user_id, p.username, f.score, f.reasons, f.metrics, f.engine, f.status, f.source, f.note, f.created_at,
           public.is_suspended(f.user_id) as suspended,
           (select count(*) from fair_play_flags o where o.user_id = f.user_id and o.status = 'confirmed') as confirmed_before,
           (select count(*) from fair_play_flags o where o.user_id = f.user_id) as flags_total,
           (select count(*) from reports r where r.reported_id = f.user_id and r.created_at > now() - interval '30 days') as reports_30d,
           g.time_kind, g.base_seconds, g.increment_seconds,
           case when g.white_id = f.user_id then g.white_rating_before else g.black_rating_before end as rating_before,
           p.created_at as account_created
      from fair_play_flags f
      join profiles p on p.id = f.user_id
      join games g on g.id = f.game_id
     where f.status = p_status
     order by f.score desc, f.created_at desc
     limit least(greatest(p_limit, 1), 200)) x), '[]'::jsonb);
end $$;

-- Everything a moderator needs to review one game for one player, including the position before every move
-- (so the browser can run Stockfish on it) and the server-measured move times.
create or replace function public.mod_fp_game(p_game uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare g games;
begin
  perform public.assert_admin();
  select * into g from games where id = p_game;
  if not found then raise exception 'game_not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'white', (select username from profiles where id = g.white_id), 'black', (select username from profiles where id = g.black_id),
    'white_id', g.white_id, 'black_id', g.black_id, 'result', g.result, 'end_reason', g.end_reason,
    'time_kind', g.time_kind, 'base_seconds', g.base_seconds, 'increment_seconds', g.increment_seconds, 'rated', g.rated,
    'voided', g.rating_voided_at is not null,
    'moves', coalesce((select jsonb_agg(jsonb_build_object('ply', m.ply, 'uci', m.uci, 'san', m.san, 'fen_after', m.fen_after) order by m.ply) from moves m where m.game_id = p_game), '[]'::jsonb),
    'times', coalesce((select jsonb_agg(jsonb_build_object('ply', t.ply, 'think_ms', t.think_ms, 'reflex', t.reflex, 'blur', t.blur_events, 'hidden_ms', t.hidden_ms) order by t.ply) from public.fp_move_times(p_game, p_user) t), '[]'::jsonb));
end $$;

-- Records the result of a moderator's Stockfish analysis. Score contribution is capped, and only counted with 20+ analysed moves.
create or replace function public.mod_fp_record_engine(p_game uuid, p_user uuid, p_engine jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  moves_n int := coalesce((p_engine ->> 'moves')::int, 0);
  top1 float8 := coalesce((p_engine ->> 'top1')::float8, 0);
  top3 float8 := coalesce((p_engine ->> 'top3')::float8, 0);
  acpl float8 := coalesce((p_engine ->> 'acpl')::float8, 999);
  v_rating float8;
  pts int := 0;
  new_reasons jsonb;
  existing fair_play_flags;
begin
  perform public.assert_admin();
  if moves_n not between 0 and 300 or top1 not between 0 and 1 or top3 not between 0 and 1 or acpl < 0 then raise exception 'bad_engine_result' using errcode = 'P0001'; end if;
  if not exists (select 1 from games where id = p_game and (white_id = p_user or black_id = p_user)) then raise exception 'not_a_player' using errcode = 'P0001'; end if;
  select case when white_id = p_user then white_rating_before else black_rating_before end into v_rating from games where id = p_game;

  if moves_n >= 20 then
    if top3 >= 0.92 then pts := pts + 30; elsif top3 >= 0.85 then pts := pts + 20; end if;
    if acpl <= 10 then pts := pts + 30; elsif acpl <= (case when coalesce(v_rating, 0) < 2000 then 22 else 16 end) then pts := pts + 15; end if;
    if top1 >= 0.70 then pts := pts + 20; end if;
  end if;
  pts := least(pts, 80);

  select * into existing from fair_play_flags where game_id = p_game and user_id = p_user;
  if not found then
    insert into fair_play_flags (game_id, user_id, score, reasons, metrics, engine, source)
    values (p_game, p_user, 0, '[]'::jsonb, '{}'::jsonb, p_engine, 'game');
    select * into existing from fair_play_flags where game_id = p_game and user_id = p_user;
  end if;
  -- the engine reason replaces any earlier engine reason; the other reasons keep their points
  new_reasons := coalesce((select jsonb_agg(r) from jsonb_array_elements(existing.reasons) r where r ->> 'code' <> 'engine_match'), '[]'::jsonb);
  if pts > 0 then
    new_reasons := new_reasons || jsonb_build_array(jsonb_build_object('code', 'engine_match', 'points', pts,
      'detail', format('%s analysed moves: top-move match %s%%, top-3 %s%%, average centipawn loss %s', moves_n, round((top1 * 100)::numeric), round((top3 * 100)::numeric), round(acpl::numeric, 1))));
  end if;
  update fair_play_flags
     set engine = p_engine, reasons = new_reasons,
         score = least(100, coalesce((select sum((r ->> 'points')::int) from jsonb_array_elements(new_reasons) r), 0)),
         status = case when status = 'cleared' then 'open' else status end
   where id = existing.id;
  insert into mod_actions (admin_id, action, target, detail)
  values (auth.uid(), 'fair_play_engine', p_user, format('game %s: %s moves, top3 %s, acpl %s', p_game, moves_n, round(top3::numeric, 2), round(acpl::numeric, 1)));
end $$;

-- Reverse the rating changes of one game: the player who gained loses those points, the one who lost gets them back.
create or replace function public.fp_void_game_rating(p_game uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g games; w_delta float8; b_delta float8;
begin
  select * into g from games where id = p_game for update;
  if not found or g.rating_voided_at is not null or not g.rated or g.white_rating_after is null or g.black_rating_after is null then return; end if;
  w_delta := g.white_rating_after - g.white_rating_before;
  b_delta := g.black_rating_after - g.black_rating_before;
  update ratings set rating = greatest(100, rating - w_delta), updated_at = now() where user_id = g.white_id and kind = g.time_kind;
  update ratings set rating = greatest(100, rating - b_delta), updated_at = now() where user_id = g.black_id and kind = g.time_kind;
  insert into rating_history (user_id, kind, rating, delta, game_id)
  select g.white_id, g.time_kind, rating, -w_delta, g.id from ratings where user_id = g.white_id and kind = g.time_kind;
  insert into rating_history (user_id, kind, rating, delta, game_id)
  select g.black_id, g.time_kind, rating, -b_delta, g.id from ratings where user_id = g.black_id and kind = g.time_kind;
  update games set rating_voided_at = now() where id = g.id;
end $$;
revoke all on function public.fp_void_game_rating(uuid) from public, anon, authenticated;

-- A moderator's decision on a flag. 'confirm' suspends the account for a year, reverses that game's rating changes,
-- and is written to the moderation log. 'clear' closes the flag with no action.
create or replace function public.mod_fp_decide(p_flag bigint, p_decision text, p_note text default '') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f fair_play_flags;
begin
  perform public.assert_admin();
  if p_decision not in ('clear', 'confirm') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if p_decision = 'confirm' and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into f from fair_play_flags where id = p_flag for update;
  if not found then raise exception 'flag_not_found' using errcode = 'P0001'; end if;
  if f.status <> 'open' then raise exception 'already_decided' using errcode = 'P0001'; end if;
  if p_decision = 'confirm' and (f.user_id = auth.uid() or public.is_admin(f.user_id)) then raise exception 'cannot_suspend_admin' using errcode = 'P0001'; end if;

  update fair_play_flags set status = case p_decision when 'confirm' then 'confirmed' else 'cleared' end,
         decided_by = auth.uid(), decided_at = now(), note = left(coalesce(p_note, ''), 500) where id = f.id;
  if p_decision = 'confirm' then
    perform public.mod_suspend(f.user_id, 8760, 'Fair play violation: ' || left(trim(p_note), 400));
    perform public.fp_void_game_rating(f.game_id);
    -- other open flags on the same account are settled by the same decision
    update fair_play_flags set status = 'confirmed', decided_by = auth.uid(), decided_at = now(), note = 'settled with flag ' || f.id
     where user_id = f.user_id and status = 'open' and id <> f.id;
  end if;
  insert into mod_actions (admin_id, action, target, detail)
  values (auth.uid(), 'fair_play_' || p_decision, f.user_id, format('flag %s (score %s): %s', f.id, f.score, left(coalesce(p_note, ''), 300)));
end $$;

do $$
declare f text;
begin
  foreach f in array array['mod_fp_list(text,int)', 'mod_fp_game(uuid,uuid)', 'mod_fp_record_engine(uuid,uuid,jsonb)', 'mod_fp_decide(bigint,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
