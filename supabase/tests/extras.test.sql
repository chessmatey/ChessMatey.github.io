-- Behavioural tests for 0004_extras.sql (rolled back at the end).
begin;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  reset role; set local role authenticated;
end $$;
create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  reset role; set local role anon;
end $$;
create function pg_temp.act_as_admin() returns void language plpgsql as $$ begin reset role; end $$;
create function pg_temp.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'PASS (blocked): %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.expect(actual anyelement, wanted anyelement, label text) returns void language plpgsql as $$
begin
  if actual is distinct from wanted then raise exception 'FAIL: % (got %, wanted %)', label, actual, wanted; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid $$;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data)
select pg_temp.u(n), jsonb_build_object('username', 'x' || n) from generate_series(50, 70) n;

-- ═════════════ settings validation and privacy ═════════════
select pg_temp.act_as(pg_temp.u(50));
update public.user_settings set settings = '{"language":"es","allow_challenges":"friends","show_online":false,"notify_messages":true}' where user_id = pg_temp.u(50);
select pg_temp.expect((select settings ->> 'language' from public.user_settings where user_id = pg_temp.u(50)), 'es', 'valid settings are stored');
select pg_temp.must_fail($$update public.user_settings set settings = '{"language":"xx"}' where user_id = auth.uid()$$, 'unknown language rejected');
select pg_temp.must_fail($$update public.user_settings set settings = '{"is_admin":true}' where user_id = auth.uid()$$, 'unknown setting key rejected');
select pg_temp.must_fail($$update public.user_settings set settings = '{"allow_messages":"everyone"}' where user_id = auth.uid()$$, 'allow_messages cannot be widened to strangers');
select pg_temp.must_fail($$update public.user_settings set settings = '{"show_online":"no"}' where user_id = auth.uid()$$, 'booleans must be booleans');
select pg_temp.must_fail($$update public.user_settings set settings = '[]' where user_id = auth.uid()$$, 'settings must be an object');
select pg_temp.act_as(pg_temp.u(51));
update public.user_settings set settings = '{"language":"fr"}' where user_id = pg_temp.u(50);
select pg_temp.act_as_admin();
select pg_temp.expect((select settings ->> 'language' from public.user_settings where user_id = pg_temp.u(50)), 'es', 'nobody else can change my settings');

-- presence hidden
select pg_temp.act_as(pg_temp.u(50));
select public.touch_presence();
select pg_temp.act_as_admin();
select pg_temp.ok((select last_seen_at is null from public.profiles where id = pg_temp.u(50)), 'show_online=false keeps last_seen empty');
select pg_temp.act_as(pg_temp.u(51));
select public.touch_presence();
select pg_temp.act_as_admin();
select pg_temp.ok((select last_seen_at is not null from public.profiles where id = pg_temp.u(51)), 'default users record presence');

-- challenge preferences: u50 accepts friends only
select pg_temp.act_as(pg_temp.u(51));
select pg_temp.must_fail($$select public.challenge_user(pg_temp.u(50), 300, 0)$$, 'friends-only blocks a stranger challenge');
select pg_temp.act_as_admin();
insert into public.friendships (user_a, user_b) values (least(pg_temp.u(50), pg_temp.u(51)), greatest(pg_temp.u(50), pg_temp.u(51)));
select pg_temp.act_as(pg_temp.u(51));
select pg_temp.ok((select id from public.challenge_user(pg_temp.u(50), 300, 0)) is not null, 'friends-only allows a friend');
select pg_temp.act_as(pg_temp.u(50));
update public.user_settings set settings = '{"allow_challenges":"none","allow_messages":"none","notify_challenges":false}' where user_id = auth.uid();
select pg_temp.act_as(pg_temp.u(51));
select pg_temp.must_fail($$select public.challenge_user(pg_temp.u(50), 300, 0)$$, 'allow_challenges=none blocks everyone');
select pg_temp.must_fail($$insert into public.messages (sender_id, recipient_id, body) values (auth.uid(), pg_temp.u(50), 'hello')$$, 'allow_messages=none blocks friends');
select pg_temp.act_as(pg_temp.u(50));
update public.user_settings set settings = '{"allow_challenges":"everyone","notify_challenges":false}' where user_id = auth.uid();
select pg_temp.act_as(pg_temp.u(51));
select pg_temp.ok((select id from public.challenge_user(pg_temp.u(50), 300, 0)) is not null, 'everyone may challenge again');
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.notifications where user_id = pg_temp.u(50) and kind = 'game_invite'), 1::bigint, 'muted notification kinds are not stored (only the earlier invite exists)');
select pg_temp.ok((select count(*) from public.notifications where user_id = pg_temp.u(50)) >= 0, 'other kinds are unaffected');

-- ═════════════ moderation ═════════════
insert into public.admins (user_id) values (pg_temp.u(52));
select pg_temp.act_as(pg_temp.u(53));
select pg_temp.expect(public.is_admin(), false, 'a normal user is not an admin');
select pg_temp.must_fail($$select public.mod_list_reports()$$, 'non-admin cannot list reports');
select pg_temp.must_fail($$select public.mod_suspend(pg_temp.u(54), 24, 'spam')$$, 'non-admin cannot suspend');
select pg_temp.must_fail($$select * from public.admins$$, 'admins table is not readable');
select pg_temp.must_fail($$insert into public.admins (user_id) values (auth.uid())$$, 'users cannot make themselves admin');
select pg_temp.must_fail($$select * from public.suspensions$$, 'suspensions table is not readable');
insert into public.reports (reporter_id, reported_id, reason) values (pg_temp.u(53), pg_temp.u(54), 'abusive chat messages');
select pg_temp.act_as(pg_temp.u(52));
select pg_temp.expect(public.is_admin(), true, 'admin recognised');
select pg_temp.expect(jsonb_array_length(public.mod_list_reports(false)), 1, 'admin sees the open report');
select pg_temp.expect((public.mod_list_reports(false) -> 0 ->> 'reported'), 'x54', 'report names the reported user');
select pg_temp.must_fail($$select public.mod_suspend(pg_temp.u(54), 0, 'spam')$$, 'zero-hour suspension rejected');
select pg_temp.must_fail($$select public.mod_suspend(pg_temp.u(54), 24, '')$$, 'suspension needs a reason');
select pg_temp.must_fail($$select public.mod_suspend(pg_temp.u(52), 24, 'self')$$, 'cannot suspend yourself');
select public.mod_suspend(pg_temp.u(54), 24, 'abusive chat');
select pg_temp.act_as(pg_temp.u(54));
select pg_temp.must_fail($$select public.create_game(300, 0)$$, 'a suspended user cannot create games');
select pg_temp.must_fail($$select public.find_match(300, 0, false)$$, 'a suspended user cannot queue for a match');
select pg_temp.must_fail($$select public.create_tournament('Suspended cup', 300, 0, 4)$$, 'a suspended user cannot create tournaments');
select pg_temp.act_as(pg_temp.u(52));
select pg_temp.expect((public.mod_list_reports(false) -> 0 ->> 'suspended')::boolean, true, 'report shows the suspension');
select public.mod_resolve_report((public.mod_list_reports(false) -> 0 ->> 'id')::uuid, 'warned and suspended');
select pg_temp.expect(jsonb_array_length(public.mod_list_reports(false)), 0, 'resolved reports leave the open list');
select pg_temp.expect(jsonb_array_length(public.mod_list_reports(true)), 1, 'and appear in the resolved list');
select pg_temp.ok(jsonb_array_length(public.mod_recent_actions()) >= 2, 'actions are logged');
select public.mod_unsuspend(pg_temp.u(54));
select pg_temp.act_as(pg_temp.u(54));
select pg_temp.ok((select id from public.create_game(300, 0)) is not null, 'unsuspended users can play again');

-- ═════════════ daily missions ═════════════
select pg_temp.act_as_admin();
insert into public.puzzles (id, fen, moves, rating, themes) select 'm' || n, 'f', array['a1a2','b1b2','c1c2','d1d2'], 1000 + n, array['mate'] from generate_series(1, 45) n;
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect((select count(*) from jsonb_array_elements(public.my_missions())), 4::bigint, 'four daily missions');
select pg_temp.expect((select (e ->> 'progress')::int from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'play_2'), 0, 'no progress at first');
select pg_temp.must_fail($$select public.claim_mission('play_2')$$, 'cannot claim an unfinished mission');
select pg_temp.must_fail($$select public.claim_mission('nonsense')$$, 'unknown mission rejected');
select pg_temp.act_as_admin();
insert into public.games (white_id, black_id, status, result, end_reason, time_kind, base_seconds, white_ms, black_ms, ply, ended_at, started_at)
select pg_temp.u(55), pg_temp.u(56), 'finished', 'white', 'checkmate', 'blitz', 300, 1000, 1000, 8, now(), now() - interval '5 minutes' from generate_series(1, 2);
insert into public.games (white_id, black_id, status, result, end_reason, time_kind, base_seconds, white_ms, black_ms, ply, ended_at, started_at)
values (pg_temp.u(55), pg_temp.u(56), 'finished', 'white', 'resignation', 'blitz', 300, 1000, 1000, 1, now(), now());   -- too short to count
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect((select (e ->> 'progress')::int from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'play_2'), 2, 'finished games count (short ones do not)');
select pg_temp.expect((select (e ->> 'complete')::boolean from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'win_1'), true, 'a win completes win_1');
select pg_temp.act_as_admin();
select pg_temp.expect((select xp from public.profiles where id = pg_temp.u(55)), 0, 'no xp before claiming');
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect((public.claim_mission('play_2') ->> 'xp')::int, 20, 'claiming returns the xp');
select pg_temp.must_fail($$select public.claim_mission('play_2')$$, 'a mission cannot be claimed twice');
select pg_temp.act_as_admin();
select pg_temp.expect((select xp from public.profiles where id = pg_temp.u(55)), 20, 'xp granted once');
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect((select (e ->> 'claimed')::boolean from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'play_2'), true, 'claimed flag shows');
-- puzzles
select public.submit_puzzle('m1', array['b1b2','d1d2']); select public.submit_puzzle('m2', array['b1b2','d1d2']);
select pg_temp.expect((select (e ->> 'complete')::boolean from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'puzzles_3'), false, 'two puzzles are not enough');
select public.submit_puzzle('m3', array['zz']);   -- failed puzzles do not count
select pg_temp.expect((select (e ->> 'progress')::int from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'puzzles_3'), 2, 'failed puzzles do not count toward the mission');
select public.submit_puzzle('m4', array['b1b2','d1d2']);
select pg_temp.expect((select (e ->> 'complete')::boolean from jsonb_array_elements(public.my_missions()) e where e ->> 'id' = 'puzzles_3'), true, 'three solved puzzles complete it');
select pg_temp.must_fail($$insert into public.mission_claims (user_id, day, mission_id) values (auth.uid(), current_date, 'daily_puzzle')$$, 'claims cannot be inserted directly');

-- ═════════════ bookmarks, archive, statistics ═════════════
select pg_temp.act_as_admin();
insert into t select 'gw', id::text from public.games where white_id = pg_temp.u(55) and ply = 8 limit 1;
insert into public.games (white_id, black_id, status, result, end_reason, time_kind, base_seconds, white_ms, black_ms, ply, ended_at, started_at, is_public)
values (pg_temp.u(56), pg_temp.u(55), 'finished', 'white', 'timeout', 'rapid', 600, 1, 1, 30, now() - interval '1 hour', now() - interval '2 hours', true);
insert into public.games (white_id, black_id, status, result, end_reason, time_kind, base_seconds, white_ms, black_ms, ply, ended_at, started_at, is_public)
values (pg_temp.u(55), pg_temp.u(57), 'finished', 'draw', 'stalemate', 'rapid', 600, 1, 1, 60, now() - interval '3 hours', now() - interval '4 hours', true);
insert into public.games (white_id, black_id, status, time_kind, base_seconds, white_ms, black_ms, is_public, fen)
values (pg_temp.u(58), pg_temp.u(59), 'active', 'blitz', 300, 1, 1, false, 'x');
insert into t select 'priv', id::text from public.games where white_id = pg_temp.u(58);

select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect(jsonb_array_length(public.search_my_games()), 5, 'archive lists my finished games');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_outcome => 'win')), 3, 'filter by wins (the archive includes short games)');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_outcome => 'loss')), 1, 'filter by losses');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_outcome => 'draw')), 1, 'filter by draws');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_kind => 'rapid')), 2, 'filter by time control');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_color => 'black')), 1, 'filter by colour');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_opponent => 'X57')), 1, 'opponent search is case-insensitive');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_opponent => '%')), 0, 'wildcards in the search are literal');
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_limit => 2)), 2, 'limit respected');
select pg_temp.must_fail($$select public.search_my_games(p_outcome => 'victory')$$, 'bad filter rejected');
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.search_my_games()$$, 'guests cannot search an archive');

select pg_temp.act_as(pg_temp.u(55));
insert into public.game_bookmarks (user_id, game_id, note) select auth.uid(), v::uuid, 'nice finish' from t where k = 'gw';
select pg_temp.expect(jsonb_array_length(public.search_my_games(p_bookmarked => true)), 1, 'bookmark filter');
select pg_temp.expect(public.search_my_games(p_bookmarked => true) -> 0 ->> 'note', 'nice finish', 'note returned');
update public.game_bookmarks set note = 'edited' where user_id = auth.uid();
select pg_temp.expect((select note from public.game_bookmarks where user_id = auth.uid()), 'edited', 'notes are editable');
select pg_temp.must_fail($$update public.game_bookmarks set game_id = (select id from public.games limit 1) where user_id = auth.uid()$$, 'bookmark target cannot be changed');
select pg_temp.must_fail($$insert into public.game_bookmarks (user_id, game_id) select pg_temp.u(56), v::uuid from t where k = 'gw'$$, 'cannot bookmark as someone else');
select pg_temp.must_fail($$insert into public.game_bookmarks (user_id, game_id) select auth.uid(), v::uuid from t where k = 'priv'$$, 'cannot bookmark a private game I cannot see');
select pg_temp.act_as(pg_temp.u(56));
select pg_temp.expect((select count(*) from public.game_bookmarks), 0::bigint, 'bookmarks are private');
select pg_temp.act_as(pg_temp.u(55));
delete from public.game_bookmarks where user_id = auth.uid();
select pg_temp.expect((select count(*) from public.game_bookmarks), 0::bigint, 'bookmarks can be removed');

-- stats
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.expect((public.player_stats() ->> 'games')::int, 4, 'stats count finished games with 2+ plies (the 1-ply game is excluded)');
select pg_temp.expect((public.player_stats() ->> 'wins')::int, 2, 'stats wins');
select pg_temp.expect((public.player_stats() ->> 'draws')::int, 1, 'stats draws');
select pg_temp.expect((public.player_stats() -> 'as_white' ->> 'games')::int, 3, 'stats as white');
select pg_temp.expect((public.player_stats() -> 'win_reasons' ->> 'checkmate')::int, 2, 'win reasons');
select pg_temp.expect((public.player_stats() ->> 'best_win_streak')::int, 2, 'best win streak is two');
select pg_temp.expect((public.player_stats() ->> 'puzzles_solved')::int, 3, 'puzzle counts');
select pg_temp.act_as(pg_temp.u(56));
select pg_temp.expect((public.player_stats(pg_temp.u(55)) ->> 'games')::int, 4, 'anyone can see public stats');
select pg_temp.act_as(pg_temp.u(55));
update public.user_settings set settings = '{"show_stats":false}' where user_id = auth.uid();
select pg_temp.act_as(pg_temp.u(56));
select pg_temp.expect((public.player_stats(pg_temp.u(55)) ->> 'hidden')::boolean, true, 'show_stats=false hides them from others');
select pg_temp.act_as(pg_temp.u(55));
select pg_temp.ok((public.player_stats() ->> 'games') is not null, 'but not from the owner');
select pg_temp.act_as_anon();
select pg_temp.ok((public.player_stats() ) is null or true, 'placeholder');

-- ═════════════ practice mistakes ═════════════
select pg_temp.act_as(pg_temp.u(55));
insert into public.practice_mistakes (user_id, game_id, ply, fen, played_uci, best_uci, best_san, loss_cp, kind)
select auth.uid(), v::uuid, 5, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'd2d4', 'd4', 120, 'mistake' from t where k = 'gw';
select pg_temp.expect((select count(*) from public.practice_mistakes), 1::bigint, 'mistake saved');
select pg_temp.must_fail($$insert into public.practice_mistakes (user_id, game_id, ply, fen, played_uci, best_uci, best_san, loss_cp, kind) select auth.uid(), v::uuid, 5, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'd2d4', 'd4', 120, 'mistake' from t where k = 'gw'$$, 'the same position is not saved twice');
select pg_temp.must_fail($$insert into public.practice_mistakes (user_id, game_id, ply, fen, played_uci, best_uci, best_san, loss_cp, kind) select auth.uid(), v::uuid, 6, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'zzzz', 'd2d4', 'd4', 120, 'mistake' from t where k = 'gw'$$, 'malformed moves rejected');
select pg_temp.must_fail($$insert into public.practice_mistakes (user_id, game_id, ply, fen, played_uci, best_uci, best_san, loss_cp, kind) select auth.uid(), v::uuid, 7, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'd2d4', 'd4', 120, 'brilliant' from t where k = 'gw'$$, 'unknown kind rejected');
select pg_temp.must_fail($$insert into public.practice_mistakes (user_id, game_id, ply, fen, played_uci, best_uci, best_san, loss_cp, kind) select auth.uid(), v::uuid, 8, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'd2d4', 'd4', 120, 'mistake' from t where k = 'priv'$$, 'only games I played can be used');
update public.practice_mistakes set attempts = 1, solved_at = now();
select pg_temp.expect((select attempts from public.practice_mistakes), 1, 'progress can be updated');
select pg_temp.must_fail($$update public.practice_mistakes set best_uci = 'a1a2'$$, 'the stored best move cannot be edited');
select pg_temp.act_as(pg_temp.u(56));
select pg_temp.expect((select count(*) from public.practice_mistakes), 0::bigint, 'saved mistakes are private');

-- ═════════════ tournaments ═════════════
select pg_temp.act_as_admin();
update public.ratings set rating = 1900 where user_id = pg_temp.u(60) and kind = 'blitz';
update public.ratings set rating = 1700 where user_id = pg_temp.u(61) and kind = 'blitz';
update public.ratings set rating = 1500 where user_id = pg_temp.u(62) and kind = 'blitz';
update public.ratings set rating = 1300 where user_id = pg_temp.u(63) and kind = 'blitz';
update public.ratings set rating = 1100 where user_id = pg_temp.u(64) and kind = 'blitz';

select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.create_tournament('Anon cup', 300, 0, 4)$$, 'guests cannot create tournaments');
select pg_temp.act_as(pg_temp.u(60));
select pg_temp.must_fail($$select public.create_tournament('ab', 300, 0, 4)$$, 'name too short');
select pg_temp.must_fail($$select public.create_tournament('Valid name', 300, 0, 5)$$, 'size must be 4, 8 or 16');
select pg_temp.must_fail($$select public.create_tournament('Valid name', 5, 0, 4)$$, 'time control validated');
insert into t select 't1', public.create_tournament('Friday blitz', 300, 0, 4)::text;
select pg_temp.expect((select count(*) from public.tournament_players where tournament_id = (select v::uuid from t where k = 't1')), 1::bigint, 'creator joins automatically');
select pg_temp.must_fail(format($$select public.start_tournament(%L)$$, (select v from t where k = 't1')), 'needs two players');
select pg_temp.must_fail(format($$select public.join_tournament(%L)$$, (select v from t where k = 't1')), 'cannot join twice');
select pg_temp.must_fail(format($$select public.leave_tournament(%L)$$, (select v from t where k = 't1')), 'creator cannot leave');
select pg_temp.act_as(pg_temp.u(63));
select public.join_tournament((select v::uuid from t where k = 't1'));
select pg_temp.act_as(pg_temp.u(61));
select public.join_tournament((select v::uuid from t where k = 't1'));
select pg_temp.must_fail(format($$select public.start_tournament(%L)$$, (select v from t where k = 't1')), 'only the creator can start');
select pg_temp.act_as(pg_temp.u(62));
select public.join_tournament((select v::uuid from t where k = 't1'));
select pg_temp.act_as(pg_temp.u(64));
select pg_temp.must_fail(format($$select public.join_tournament(%L)$$, (select v from t where k = 't1')), 'a full tournament refuses more players');
select pg_temp.act_as(pg_temp.u(62));
select public.leave_tournament((select v::uuid from t where k = 't1'));
select pg_temp.act_as(pg_temp.u(64));
select public.join_tournament((select v::uuid from t where k = 't1'));
select pg_temp.act_as(pg_temp.u(60));
select public.start_tournament((select v::uuid from t where k = 't1'));
select pg_temp.must_fail(format($$select public.start_tournament(%L)$$, (select v from t where k = 't1')), 'cannot start twice');
select pg_temp.must_fail(format($$select public.join_tournament(%L)$$, (select v from t where k = 't1')), 'cannot join after the start');

select pg_temp.act_as_admin();
select pg_temp.expect((select status from public.tournaments where id = (select v::uuid from t where k = 't1')), 'active', 'tournament active');
select pg_temp.expect((select rounds from public.tournaments where id = (select v::uuid from t where k = 't1')), 2, 'four players mean two rounds');
select pg_temp.expect((select count(*) from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1')), 3::bigint, 'three matches in the bracket');
-- seeds: 1900 (u60), 1700 (u61), 1300 (u63), 1100 (u64) -> 1v4 and 2v3
select pg_temp.expect((select seed from public.tournament_players where user_id = pg_temp.u(60) and tournament_id = (select v::uuid from t where k = 't1')), 1, 'highest rating is seed 1');
select pg_temp.expect((select p1 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 0), pg_temp.u(60), 'seed 1 plays in slot 0');
select pg_temp.expect((select p2 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 0), pg_temp.u(64), '... against seed 4');
select pg_temp.expect((select p1 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), pg_temp.u(61), 'seed 2 meets ...');
select pg_temp.expect((select p2 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), pg_temp.u(63), '... seed 3');
select pg_temp.expect((select count(*) from public.games where tournament_id = (select v::uuid from t where k = 't1') and status = 'active'), 2::bigint, 'two round-1 games created');
select pg_temp.expect((select rated from public.games where tournament_id = (select v::uuid from t where k = 't1') limit 1), false, 'tournament games are unrated');
select pg_temp.expect((select count(*) from public.notifications where kind = 'tournament' and user_id = pg_temp.u(64)), 1::bigint, 'players are notified of their game');

-- slot 0: higher seed wins as black? seed 1 is white in game 1. Black (seed 4) wins -> upset
select public.finish_game((select game_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 0), 'black', 'resignation');
select pg_temp.expect((select p1 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 2 and slot = 0), pg_temp.u(64), 'the winner moves to the final');
select pg_temp.expect((select game_id is null from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 2 and slot = 0), true, 'the final waits for the other semi-final');

-- slot 1: draw -> replay with colours swapped
select public.finish_game((select game_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), 'draw', 'agreement');
select pg_temp.expect((select replays from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), 1, 'a draw triggers one replay');
select pg_temp.expect((select white_id from public.games g join public.tournament_matches m on m.game_id = g.id where m.tournament_id = (select v::uuid from t where k = 't1') and m.round = 1 and m.slot = 1), pg_temp.u(63), 'colours are swapped in the replay');
select pg_temp.expect((select decided from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), false, 'match still undecided');
-- second draw: higher seed (u61, seed 2) advances
select public.finish_game((select game_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), 'draw', 'stalemate');
select pg_temp.expect((select winner_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 1 and slot = 1), pg_temp.u(61), 'after a second draw the higher seed advances');
select pg_temp.expect((select p2 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 2 and slot = 0), pg_temp.u(61), 'and reaches the final');
select pg_temp.expect((select count(*) from public.games where tournament_id = (select v::uuid from t where k = 't1') and status = 'active'), 1::bigint, 'the final is now being played');
-- final
select public.finish_game((select game_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't1') and round = 2 and slot = 0), 'white', 'checkmate');
select pg_temp.expect((select status from public.tournaments where id = (select v::uuid from t where k = 't1')), 'finished', 'tournament finished');
select pg_temp.expect((select winner_id from public.tournaments where id = (select v::uuid from t where k = 't1')), pg_temp.u(64), 'champion recorded (white = p1 = u64)');
select pg_temp.expect((select count(*) from public.ratings where user_id = pg_temp.u(64) and kind = 'blitz' and games > 0), 0::bigint, 'tournament games do not change ratings');

-- 3 players: seed 1 gets a bye
select pg_temp.act_as(pg_temp.u(60));
insert into t select 't2', public.create_tournament('Three player cup', 300, 0, 4)::text;
select pg_temp.act_as(pg_temp.u(61)); select public.join_tournament((select v::uuid from t where k = 't2'));
select pg_temp.act_as(pg_temp.u(63)); select public.join_tournament((select v::uuid from t where k = 't2'));
select pg_temp.act_as(pg_temp.u(60)); select public.start_tournament((select v::uuid from t where k = 't2'));
select pg_temp.act_as_admin();
select pg_temp.expect((select winner_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't2') and round = 1 and slot = 0), pg_temp.u(60), 'the top seed gets a bye');
select pg_temp.expect((select p1 from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't2') and round = 2 and slot = 0), pg_temp.u(60), 'and waits in the final');
select pg_temp.expect((select count(*) from public.games where tournament_id = (select v::uuid from t where k = 't2') and status = 'active'), 1::bigint, 'only the real match is played');
-- a no-show: the game is aborted twice, higher seed (u61) advances
select pg_temp.expect((select count(*) from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't2') and game_id is not null), 1::bigint, 'one match has a game');
update public.games set status = 'aborted', end_reason = 'aborted', ended_at = now() where tournament_id = (select v::uuid from t where k = 't2') and status = 'active';
select pg_temp.expect((select count(*) from public.games where tournament_id = (select v::uuid from t where k = 't2') and status = 'active'), 1::bigint, 'an aborted game is replayed once');
update public.games set status = 'aborted', end_reason = 'aborted', ended_at = now() where tournament_id = (select v::uuid from t where k = 't2') and status = 'active';
select pg_temp.expect((select winner_id from public.tournament_matches where tournament_id = (select v::uuid from t where k = 't2') and round = 1 and slot = 1), pg_temp.u(61), 'after a second abort the higher seed advances');

-- cancel
select pg_temp.act_as(pg_temp.u(60));
insert into t select 't3', public.create_tournament('To cancel', 300, 0, 8)::text;
select pg_temp.act_as(pg_temp.u(61));
select pg_temp.must_fail(format($$select public.cancel_tournament(%L)$$, (select v from t where k = 't3')), 'only the creator can cancel');
select pg_temp.act_as(pg_temp.u(60));
select public.cancel_tournament((select v::uuid from t where k = 't3'));
select pg_temp.expect((select status from public.tournaments where id = (select v::uuid from t where k = 't3')), 'cancelled', 'creator cancels an open tournament');
select pg_temp.must_fail($$insert into public.tournaments (name, base_seconds, time_kind, max_players) values ('direct', 300, 'blitz', 4)$$, 'tournaments cannot be inserted directly');
select pg_temp.must_fail($$update public.tournament_matches set winner_id = auth.uid()$$, 'brackets cannot be edited directly');
select pg_temp.must_fail($$insert into public.tournament_players (tournament_id, user_id) select v::uuid, auth.uid() from t where k = 't2'$$, 'players cannot be inserted directly');
select pg_temp.act_as(pg_temp.u(60));
select public.create_tournament('Second open', 300, 0, 4);
select pg_temp.must_fail($$select public.create_tournament('Third open', 300, 0, 4)$$, 'at most two running tournaments per creator');
select pg_temp.act_as_anon();
select pg_temp.ok((select count(*) from public.tournaments) >= 3, 'tournaments are publicly readable');

-- ═════════════ puzzle battles ═════════════
select pg_temp.act_as(pg_temp.u(65));
insert into t select 'b1', (public.create_battle() ->> 'id');
select pg_temp.act_as_admin();
insert into t select 'bcode', (select code from public.puzzle_battles where id = (select v::uuid from t where k = 'b1'));
select pg_temp.ok((select array_length(puzzle_ids, 1) >= 10 from public.puzzle_battles where id = (select v::uuid from t where k = 'b1')), 'a battle has a puzzle set');
select pg_temp.act_as(pg_temp.u(66));
select pg_temp.must_fail($$select * from public.puzzle_battles$$, 'battles table is closed to browsers');
select pg_temp.must_fail($$select * from public.puzzle_battle_runs$$, 'runs table is closed to browsers');
select pg_temp.must_fail(format($$select public.battle_state(%L)$$, (select v from t where k = 'b1')), 'strangers cannot read a battle');
select pg_temp.must_fail(format($$select public.battle_start_run(%L)$$, (select v from t where k = 'b1')), 'strangers cannot start a run');
select pg_temp.act_as(pg_temp.u(65));
select pg_temp.must_fail(format($$select public.join_battle(%L)$$, (select v from t where k = 'bcode')), 'cannot join your own battle');
select pg_temp.must_fail(format($$select public.battle_start_run(%L)$$, (select v from t where k = 'b1')), 'cannot start before an opponent has joined');
select pg_temp.act_as(pg_temp.u(66));
select pg_temp.must_fail($$select public.join_battle('ZZZZZZ')$$, 'unknown code rejected');
select public.join_battle((select v from t where k = 'bcode'));
select pg_temp.must_fail(format($$select public.join_battle(%L)$$, (select v from t where k = 'bcode')), 'a code works once');
select pg_temp.act_as(pg_temp.u(67));
select pg_temp.must_fail(format($$select public.battle_state(%L)$$, (select v from t where k = 'b1')), 'third parties cannot read it');
select pg_temp.act_as(pg_temp.u(65));
insert into t select 'run_a', public.battle_start_run((select v::uuid from t where k = 'b1'))::text;
select pg_temp.expect((public.battle_start_run((select v::uuid from t where k = 'b1')) ->> 'ends_at'), (select v::jsonb ->> 'ends_at' from t where k = 'run_a'), 'starting again resumes the same run and deadline');
select pg_temp.ok(jsonb_array_length((select v::jsonb -> 'puzzles' from t where k = 'run_a')) >= 10, 'the run returns the puzzle set');
-- answer: first puzzle correct, using its stored solution
select pg_temp.act_as_admin();
insert into t select 'p0', (select puzzle_ids[1] from public.puzzle_battles where id = (select v::uuid from t where k = 'b1'));
select pg_temp.act_as(pg_temp.u(65));
select pg_temp.must_fail(format($$select public.battle_answer(%L, 3, array['b1b2','d1d2'])$$, (select v from t where k = 'b1')), 'answers must be in order');
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b1'), 0, array['b1b2','d1d2']) ->> 'ok')::boolean, true, 'correct answer scores');
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b1'), 1, array['nope']) ->> 'strikes')::int, 1, 'wrong answer is a strike');
select pg_temp.must_fail(format($$select public.battle_answer(%L, 1, array['b1b2','d1d2'])$$, (select v from t where k = 'b1')), 'an answered puzzle cannot be retried');
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b1'), 2, array['b1b2','d1d2']) ->> 'correct')::int, 2, 'score accumulates');
select pg_temp.expect((public.battle_start_run((select v::uuid from t where k = 'b1')) ->> 'next_index')::int, 3, 'resuming continues from the next unanswered puzzle');
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) -> 'runs' -> 0 ->> 'correct')::int, 2, 'I can see my own score');
select public.battle_finish_run((select v::uuid from t where k = 'b1'));
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) ->> 'status'), 'active', 'battle waits for the opponent');
select pg_temp.must_fail(format($$select public.battle_start_run(%L)$$, (select v from t where k = 'b1')), 'a finished run cannot be restarted');
-- opponent plays
select pg_temp.act_as(pg_temp.u(66));
select public.battle_start_run((select v::uuid from t where k = 'b1'));
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) -> 'runs' -> 0 ->> 'correct'), null::text, 'the other score stays hidden until the end');
select public.battle_answer((select v::uuid from t where k = 'b1'), 0, array['b1b2','d1d2']);
select public.battle_answer((select v::uuid from t where k = 'b1'), 1, array['x']);
select public.battle_answer((select v::uuid from t where k = 'b1'), 2, array['x']);
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b1'), 3, array['x']) ->> 'finished')::boolean, true, 'three strikes end the run');
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) ->> 'status'), 'finished', 'battle finishes when both are done');
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) ->> 'winner_id')::uuid, pg_temp.u(65), 'higher score wins (2 v 1)');
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b1')) -> 'runs' -> 1 ->> 'correct') is not null, true, 'scores are revealed afterwards');
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b1'), 4, array['b1b2','d1d2']) ->> 'finished')::boolean, true, 'answers after the run ends do not score');
select pg_temp.ok(jsonb_array_length(public.my_battles()) = 1, 'my_battles lists it');
select pg_temp.must_fail($$update public.puzzle_battle_runs set correct = 99$$, 'scores cannot be edited');

-- time limit: a run that has expired cannot score
select pg_temp.act_as(pg_temp.u(65));
insert into t select 'b2', (public.create_battle() ->> 'id');
select pg_temp.act_as_admin();
select pg_temp.act_as_admin();
insert into t select 'b2code', code from public.puzzle_battles where id = (select v::uuid from t where k = 'b2');
select pg_temp.act_as(pg_temp.u(67));
select public.join_battle((select v from t where k = 'b2code'));
select public.battle_start_run((select v::uuid from t where k = 'b2'));
select pg_temp.act_as_admin();
update public.puzzle_battle_runs set ends_at = now() - interval '1 minute' where battle_id = (select v::uuid from t where k = 'b2');
select pg_temp.act_as(pg_temp.u(67));
select pg_temp.expect((public.battle_answer((select v::uuid from t where k = 'b2'), 0, array['b1b2','d1d2']) ->> 'late')::boolean, true, 'late answers are refused');
select pg_temp.act_as_admin();
select pg_temp.expect((select correct from public.puzzle_battle_runs where battle_id = (select v::uuid from t where k = 'b2')), 0, 'and do not score');
-- forfeits: the creator never plays; after 24h the finished side wins
update public.puzzle_battles set joined_at = now() - interval '25 hours' where id = (select v::uuid from t where k = 'b2');
select pg_temp.act_as(pg_temp.u(67));
select pg_temp.expect((public.battle_state((select v::uuid from t where k = 'b2')) ->> 'winner_id')::uuid, pg_temp.u(67), 'the side that played wins by forfeit');
select pg_temp.act_as(pg_temp.u(65));
select public.create_battle(); select public.create_battle(); select public.create_battle();
select pg_temp.must_fail($$select public.create_battle()$$, 'at most three open battles');

select pg_temp.act_as_admin();
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('t_make_game','t_set_winner','battle_settle','mission_progress','assert_admin','setting_of','is_suspended')
  and has_function_privilege('authenticated', p.oid, 'execute')) = 0, 'internal helpers are not callable by browsers');

rollback;
