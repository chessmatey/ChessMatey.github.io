-- Fair play: server-side signals, flags, sweep, moderator decisions (rolled back at the end).
begin;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  reset role; set local role authenticated;
end $$;
create function pg_temp.act_as_owner() returns void language plpgsql as $$ begin reset role; end $$;
create function pg_temp.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'PASS (blocked): %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- Builds a finished game. think: 'regular' (White takes 3 s every move; Black varies) or 'human' (varied). blur: window lost focus on every move of the white player.
create function pg_temp.mkgame(w uuid, b uuid, plies int, think text, rated boolean, kind public.rating_kind, base int, winner text, blur boolean default false, ended timestamptz default now())
returns uuid language plpgsql as $$
declare gid uuid := gen_random_uuid(); t timestamptz := ended - make_interval(secs => plies * 6 + 60); p int; ms int;
begin
  insert into public.games (id, white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, white_ms, black_ms, ply, started_at)
  values (gid, w, b, 'active', kind, base, 0, rated, base * 1000, base * 1000, plies, t);
  for p in 1..plies loop
    ms := case when think = 'regular' and p % 2 = 1 then 3000 else 700 + ((p * 7919) % 9000) end;
    t := t + make_interval(secs => ms / 1000.0);
    insert into public.moves (game_id, ply, san, uci, fen_after, white_ms, black_ms, created_at)
    values (gid, p, 'Nf3', 'g1f3', 'x', 1, 1, t);
    if blur and p % 2 = 1 then
      insert into public.move_telemetry (game_id, ply, user_id, blur_events, hidden_ms) values (gid, p, w, 2, 4000);
    end if;
  end loop;
  update public.games set status = 'finished', result = case winner when 'w' then 'white' when 'b' then 'black' else 'draw' end::public.game_result,
         end_reason = 'resignation', ended_at = ended,
         white_rating_before = 1500, black_rating_before = 1500,
         white_rating_after = case winner when 'w' then 1516 when 'b' then 1484 else 1500 end,
         black_rating_after = case winner when 'b' then 1516 when 'w' then 1484 else 1500 end
   where id = gid;
  return gid;
end $$;

-- the test user for the moderator part cannot read the tables, so look flags up through definer helpers
create function pg_temp.flag_id(u uuid, src text default null) returns bigint language sql security definer as $$
  select id from public.fair_play_flags where user_id = u and status = 'open' and (src is null or source = src) order by score desc limit 1 $$;
create function pg_temp.flag_game(fid bigint) returns uuid language sql security definer as $$ select game_id from public.fair_play_flags where id = fid $$;
create function pg_temp.flag_score(fid bigint) returns int language sql security definer as $$ select score from public.fair_play_flags where id = fid $$;
create function pg_temp.flag_status(fid bigint) returns text language sql security definer as $$ select status from public.fair_play_flags where id = fid $$;
create function pg_temp.rating_of(u uuid) returns float8 language sql security definer as $$ select rating from public.ratings where user_id = u and kind = 'blitz' $$;
create function pg_temp.set_rating(u uuid, r float8) returns void language sql security definer as $$ update public.ratings set rating = r where user_id = u and kind = 'blitz' $$;
create function pg_temp.suspended(u uuid) returns boolean language sql security definer as $$ select exists (select 1 from public.suspensions where user_id = u and until > now()) $$;
create function pg_temp.voided(g uuid) returns boolean language sql security definer as $$ select rating_voided_at is not null from public.games where id = g $$;
create function pg_temp.logged(act text, u uuid) returns boolean language sql security definer as $$ select exists (select 1 from public.mod_actions where action = act and target = u) $$;
create function pg_temp.mk(w uuid, b uuid) returns uuid language sql security definer as $$ select pg_temp.mkgame(w, b, 60, 'regular', true, 'blitz', 300, 'w') $$;

reset role;
insert into auth.users (id, raw_user_meta_data) select pg_temp.u(n), jsonb_build_object('username', 'fp_user_' || n) from generate_series(1, 6) n;
insert into public.admins (user_id) values (pg_temp.u(6));

-- 1. a player with machine-regular move times is flagged; the human opponent in the same game is not
select pg_temp.mkgame(pg_temp.u(1), pg_temp.u(2), 60, 'regular', true, 'blitz', 300, 'w');
select pg_temp.ok(exists (select 1 from fair_play_flags f where f.user_id = pg_temp.u(1) and f.score >= 40 and f.reasons @> '[{"code":"regular_timing"}]'), 'regular move times are flagged');
select pg_temp.ok(not exists (select 1 from fair_play_flags where user_id = pg_temp.u(2)), 'the same game does not flag the other player');

-- 2. varied human timing is not flagged
select pg_temp.mkgame(pg_temp.u(3), pg_temp.u(4), 60, 'human', true, 'blitz', 300, 'w');
select pg_temp.ok(not exists (select 1 from fair_play_flags where user_id in (pg_temp.u(3), pg_temp.u(4))), 'varied human move times are not flagged');

-- 3. the window being away on every move is not enough by itself (a single advisory signal stays below the threshold)...
select pg_temp.mkgame(pg_temp.u(3), pg_temp.u(4), 60, 'human', true, 'blitz', 300, 'b', true);
select pg_temp.ok(not exists (select 1 from fair_play_flags where user_id = pg_temp.u(3)), 'window-away alone does not flag');
-- ...but it adds up with other signals
select pg_temp.mkgame(pg_temp.u(5), pg_temp.u(4), 60, 'regular', true, 'blitz', 300, 'w', true);
select pg_temp.ok((select score from fair_play_flags where user_id = pg_temp.u(5)) >= 70, 'window-away adds to regular timing');
select pg_temp.ok((select reasons @> '[{"code":"window_away"}]' from fair_play_flags where user_id = pg_temp.u(5)), 'reasons name every signal with points');

-- 4. short and unrated games are never flagged
select pg_temp.mkgame(pg_temp.u(2), pg_temp.u(4), 16, 'regular', true, 'blitz', 300, 'w');
select pg_temp.mkgame(pg_temp.u(2), pg_temp.u(4), 60, 'regular', false, 'blitz', 300, 'w');
select pg_temp.ok(not exists (select 1 from fair_play_flags where user_id = pg_temp.u(2)), 'short or unrated games are not assessed');

-- 5. performance far above rating over many games
do $$ declare i int; begin
  for i in 1..20 loop perform pg_temp.mkgame(pg_temp.u(2), pg_temp.u(4), 30, 'human', true, 'rapid', 600, 'w', false, now() - make_interval(hours => 40 - i)); end loop;
end $$;
select pg_temp.ok((public.fp_performance_z(pg_temp.u(2)) ->> 'z')::float8 > 4, '20 wins from 20 at equal rating is far above expectation');
select pg_temp.ok(public.fp_performance_z(pg_temp.u(6)) is null, 'no games: no performance figure');

-- 6. sweep: win-trading pair, and performance outlier
do $$ declare i int; begin
  for i in 1..9 loop perform pg_temp.mkgame(pg_temp.u(1), pg_temp.u(3), 12, 'human', true, 'bullet', 60, 'w', false, now() - make_interval(hours => i)); end loop;
end $$;
select public.fair_play_sweep();
select pg_temp.ok(exists (select 1 from fair_play_flags where source = 'sweep' and user_id = pg_temp.u(1) and reasons @> '[{"code":"win_trading"}]'), 'win-trading pair flagged (winner)');
select pg_temp.ok(exists (select 1 from fair_play_flags where source = 'sweep' and user_id = pg_temp.u(3) and reasons @> '[{"code":"win_trading"}]'), 'win-trading pair flagged (loser)');
select pg_temp.ok(exists (select 1 from fair_play_flags where source = 'sweep' and user_id = pg_temp.u(2) and reasons @> '[{"code":"performance"}]'), 'performance outlier flagged by the sweep');

-- 7. access control: ordinary players can see nothing and call nothing
select pg_temp.act_as(pg_temp.u(1));
select pg_temp.must_fail('select * from public.fair_play_flags', 'players cannot read flags');
select pg_temp.must_fail('select * from public.move_telemetry', 'players cannot read telemetry');
select pg_temp.must_fail($$select public.record_move_telemetry(gen_random_uuid(), 1, auth.uid(), 5, 5)$$, 'players cannot write telemetry');
select pg_temp.must_fail($$select public.fp_assess(gen_random_uuid(), auth.uid())$$, 'players cannot run assessments');
select pg_temp.must_fail($$select public.fair_play_sweep()$$, 'players cannot run the sweep');
select pg_temp.must_fail($$select public.mod_fp_list('open', 10)$$, 'non-admins cannot list flags');
select pg_temp.must_fail($$select public.mod_fp_decide(1, 'confirm', 'cheating')$$, 'non-admins cannot decide');

-- 8. moderator workflow
select pg_temp.act_as(pg_temp.u(6));
select pg_temp.ok(jsonb_array_length(public.mod_fp_list('open', 50)) >= 3, 'admin lists open flags, highest score first');
select pg_temp.ok((public.mod_fp_list('open', 50) -> 0 ->> 'score')::int >= (public.mod_fp_list('open', 50) -> 1 ->> 'score')::int, 'flags are sorted by score');
select pg_temp.must_fail($$select public.mod_fp_list('weird', 10)$$, 'bad status rejected');

-- engine analysis result raises the score, and it is range-checked
do $$
declare gid uuid; fid bigint; before_score int; after_score int;
begin
  fid := pg_temp.flag_id(pg_temp.u(1), 'game'); gid := pg_temp.flag_game(fid); before_score := pg_temp.flag_score(fid);
  perform public.mod_fp_record_engine(gid, pg_temp.u(1), '{"moves":30,"top1":0.8,"top3":0.95,"acpl":7,"depth":12}'::jsonb);
  after_score := pg_temp.flag_score(fid);
  if after_score <= before_score then raise exception 'FAIL: engine result did not raise score (% -> %)', before_score, after_score; end if;
  raise notice 'PASS: engine analysis raises the score (% -> %)', before_score, after_score;
  begin
    perform public.mod_fp_record_engine(gid, pg_temp.u(1), '{"moves":30,"top1":1.5,"top3":0.95,"acpl":7}'::jsonb);
    raise exception 'FAIL: out-of-range engine result accepted';
  exception when sqlstate 'P0001' then raise notice 'PASS: out-of-range engine result rejected'; end;
  begin
    perform public.mod_fp_record_engine(gid, pg_temp.u(4), '{"moves":30,"top1":0.5,"top3":0.5,"acpl":30}'::jsonb);
    raise exception 'FAIL: engine result for a non-player accepted';
  exception when sqlstate 'P0001' then raise notice 'PASS: engine result for a non-player rejected'; end;
end $$;
-- too few analysed moves adds nothing
do $$ declare fid bigint; s1 int; s2 int; begin
  fid := pg_temp.flag_id(pg_temp.u(5)); s1 := pg_temp.flag_score(fid);
  perform public.mod_fp_record_engine(pg_temp.flag_game(fid), pg_temp.u(5), '{"moves":10,"top1":1,"top3":1,"acpl":0}'::jsonb);
  s2 := pg_temp.flag_score(fid);
  if s1 <> s2 then raise exception 'FAIL: 10 analysed moves changed the score'; end if;
  raise notice 'PASS: fewer than 20 analysed moves adds no points';
end $$;

-- clearing needs no reason and changes nothing else
do $$ declare fid bigint; begin
  fid := pg_temp.flag_id(pg_temp.u(3));
  perform public.mod_fp_decide(fid, 'clear', '');
  if pg_temp.flag_status(fid) <> 'cleared' then raise exception 'FAIL: not cleared'; end if;
  raise notice 'PASS: flag cleared';
  begin perform public.mod_fp_decide(fid, 'clear', ''); raise exception 'FAIL: decided twice';
  exception when sqlstate 'P0001' then raise notice 'PASS: a decided flag cannot be decided again'; end;
end $$;

-- confirming needs a reason, suspends the account and reverses that game's rating change
do $$
declare fid bigint; gid uuid; r_w float8; r_l float8; r_w2 float8;
begin
  perform pg_temp.set_rating(pg_temp.u(5), 1516); perform pg_temp.set_rating(pg_temp.u(4), 1484);
  fid := pg_temp.flag_id(pg_temp.u(5)); gid := pg_temp.flag_game(fid);
  begin perform public.mod_fp_decide(fid, 'confirm', ''); raise exception 'FAIL: confirmed without a reason';
  exception when sqlstate 'P0001' then raise notice 'PASS: confirming needs a reason'; end;
  perform public.mod_fp_decide(fid, 'confirm', 'engine-like play, window away, regular timing');
  if not pg_temp.suspended(pg_temp.u(5)) then raise exception 'FAIL: confirmed cheater not suspended'; end if;
  raise notice 'PASS: confirmed account is suspended';
  r_w := pg_temp.rating_of(pg_temp.u(5)); r_l := pg_temp.rating_of(pg_temp.u(4));
  if r_w <> 1500 or r_l <> 1500 then raise exception 'FAIL: ratings not reversed (% / %)', r_w, r_l; end if;
  raise notice 'PASS: the game''s rating change is reversed for both players';
  if not pg_temp.voided(gid) then raise exception 'FAIL: game not marked voided'; end if;
  raise notice 'PASS: game marked voided';
  if not pg_temp.logged('fair_play_confirm', pg_temp.u(5)) then raise exception 'FAIL: not logged'; end if;
  raise notice 'PASS: decision is in the moderation log';
end $$;

-- admins cannot be confirmed as cheaters
do $$ declare gid uuid; fid bigint; begin
  gid := pg_temp.mk(pg_temp.u(6), pg_temp.u(4));
  fid := pg_temp.flag_id(pg_temp.u(6));
  begin perform public.mod_fp_decide(fid, 'confirm', 'testing'); raise exception 'FAIL: admin confirmed against admin';
  exception when sqlstate 'P0001' then raise notice 'PASS: admins cannot be sanctioned through fair play'; end;
end $$;
rollback;
