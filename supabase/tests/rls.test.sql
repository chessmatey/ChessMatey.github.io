-- Behavioural tests for the schema, RLS policies and privilege hardening.
-- Run against a scratch database after the migration:  psql -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
-- Everything happens in one transaction that is rolled back at the end.
begin;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  reset role;
  set local role authenticated;
end $$;

create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  reset role;
  set local role anon;
end $$;

create function pg_temp.act_as_admin() returns void language plpgsql as $$
begin
  reset role;
end $$;

create function pg_temp.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'PASS (blocked): %', label;
    return;
  end;
  raise exception 'FAIL (was allowed): %', label;
end $$;

create function pg_temp.expect(actual bigint, wanted bigint, label text) returns void language plpgsql as $$
begin
  if actual is distinct from wanted then
    raise exception 'FAIL: % (got %, wanted %)', label, actual, wanted;
  end if;
  raise notice 'PASS: %', label;
end $$;

-- ── bootstrap ──
select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"username":"alice"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"username":"bob"}'),
  ('00000000-0000-0000-0000-00000000000c', '{}'),
  ('00000000-0000-0000-0000-00000000000d', '{"username":"ALICE"}'),
  ('00000000-0000-0000-0000-00000000000e', '{"username":"x; drop table"}');

select pg_temp.expect((select count(*) from public.profiles), 5, 'a profile is created for every new auth user');
select pg_temp.expect((select count(*) from public.ratings), 25, 'five rating rows (incl. puzzle) per user');
select pg_temp.expect((select count(*) from public.profiles where username like 'player\_%'), 3,
  'missing, duplicate (case-insensitive) and invalid usernames fall back to a generated one');

-- ── profiles ──
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.profiles set bio = 'hello' where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect((select count(*) from public.profiles where bio = 'hello'), 1, 'owner can edit own bio');
select pg_temp.must_fail($$update public.profiles set xp = 99999 where id = '00000000-0000-0000-0000-00000000000a'$$, 'owner cannot grant themselves XP');
select pg_temp.must_fail($$update public.profiles set level = 99 where id = '00000000-0000-0000-0000-00000000000a'$$, 'owner cannot set level');
select pg_temp.must_fail($$update public.profiles set streak_days = 99 where id = '00000000-0000-0000-0000-00000000000a'$$, 'owner cannot set streak');
with u as (update public.profiles set bio = 'pwned' where id = '00000000-0000-0000-0000-00000000000b' returning 1)
select pg_temp.expect((select count(*) from u), 0, 'cannot edit someone else''s profile');
select pg_temp.must_fail($$update public.profiles set username = 'no' where id = '00000000-0000-0000-0000-00000000000a'$$, 'username format constraint');
select pg_temp.must_fail($$delete from public.profiles where id = '00000000-0000-0000-0000-00000000000a'$$, 'profile rows cannot be deleted directly');
select pg_temp.act_as_anon();
select pg_temp.expect((select count(*) from public.profiles), 5, 'profiles are publicly readable');
select pg_temp.must_fail($$update public.profiles set bio = 'x'$$, 'anonymous cannot update profiles');

-- ── ratings & games are server-written only ──
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.must_fail($$update public.ratings set rating = 3000 where user_id = '00000000-0000-0000-0000-00000000000a'$$, 'cannot edit own rating');
select pg_temp.must_fail($$insert into public.rating_history (user_id, kind, rating, delta) values ('00000000-0000-0000-0000-00000000000a','blitz',3000,1500)$$, 'cannot forge rating history');
select pg_temp.must_fail($$insert into public.games (white_id, black_id, status, time_kind, base_seconds, white_ms, black_ms)
  values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','active','blitz',300,300000,300000)$$, 'cannot create games directly');
select pg_temp.must_fail($$insert into public.puzzle_progress (user_id, puzzle_id, solved) values ('00000000-0000-0000-0000-00000000000a','x',true)$$, 'cannot write puzzle progress directly');
select pg_temp.must_fail($$insert into public.user_achievements (user_id, achievement_id) values ('00000000-0000-0000-0000-00000000000a','first_win')$$, 'cannot grant own achievements');

-- ── game visibility, move integrity ──
select pg_temp.act_as_admin();
insert into public.games (id, white_id, black_id, status, time_kind, base_seconds, white_ms, black_ms, is_public, started_at)
values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','active','blitz',300,300000,300000,true, now()),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','active','blitz',300,300000,300000,false, now());
insert into public.moves (game_id, ply, san, uci, fen_after, white_ms, black_ms)
values ('10000000-0000-0000-0000-000000000002', 1, 'e4', 'e2e4', 'x', 300000, 300000);

select pg_temp.must_fail($$insert into public.moves (game_id, ply, san, uci, fen_after, white_ms, black_ms)
  values ('10000000-0000-0000-0000-000000000002', 1, 'd4', 'd2d4', 'y', 300000, 300000)$$, 'a second move for the same ply is rejected');
select pg_temp.must_fail($$insert into public.moves (game_id, ply, san, uci, fen_after, white_ms, black_ms)
  values ('10000000-0000-0000-0000-000000000002', 2, 'e5', 'garbage', 'y', 300000, 300000)$$, 'malformed UCI is rejected');
select pg_temp.must_fail($$insert into public.games (white_id, black_id, status, time_kind, base_seconds, white_ms, black_ms)
  values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a','active','blitz',300,1,1)$$, 'a player cannot play themselves');
select pg_temp.must_fail($$insert into public.games (status, time_kind, base_seconds, white_ms, black_ms, result)
  values ('active','blitz',300,1,1,'white')$$, 'an unfinished game cannot carry a result');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from public.games), 1, 'outsider sees only the public game');
select pg_temp.expect((select count(*) from public.moves), 0, 'outsider cannot read moves of a private game');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect((select count(*) from public.games), 2, 'a player sees their private game');
select pg_temp.expect((select count(*) from public.moves), 1, 'a player can read their private game''s moves');

-- ── friends, messages, blocks ──
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.must_fail($$insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','hi')$$, 'cannot message a non-friend');
insert into public.friend_requests (from_user, to_user) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
select pg_temp.must_fail($$insert into public.friend_requests (from_user, to_user) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a')$$, 'no duplicate request for the same pair');
select pg_temp.must_fail($$insert into public.friend_requests (from_user, to_user) values ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000b')$$, 'cannot send a request as someone else');
select pg_temp.must_fail($$insert into public.friendships (user_a, user_b) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000c')$$, 'cannot create a friendship directly');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from public.friend_requests), 0, 'third parties cannot see a friend request');
select pg_temp.must_fail($$select public.respond_friend_request((select id from public.friend_requests limit 1), true)$$, 'third party cannot answer a request');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.respond_friend_request((select id from public.friend_requests limit 1), true);
select pg_temp.expect((select count(*) from public.friendships), 1, 'accepting creates exactly one friendship');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','hi bob');
select pg_temp.expect((select count(*) from public.messages), 1, 'friends can message');
select pg_temp.must_fail($$insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a','spoofed')$$, 'cannot send a message as someone else');
select pg_temp.must_fail($$update public.messages set body = 'edited'$$, 'messages cannot be edited');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect((select count(*) from public.messages), 0, 'third parties cannot read messages');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.must_fail($$insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','still there?')$$, 'a blocked user cannot message the blocker');

-- message flood limit
select pg_temp.act_as_admin();
delete from public.blocks;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin
  for i in 1..14 loop  -- one message ('hi bob') already exists, so 15 are now in the last minute
    insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','spam '||i);
  end loop;
end $$;
select pg_temp.must_fail($$insert into public.messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','one too many')$$, 'message rate limit kicks in');

-- ── private settings ──
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.user_settings set settings = '{"language":"de"}' where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect((select count(*) from public.user_settings), 1, 'users only see their own settings');

-- ── leaderboard ──
select pg_temp.act_as_admin();
update public.ratings set rating = 1800, games = 10, rd = 80 where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'blitz';
update public.ratings set rating = 1700, games = 3,  rd = 200 where user_id = '00000000-0000-0000-0000-00000000000b' and kind = 'blitz';
select pg_temp.act_as_anon();
select pg_temp.expect((select count(*) from public.leaderboard('blitz', 'all', 50)), 1, 'leaderboard only lists established (>=5 games, low RD) players');
select pg_temp.expect((select rank from public.leaderboard('blitz', 'all', 50)), 1, 'leaderboard ranks start at 1');

-- ── account deletion ──
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.delete_my_account();
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000c'), 0, 'account deletion removes the profile');
select pg_temp.expect((select count(*) from public.ratings where user_id = '00000000-0000-0000-0000-00000000000c'), 0, 'account deletion cascades to ratings');
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.delete_my_account()$$, 'anonymous cannot call delete_my_account');

rollback;
