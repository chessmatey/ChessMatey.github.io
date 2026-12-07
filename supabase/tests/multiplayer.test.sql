-- Behavioural tests for 0002_multiplayer.sql.
-- Run after the stub, 0001 and 0002:  psql -v ON_ERROR_STOP=1 -f supabase/tests/multiplayer.test.sql
-- Everything runs in one transaction that is rolled back at the end.
begin;

-- ── helpers ──
create temp table t (k text primary key, v text);
grant all on t to public;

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
create function pg_temp.act_as_service() returns void language plpgsql as $$
begin reset role; set local role service_role; end $$;
create function pg_temp.act_as_admin() returns void language plpgsql as $$
begin reset role; end $$;

create function pg_temp.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    raise notice 'PASS (blocked): %', label; return;
  end;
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
create function pg_temp.rating(uid uuid, k text default 'blitz') returns float8 language sql as $$
  select rating from public.ratings where user_id = uid and kind = k::public.rating_kind $$;

-- Plays dummy legal-looking moves as the service role until the game has `plies` half-moves.
create function pg_temp.play_to(p_game uuid, p_plies int) returns void language plpgsql as $$
declare g public.games;
begin
  select * into g from public.games where id = p_game;
  while g.ply < p_plies loop
    perform public.apply_move(p_game, case when g.ply % 2 = 0 then g.white_id else g.black_id end, g.ply,
                              'e4', 'e2e4', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    select * into g from public.games where id = p_game;
  end loop;
end $$;

-- creator is White. Leaves the session as admin.
create function pg_temp.new_game(creator uuid, joiner uuid, p_base int, p_inc int, p_rated boolean, plies int)
returns uuid language plpgsql as $$
declare gid uuid; code text;
begin
  perform pg_temp.act_as(creator);
  select id, room_code into gid, code from public.create_game(p_base, p_inc, p_rated, 'white');
  perform pg_temp.act_as(joiner);
  perform public.join_game(code);
  perform pg_temp.act_as_service();
  perform pg_temp.play_to(gid, plies);
  perform pg_temp.act_as_admin();
  return gid;
end $$;

-- ── users ──  a=alice b=bob c=carol d=dave e f g h i
select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data)
select pg_temp.u(n), jsonb_build_object('username', 'user' || n) from generate_series(10, 18) n;
-- numbering: 10=a 11=b 12=c 13=d 14=e 15=f 16=g 17=h 18=i

-- ── Glicko-2 in SQL agrees with the TypeScript implementation ──
select pg_temp.ok((select abs(rating - 1662.310894) < 1e-3 and abs(rd - 290.318964) < 1e-3 and abs(vol - 0.05999968) < 1e-6
  from public.glicko2_update(1500, 350, 0.06, 1500, 350, 1)), 'glicko2 SQL = TS (fresh players, win)');
select pg_temp.ok((select abs(rating - 1693.078132) < 1e-3 and abs(rd - 79.468813) < 1e-3 and abs(vol - 0.0599986) < 1e-6
  from public.glicko2_update(1700, 80, 0.06, 1500, 200, 0.5, 0.5) ), 'glicko2 SQL = TS (draw, established)');
select pg_temp.ok((select abs(rating - 1319.627360) < 1e-3 and abs(rd - 46.069442) < 1e-3 and abs(vol - 0.05799968) < 1e-6
  from public.glicko2_update(1320, 45, 0.058, 1950, 120, 0)), 'glicko2 SQL = TS (upset loss)');

-- ── helpers ──
select pg_temp.expect(public.kind_for(60, 0)::text, 'bullet', 'kind_for bullet');
select pg_temp.expect(public.kind_for(300, 2)::text, 'blitz', 'kind_for blitz (base + 40*inc)');
select pg_temp.expect(public.kind_for(600, 0)::text, 'rapid', 'kind_for rapid');
select pg_temp.expect(public.kind_for(1800, 0)::text, 'classical', 'kind_for classical');
select pg_temp.expect(public.side_can_mate('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'w'), true, 'king+pawn can mate');
select pg_temp.expect(public.side_can_mate('4k3/8/8/8/8/8/8/4KB2 w - - 0 1', 'w'), false, 'king+bishop cannot mate');
select pg_temp.expect(public.side_can_mate('4k3/8/8/8/8/8/8/4KN2 w - - 0 1', 'w'), false, 'king+knight cannot mate');
select pg_temp.expect(public.side_can_mate('4k3/8/8/8/8/8/8/4KNN1 w - - 0 1', 'w'), true, 'two knights count as sufficient');
select pg_temp.expect(public.side_can_mate('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'b'), false, 'bare king cannot mate');

-- ── creating and joining ──
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.create_game(300, 0)$$, 'anonymous cannot create a game');
select pg_temp.act_as(pg_temp.u(10));
select pg_temp.must_fail($$select public.create_game(5, 0)$$, 'base time below 10 seconds rejected');
select pg_temp.must_fail($$select public.create_game(300, 999)$$, 'huge increment rejected');
select pg_temp.must_fail($$select public.create_game(300, 0, true, 'purple')$$, 'bad colour rejected');
insert into t select 'g1', id::text from public.create_game(300, 2, true, 'white');
insert into t select 'code1', room_code from public.games where id = (select v::uuid from t where k = 'g1');
select pg_temp.expect(length((select v from t where k = 'code1')), 6, 'room code has 6 characters');
select pg_temp.expect((select white_id from public.games where id = (select v::uuid from t where k = 'g1')), pg_temp.u(10), 'creator got white');
select pg_temp.must_fail(format($$select public.join_game(%L)$$, (select v from t where k = 'code1')), 'cannot join your own game');
select pg_temp.act_as(pg_temp.u(12));
select pg_temp.expect((select count(*) from public.games where id = (select v::uuid from t where k = 'g1')), 0::bigint, 'outsider cannot see a private waiting game');
select pg_temp.act_as(pg_temp.u(11));
select pg_temp.expect((select status::text from public.join_game((select v from t where k = 'code1'))), 'active', 'joining starts the game');
select pg_temp.act_as_admin();
select pg_temp.expect((select black_id from public.games where id = (select v::uuid from t where k = 'g1')), pg_temp.u(11), 'joiner got black');
select pg_temp.expect((select room_code from public.games where id = (select v::uuid from t where k = 'g1')), null::text, 'room code retired after start');
select pg_temp.expect((select time_kind::text from public.games where id = (select v::uuid from t where k = 'g1')), 'blitz', 'time kind derived server-side');
select pg_temp.act_as(pg_temp.u(12));
select pg_temp.must_fail(format($$select public.join_game(%L)$$, (select v from t where k = 'code1')), 'a third player cannot join a started game');

-- waiting-game cap
select pg_temp.act_as(pg_temp.u(18));
select public.create_game(300, 0); select public.create_game(300, 0); select public.create_game(300, 0);
select pg_temp.must_fail($$select public.create_game(300, 0)$$, 'at most 3 open waiting games per user');

-- ── moves: ply token, turn order, clocks ──
select pg_temp.act_as(pg_temp.u(10));
select pg_temp.must_fail(format($$select public.apply_move(%L, %L, 0, 'e4', 'e2e4', 'x')$$, (select v from t where k='g1'), pg_temp.u(10)),
  'browsers cannot call apply_move');
select pg_temp.act_as_service();
select pg_temp.expect((select (public.apply_move((select v::uuid from t where k='g1'), pg_temp.u(10), 0, 'e4', 'e2e4',
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1') ->> 'ok')), 'true', 'white plays the first move');
select pg_temp.must_fail(format($$select public.apply_move(%L, %L, 0, 'd4', 'd2d4', 'y')$$, (select v from t where k='g1'), pg_temp.u(11)),
  'a stale ply (two writers racing) is rejected');
select pg_temp.must_fail(format($$select public.apply_move(%L, %L, 1, 'd4', 'd2d4', 'y')$$, (select v from t where k='g1'), pg_temp.u(10)),
  'White cannot move twice in a row');
select pg_temp.act_as_admin();
select pg_temp.expect((select white_ms from public.games where id = (select v::uuid from t where k='g1')), 300000, 'no time charged or increment before the first move completes');
update public.games set last_move_at = now() - interval '10 seconds' where id = (select v::uuid from t where k='g1');
select pg_temp.act_as_service();
select public.apply_move((select v::uuid from t where k='g1'), pg_temp.u(11), 1, 'e5', 'e7e5', 'z');
select pg_temp.act_as_admin();
select pg_temp.ok((select black_ms between 291000 and 292500 from public.games where id = (select v::uuid from t where k='g1')),
  'Black was charged ~10s and got the 2s increment');
select pg_temp.act_as_service();
select pg_temp.play_to((select v::uuid from t where k='g1'), 4);
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.moves where game_id = (select v::uuid from t where k='g1')), 4::bigint, 'four moves stored');

-- ── resign -> result, ratings, XP, achievements ──
select pg_temp.act_as(pg_temp.u(12));
select pg_temp.must_fail(format($$select public.resign(%L)$$, (select v from t where k='g1')), 'a non-player cannot resign someone else''s game');
select pg_temp.act_as(pg_temp.u(10));
select public.resign((select v::uuid from t where k='g1'));
select pg_temp.must_fail(format($$select public.resign(%L)$$, (select v from t where k='g1')), 'cannot resign a finished game twice');
select pg_temp.must_fail(format($$select public.finish_game(%L, 'white', 'resignation')$$, (select v from t where k='g1')), 'browsers cannot call finish_game');
select pg_temp.act_as_service();
select pg_temp.must_fail(format($$select public.apply_move(%L, %L, 4, 'e4', 'e2e4', 'x')$$, (select v from t where k='g1'), pg_temp.u(10)), 'no moves on a finished game');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text from public.games where id = (select v::uuid from t where k='g1')), 'black', 'resigning gives the win to the opponent');
select pg_temp.ok(pg_temp.rating(pg_temp.u(11)) > 1500 and pg_temp.rating(pg_temp.u(10)) < 1500, 'winner gains and loser drops rating');
select pg_temp.expect((select games from public.ratings where user_id = pg_temp.u(11) and kind = 'blitz'), 1, 'game counted in blitz stats');
select pg_temp.expect((select count(*) from public.rating_history where game_id = (select v::uuid from t where k='g1')), 2::bigint, 'rating history rows written');
select pg_temp.expect((select xp from public.profiles where id = pg_temp.u(10)), 5, 'loser earns participation XP');
select pg_temp.expect((select xp from public.profiles where id = pg_temp.u(11)), 65, 'winner earns XP plus the First Win reward');
select pg_temp.expect((select level from public.profiles where id = pg_temp.u(11)), 2, 'XP raises the level');
select pg_temp.expect((select streak_days from public.profiles where id = pg_temp.u(10)), 1, 'daily streak started');
select pg_temp.expect((select count(*) from public.user_achievements where user_id = pg_temp.u(11) and achievement_id = 'first_win'), 1::bigint, 'First Win achievement granted');
select pg_temp.expect((select count(*) from public.user_achievements where user_id = pg_temp.u(10)), 0::bigint, 'loser gets no achievement');
select pg_temp.expect((select count(*) from public.notifications where user_id = pg_temp.u(11) and kind = 'achievement'), 1::bigint, 'achievement notification created');

-- ── short and casual games never touch ratings ──
select pg_temp.new_game(pg_temp.u(12), pg_temp.u(13), 300, 0, true, 2) as gid \gset
select pg_temp.act_as(pg_temp.u(13));
select public.resign(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select games from public.ratings where user_id = pg_temp.u(12) and kind = 'blitz'), 0, 'a 2-move game does not count for rating');
select pg_temp.new_game(pg_temp.u(12), pg_temp.u(13), 300, 0, false, 6) as gid \gset
select pg_temp.act_as(pg_temp.u(12));
select public.resign(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select games from public.ratings where user_id = pg_temp.u(12) and kind = 'blitz'), 0, 'a casual game does not count for rating');

-- ── aborting ──
select pg_temp.new_game(pg_temp.u(12), pg_temp.u(13), 300, 0, true, 0) as gid \gset
select pg_temp.act_as(pg_temp.u(13));
select public.abort_game(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select status::text from public.games where id = :'gid'), 'aborted', 'a game with no moves can be aborted');
select pg_temp.new_game(pg_temp.u(12), pg_temp.u(13), 300, 0, true, 2) as gid \gset
select pg_temp.act_as(pg_temp.u(12));
select pg_temp.must_fail(format($$select public.abort_game(%L)$$, :'gid'), 'cannot abort once both sides have moved');

-- ── draw offers ──
select pg_temp.new_game(pg_temp.u(11), pg_temp.u(13), 300, 0, true, 4) as gid \gset
select pg_temp.act_as(pg_temp.u(11));
select public.offer_draw(:'gid');
select pg_temp.must_fail(format($$select public.offer_draw(%L)$$, :'gid'), 'cannot offer a draw twice');
select pg_temp.must_fail(format($$select public.respond_draw(%L, true)$$, :'gid'), 'cannot accept your own offer');
select pg_temp.act_as(pg_temp.u(13));
select public.respond_draw(:'gid', false);
select pg_temp.act_as_admin();
select pg_temp.expect((select draw_offered_by from public.games where id = :'gid'), null::uuid, 'declining clears the offer');
select pg_temp.act_as(pg_temp.u(13));
select public.offer_draw(:'gid');
select pg_temp.act_as_service();
select public.apply_move(:'gid', pg_temp.u(11), 4, 'e4', 'e2e4', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
select pg_temp.act_as_admin();
select pg_temp.expect((select draw_offered_by from public.games where id = :'gid'), null::uuid, 'playing on withdraws a pending offer');
select pg_temp.act_as(pg_temp.u(13));
select public.offer_draw(:'gid');
select pg_temp.act_as(pg_temp.u(11));
select public.respond_draw(:'gid', true);
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'gid'), 'draw/agreement', 'accepted draw ends the game');
select pg_temp.ok((select white_rating_after is not null from public.games where id = :'gid'), 'rated draw updates ratings');

-- ── timeouts ──
select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 2, false, 2) as gid \gset
select pg_temp.act_as(pg_temp.u(13));
select pg_temp.must_fail(format($$select public.claim_timeout(%L)$$, :'gid'), 'cannot claim timeout while the opponent still has time');
select pg_temp.act_as(pg_temp.u(10));
select pg_temp.must_fail(format($$select public.claim_timeout(%L)$$, :'gid'), 'the player on move cannot claim their own timeout');
select pg_temp.act_as_admin();
update public.games set last_move_at = now() - interval '2 hours' where id = :'gid';
select pg_temp.act_as(pg_temp.u(13));
select public.claim_timeout(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'gid'), 'black/timeout', 'flagged player loses on time');

select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 0, false, 2) as gid \gset
update public.games set fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', last_move_at = now() - interval '2 hours' where id = :'gid';
select pg_temp.act_as(pg_temp.u(13));
select public.claim_timeout(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'gid'), 'draw/insufficient_material', 'timeout vs bare king is a draw');

select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 0, false, 2) as gid \gset
select pg_temp.act_as_service();
select pg_temp.expect((public.apply_move(:'gid', pg_temp.u(10), 2, 'e4', 'e2e4', 'x', null, null, now() + interval '2 hours') ->> 'error'), 'flagged', 'a move after the flag fell is refused');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'gid'), 'black/timeout', 'late move ends the game on time');

-- ── abandonment and heartbeat ──
select pg_temp.new_game(pg_temp.u(16), pg_temp.u(17), 300, 0, false, 4) as gid \gset
select pg_temp.act_as(pg_temp.u(16));
select pg_temp.must_fail(format($$select public.claim_abandonment(%L)$$, :'gid'), 'cannot claim abandonment while the opponent is connected');
select pg_temp.act_as_admin();
update public.games set black_seen_at = now() - interval '2 minutes', white_seen_at = now() - interval '1 hour' where id = :'gid';
select pg_temp.act_as(pg_temp.u(16));
select public.touch_game(:'gid');
select pg_temp.act_as_admin();
select pg_temp.ok((select white_seen_at > now() - interval '5 seconds' and black_seen_at < now() - interval '1 minute' from public.games where id = :'gid'), 'heartbeat updates only the caller''s side');
select pg_temp.act_as(pg_temp.u(16));
select public.claim_abandonment(:'gid');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'gid'), 'white/abandonment', 'abandoning player loses');

-- ── matchmaking ──
select pg_temp.act_as(pg_temp.u(14));
select pg_temp.ok((select public.find_match(180, 0, true) is null), 'first seeker waits');
select pg_temp.ok((select public.find_match(180, 0, true) is null), 'seeking twice never pairs you with yourself');
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.seeks), 1::bigint, 'only one seek per user');
select pg_temp.act_as(pg_temp.u(15));
select pg_temp.expect((select via_matchmaking from public.find_match(180, 0, true)), true, 'second seeker is paired immediately');
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.seeks), 0::bigint, 'both seeks consumed');
select pg_temp.act_as(pg_temp.u(14));
select pg_temp.ok((select status = 'active' and (white_id = pg_temp.u(14) or black_id = pg_temp.u(14)) from public.poll_match()), 'the waiting player finds the game by polling');

select pg_temp.act_as_admin();
update public.ratings set rating = 2500 where user_id = pg_temp.u(17) and kind = 'blitz';
select pg_temp.act_as(pg_temp.u(16));
select pg_temp.ok((select public.find_match(180, 0, true) is null), 'rated seeker waits');
select pg_temp.act_as(pg_temp.u(17));
select pg_temp.ok((select public.find_match(180, 0, true) is null), 'a 1000-point rating gap is not paired');
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.seeks), 2::bigint, 'both remain in the queue');
select pg_temp.act_as(pg_temp.u(16));
select public.cancel_seek();
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.seeks), 1::bigint, 'cancel_seek removes the seek');
delete from public.seeks;

-- casual seeks ignore rating
select pg_temp.act_as(pg_temp.u(16));
select public.find_match(180, 0, false);
select pg_temp.act_as(pg_temp.u(17));
select pg_temp.expect((select via_matchmaking from public.find_match(180, 0, false)), true, 'casual seeks pair regardless of rating');
select pg_temp.act_as_admin();

-- ── challenges, invites, blocks ──
select pg_temp.act_as(pg_temp.u(12));
insert into t select 'ch', room_code from public.challenge_user(pg_temp.u(13), 300, 0, false, 'white');
select pg_temp.act_as(pg_temp.u(13));
select pg_temp.expect((select count(*) from public.notifications where kind = 'game_invite' and payload ->> 'code' is not null), 1::bigint, 'the invited player sees the invite');
select pg_temp.act_as(pg_temp.u(14));
select pg_temp.expect((select count(*) from public.notifications), 0::bigint, 'other players do not see the invite');
select pg_temp.must_fail(format($$select public.join_game(%L)$$, (select v from t where k='ch')), 'only the invited player can join a challenge');
select pg_temp.act_as(pg_temp.u(13));
select pg_temp.expect((select status::text from public.join_game((select v from t where k='ch'))), 'active', 'the invited player joins');
select pg_temp.act_as(pg_temp.u(15));
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.u(15), pg_temp.u(14));
select pg_temp.act_as(pg_temp.u(14));
select pg_temp.must_fail(format($$select public.challenge_user(%L, 300, 0)$$, pg_temp.u(15)), 'cannot challenge someone who blocked you');
select pg_temp.must_fail(format($$select public.challenge_user(%L, 300, 0)$$, pg_temp.u(14)), 'cannot challenge yourself');

-- ── rating-farming cap ──
select pg_temp.act_as_admin();
insert into public.games (white_id, black_id, status, result, end_reason, time_kind, base_seconds, increment_seconds, rated, white_ms, black_ms, ply, ended_at)
select pg_temp.u(10), pg_temp.u(11), 'finished', 'white', 'resignation', 'blitz', 300, 2, true, 1000, 1000, 10, now() from generate_series(1, 6);
select pg_temp.rating(pg_temp.u(10)) as ra, pg_temp.rating(pg_temp.u(11)) as rb \gset
select pg_temp.new_game(pg_temp.u(10), pg_temp.u(11), 300, 2, true, 6) as gid \gset
select pg_temp.act_as(pg_temp.u(10));
select public.resign(:'gid');
select pg_temp.act_as_admin();
select pg_temp.ok(pg_temp.rating(pg_temp.u(10)) = :ra and pg_temp.rating(pg_temp.u(11)) = :rb, 'repeated games between one pair stop changing ratings');

-- ── friend-request notification and presence ──
select pg_temp.act_as(pg_temp.u(16));
insert into public.friend_requests (from_user, to_user) values (pg_temp.u(16), pg_temp.u(18));
select pg_temp.act_as(pg_temp.u(18));
select pg_temp.expect((select count(*) from public.notifications where kind = 'friend_request'), 1::bigint, 'a friend request notifies the recipient');
select pg_temp.expect((select count(*) from public.notifications where kind = 'friend_request' and payload ->> 'from' = pg_temp.u(16)::text), 1::bigint, 'notification names the sender');
select public.touch_presence();
select pg_temp.ok((select last_seen_at > now() - interval '5 seconds' from public.profiles where id = pg_temp.u(18)), 'presence heartbeat records last_seen_at');
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.touch_presence()$$, 'anonymous cannot touch presence');

-- ── sweeping abandoned games ──
select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 0, false, 2) as stale \gset
select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 0, false, 2) as fresh \gset
select pg_temp.new_game(pg_temp.u(10), pg_temp.u(13), 300, 0, false, 0) as idle \gset
update public.games set last_move_at = now() - interval '2 hours' where id = :'stale';
update public.games set started_at = now() - interval '30 minutes' where id = :'idle';
select pg_temp.act_as(pg_temp.u(10));
select pg_temp.must_fail($$select public.sweep_games()$$, 'players cannot run the sweeper');
select pg_temp.act_as_service();
select pg_temp.ok(public.sweep_games() >= 2, 'sweeper reports the games it closed');
select pg_temp.act_as_admin();
select pg_temp.expect((select result::text || '/' || end_reason::text from public.games where id = :'stale'), 'black/timeout', 'sweeper ends a game whose mover ran out of time');
select pg_temp.expect((select status::text from public.games where id = :'idle'), 'aborted', 'sweeper aborts a game White never started');
select pg_temp.expect((select status::text from public.games where id = :'fresh'), 'active', 'sweeper leaves healthy games alone');

-- ── public API surface ──
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.find_match(300, 0)$$, 'anonymous cannot matchmake');
select pg_temp.must_fail($$select public.poll_match()$$, 'anonymous cannot poll');

rollback;
