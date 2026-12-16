-- Reports on games, appeals, notifications, shared-browser links, rapid-climb flags (rolled back at the end).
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


create function pg_temp.sd(sql text) returns bigint language plpgsql security definer as $$ declare n bigint; begin execute sql into n; return n; end $$;
create function pg_temp.notes(u uuid, k text) returns bigint language sql security definer as $$ select count(*) from public.notifications where user_id = u and kind = k $$;
create function pg_temp.suspended(u uuid) returns boolean language sql security definer as $$ select exists (select 1 from public.suspensions where user_id = u and until > now()) $$;
create function pg_temp.flag_for(u uuid) returns bigint language sql security definer as $$ select id from public.fair_play_flags where user_id = u and status = 'open' order by score desc limit 1 $$;
create function pg_temp.flag_status(fid bigint) returns text language sql security definer as $$ select status from public.fair_play_flags where id = fid $$;
create function pg_temp.report_resolved(rid uuid) returns boolean language sql security definer as $$ select resolved from public.reports where id = rid $$;
create function pg_temp.first_report(reporter uuid) returns uuid language sql security definer as $$ select id from public.reports where reporter_id = reporter order by created_at limit 1 $$;
create function pg_temp.hash_stored(tok text) returns boolean language sql security definer as $$
  select exists (select 1 from public.device_links where device_hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex')) and not exists (select 1 from public.device_links where device_hash = tok) $$;
create function pg_temp.game_of(a uuid) returns uuid language sql security definer as $$ select id from public.games where white_id = a order by created_at limit 1 $$;

reset role;
insert into auth.users (id, raw_user_meta_data) select pg_temp.u(n), jsonb_build_object('username', 'mod2_user_' || n) from generate_series(1, 7) n;
insert into public.admins (user_id) values (pg_temp.u(7));
-- u1 and u2 played a finished game; u3 is a bystander
select pg_temp.mkgame(pg_temp.u(1), pg_temp.u(2), 60, 'human', true, 'blitz', 300, 'w');
select pg_temp.mkgame(pg_temp.u(2), pg_temp.u(1), 60, 'regular', true, 'blitz', 300, 'w');

-- 1. reports go through report_user and only about people you played
select pg_temp.act_as(pg_temp.u(1));
select pg_temp.must_fail($$insert into public.reports (reporter_id, reported_id, reason) values (auth.uid(), pg_temp.u(2), 'direct insert')$$, 'direct inserts into reports are no longer allowed');
select pg_temp.must_fail($$select public.report_user(pg_temp.u(1), null, 'other', 'myself')$$, 'cannot report yourself');
select pg_temp.must_fail($$select public.report_user(pg_temp.u(2), null, 'nonsense', 'bad category')$$, 'unknown category is refused');
select pg_temp.must_fail($$select public.report_user(pg_temp.u(2), null, 'abuse', '  ')$$, 'a reason is required');
select pg_temp.must_fail($$select public.report_user(pg_temp.u(3), pg_temp.game_of(pg_temp.u(1)), 'cheating', 'not my opponent')$$, 'cannot attach a game you did not play with that person');
select public.report_user(pg_temp.u(2), pg_temp.game_of(pg_temp.u(1)), 'cheating', 'moved like an engine');
select pg_temp.ok(true, 'a player reports their opponent from a game');
select pg_temp.must_fail($$select public.report_user(pg_temp.u(2), pg_temp.game_of(pg_temp.u(1)), 'cheating', 'again')$$, 'the same open report cannot be filed twice');
select public.report_user(pg_temp.u(3), null, 'username', 'offensive name');
select pg_temp.ok(true, 'reports without a game are allowed (profile reports)');
select pg_temp.act_as_owner();
select pg_temp.ok(exists (select 1 from public.fair_play_flags where user_id = pg_temp.u(2) and reasons @> '[{"code":"player_report"}]' and score = 0), 'a cheating report on a finished game queues it for the engine check');

-- 2. a moderator resolving a report tells the reporter
select pg_temp.act_as(pg_temp.u(7));
select pg_temp.ok(jsonb_array_length(public.mod_list_reports(false, 50)) = 2, 'moderator sees both open reports');
select pg_temp.ok((public.mod_list_reports(false, 50) -> 0 ->> 'category') is not null, 'reports carry a category');
select public.mod_resolve_report(pg_temp.first_report(pg_temp.u(1)), 'looked at it');
select pg_temp.act_as_owner();
select pg_temp.ok(pg_temp.notes(pg_temp.u(1), 'report_update') = 1, 'reporter is notified when a report is resolved');

-- 3. suspension notice and appeals
select pg_temp.act_as(pg_temp.u(7));
select public.mod_suspend(pg_temp.u(2), 48, 'Fair play violation: test');
select pg_temp.act_as_owner();
select pg_temp.ok(pg_temp.notes(pg_temp.u(2), 'moderation') = 1, 'a suspended player is told');
select pg_temp.act_as(pg_temp.u(3));
select pg_temp.must_fail($$select public.submit_appeal('I am not suspended but trying')$$, 'only suspended players can appeal');
select pg_temp.ok(public.my_suspension() is null, 'no suspension notice for an active player');
select pg_temp.act_as(pg_temp.u(2));
select pg_temp.ok(public.my_suspension() ->> 'reason' like 'Fair play violation%', 'suspended player can read their own suspension');
select pg_temp.must_fail($$select public.submit_appeal('short')$$, 'a one-word appeal is refused');
select public.submit_appeal('I did not use an engine, I play fast because I know this opening well.');
select pg_temp.ok(public.my_suspension() -> 'appeal' ->> 'status' = 'open', 'the appeal shows as open');
select pg_temp.must_fail($$select public.submit_appeal('Second appeal while the first is still open.')$$, 'only one open appeal at a time');
select pg_temp.must_fail($$select public.mod_list_appeals('open', 10)$$, 'players cannot list appeals');
select pg_temp.must_fail($$select * from public.appeals$$, 'players cannot read the appeals table');
select pg_temp.act_as(pg_temp.u(7));
select pg_temp.ok(jsonb_array_length(public.mod_list_appeals('open', 10)) = 1, 'moderator sees the open appeal');
select pg_temp.must_fail($$select public.mod_decide_appeal((public.mod_list_appeals('open', 10) -> 0 ->> 'id')::uuid, 'lift', '')$$, 'a decision needs a note');
select public.mod_decide_appeal((public.mod_list_appeals('open', 10) -> 0 ->> 'id')::uuid, 'uphold', 'Timing and engine match are conclusive.');
select pg_temp.act_as_owner();
select pg_temp.ok(pg_temp.suspended(pg_temp.u(2)), 'an upheld appeal keeps the suspension');
select pg_temp.ok(pg_temp.notes(pg_temp.u(2), 'appeal_update') = 1, 'the player is told the decision');
select pg_temp.act_as(pg_temp.u(2));
select pg_temp.must_fail($$select public.submit_appeal('I would like to appeal again with more words.')$$, 'no second appeal for the same suspension once upheld');

-- a fresh suspension for another player is lifted on appeal
select pg_temp.act_as(pg_temp.u(7));
select public.mod_suspend(pg_temp.u(4), 24, 'Abusive chat');
select pg_temp.act_as(pg_temp.u(4));
select public.submit_appeal('That message was a joke between friends, I am sorry it was misread.');
select pg_temp.act_as(pg_temp.u(7));
select public.mod_decide_appeal((public.mod_list_appeals('open', 10) -> 0 ->> 'id')::uuid, 'lift', 'First offence, warning given.');
select pg_temp.act_as_owner();
select pg_temp.ok(not pg_temp.suspended(pg_temp.u(4)), 'a lifted appeal ends the suspension');

-- 4. confirming a fair-play flag closes the game's reports and tells the reporter
select pg_temp.act_as(pg_temp.u(1));
select public.report_user(pg_temp.u(5), null, 'abuse', 'unrelated report so there are two reporters');
select pg_temp.act_as_owner();
select pg_temp.mkgame(pg_temp.u(1), pg_temp.u(5), 60, 'regular', true, 'blitz', 300, 'w');
select pg_temp.act_as(pg_temp.u(5));
select public.report_user(pg_temp.u(1), (select id from public.games where white_id = pg_temp.u(1) and black_id = pg_temp.u(5)), 'cheating', 'regular as a clock');
select pg_temp.act_as(pg_temp.u(7));
do $$ declare fid bigint; begin
  fid := pg_temp.flag_for(pg_temp.u(1));
  perform public.mod_fp_decide(fid, 'confirm', 'Machine-regular timing and engine match.');
  if pg_temp.flag_status(fid) <> 'confirmed' then raise exception 'FAIL: flag not confirmed'; end if;
  raise notice 'PASS: moderator confirms the flag';
end $$;
select pg_temp.act_as_owner();
select pg_temp.ok(pg_temp.notes(pg_temp.u(5), 'report_update') = 1, 'the reporter of the game hears that action was taken');
select pg_temp.ok((select payload ->> 'message' from public.notifications where user_id = pg_temp.u(5) and kind = 'report_update') like '%action was taken%', 'and the message does not name what was decided');

-- 5. same-browser link
select pg_temp.act_as(pg_temp.u(2));
select pg_temp.must_fail($$select public.touch_device('short')$$, 'a too-short browser token is refused');
select pg_temp.must_fail($$select public.touch_device('contains spaces and symbols!!')$$, 'a malformed browser token is refused');
select public.touch_device('abcdefghijklmnopqrstuvwxyz012345');
select pg_temp.act_as(pg_temp.u(3));
select public.touch_device('abcdefghijklmnopqrstuvwxyz012345');
select public.touch_device('abcdefghijklmnopqrstuvwxyz012345');
select pg_temp.act_as(pg_temp.u(4));
select public.touch_device('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz');
select pg_temp.act_as_owner();
select pg_temp.ok(pg_temp.hash_stored('abcdefghijklmnopqrstuvwxyz012345'), 'only a hash of the token is stored');
select pg_temp.ok((select count(*) from public.device_links where user_id = pg_temp.u(3)) = 1, 'repeating a visit does not add rows');
select pg_temp.act_as(pg_temp.u(3));
select pg_temp.must_fail($$select * from public.device_links$$, 'players cannot read device links');
select pg_temp.must_fail($$select public.mod_linked_accounts(pg_temp.u(2))$$, 'players cannot ask who shares a browser');
select pg_temp.act_as(pg_temp.u(7));
select pg_temp.ok(jsonb_array_length(public.mod_linked_accounts(pg_temp.u(2))) = 1 and (public.mod_linked_accounts(pg_temp.u(2)) -> 0 ->> 'username') = 'mod2_user_3', 'moderator sees accounts that share a browser');
select pg_temp.ok(jsonb_array_length(public.mod_linked_accounts(pg_temp.u(4))) = 0, 'a different browser is not linked');

-- 6. win-trading between accounts that share a browser scores higher
select pg_temp.act_as_owner();
do $$ declare i int; begin
  for i in 1..9 loop perform pg_temp.mkgame(pg_temp.u(2), pg_temp.u(3), 12, 'human', true, 'bullet', 60, 'w', false, now() - make_interval(hours => i)); end loop;
end $$;
select public.fair_play_sweep();
select pg_temp.ok((select max(score) from public.fair_play_flags where user_id = pg_temp.u(2) and source = 'sweep' and reasons @> '[{"code":"win_trading"}]') = 85, 'win-trading with a shared browser scores 85');
select pg_temp.ok((select metrics ->> 'shared_browser' from public.fair_play_flags where user_id = pg_temp.u(2) and source = 'sweep' and reasons @> '[{"code":"win_trading"}]' limit 1) = 'true', 'and the flag records the shared browser');

-- 7. rapid climb: a new account that gained 400 points in 12 games
select pg_temp.sd($$insert into public.rating_history (user_id, kind, rating, delta, game_id, created_at)
  select pg_temp.u(6), 'rapid', 400 + g * 40, 40, gen_random_uuid(), now() - interval '3 hours' + make_interval(mins => g) from generate_series(1, 12) g returning 1$$);
select pg_temp.sd($$select 1$$);
select pg_temp.mkgame(pg_temp.u(6), pg_temp.u(4), 40, 'human', true, 'rapid', 600, 'w', false, now() - interval '1 hour');
select public.fair_play_sweep();
select pg_temp.ok(exists (select 1 from public.fair_play_flags where user_id = pg_temp.u(6) and reasons @> '[{"code":"rapid_climb"}]'), 'a rapid climb is flagged for review');
select pg_temp.ok(not exists (select 1 from public.fair_play_flags where user_id = pg_temp.u(5) and reasons @> '[{"code":"rapid_climb"}]'), 'ordinary players are not');
rollback;
