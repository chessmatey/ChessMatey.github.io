-- Behavioural tests for 0003_puzzles_lessons.sql (rolled back at the end).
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

select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', '{"username":"solver1"}'),
  ('00000000-0000-0000-0000-0000000000a2', '{"username":"solver2"}'),
  ('00000000-0000-0000-0000-0000000000a3', '{"username":"solver3"}');

-- ── no puzzles imported yet: honest empty result ──
select pg_temp.act_as_anon();
select pg_temp.ok(public.next_puzzle() is null, 'next_puzzle is null when no puzzles exist');
select pg_temp.ok(public.daily_puzzle() is null, 'daily_puzzle is null when no puzzles exist');

select pg_temp.act_as_admin();
-- test rows only: the UCI strings are opaque to the database, which only compares text
insert into public.puzzles (id, fen, moves, rating, rating_deviation, themes) values
  ('p0001', 'f', array['a1a2','b1b2','c1c2','d1d2','e1e2'], 1200, 75, array['fork','middlegame']),
  ('p0002', 'f', array['a1a2','b1b2'],                      1250, 75, array['mate']),
  ('p0003', 'f', array['a1a2','b1b2'],                      2800, 75, array['endgame']);

-- ── selection ──
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok((public.next_puzzle() ->> 'id') in ('p0001', 'p0002'), 'next_puzzle returns one near the player''s rating');
select pg_temp.expect(public.next_puzzle('mate') ->> 'id', 'p0002', 'theme filter works');
select pg_temp.expect(public.next_puzzle('nonexistent'), null::jsonb, 'unknown theme yields nothing');
select pg_temp.act_as_anon();
select pg_temp.ok(public.next_puzzle() is not null, 'guests can fetch puzzles');
select pg_temp.expect(public.daily_puzzle() ->> 'id', public.daily_puzzle() ->> 'id', 'daily puzzle is stable within a day');
select pg_temp.ok((public.daily_puzzle() ->> 'id') <> 'p0003', 'daily puzzle prefers a moderate difficulty');
select pg_temp.must_fail($$select public.submit_puzzle('p0001', array['b1b2','d1d2'])$$, 'guests cannot submit results');

-- ── submitting ──
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.must_fail($$select public.submit_puzzle('nope', array['x'])$$, 'unknown puzzle rejected');
select pg_temp.ok((public.submit_puzzle('p0001', array['b1b2','d1d2']) ->> 'solved')::boolean, 'exact solver moves count as solved');
select pg_temp.act_as_admin();
select pg_temp.ok((select rating > 1200 from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'puzzle'), 'solving raises the puzzle rating');
select pg_temp.expect((select count(*) from public.puzzle_progress where user_id = '00000000-0000-0000-0000-0000000000a1'), 1::bigint, 'progress recorded');
select pg_temp.expect((select streak_days from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 1, 'puzzles count toward the daily streak');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((public.submit_puzzle('p0001', array['b1b2','d1d2']) ->> 'counted')::boolean, false, 'a second attempt does not count');
select pg_temp.expect(public.next_puzzle('fork'), null::jsonb, 'attempted puzzles are not served again');

select pg_temp.ok(not (public.submit_puzzle('p0002', array['zzzz']) ->> 'solved')::boolean, 'wrong moves count as failed');
select pg_temp.act_as_admin();
select pg_temp.ok((select rating < (select rating_before from public.puzzle_progress where puzzle_id = 'p0002' and user_id = '00000000-0000-0000-0000-0000000000a1')
                   from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'puzzle'), 'failing lowers the puzzle rating');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select public.submit_puzzle('p0001', array['b1b2']);   -- incomplete solution
select pg_temp.act_as_admin();
select pg_temp.expect((select solved from public.puzzle_progress where user_id = '00000000-0000-0000-0000-0000000000a2'), false, 'an incomplete solution is not solved');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.ok((public.submit_puzzle('p0002', array['b1b2'], true) ->> 'solved')::boolean, 'hinted solve still counts as solved');
select pg_temp.act_as_admin();
-- a 1500-rated player (default sign-up is now 800, so pin the rating) is expected to beat a 1250 puzzle, so scoring only half a point must cost rating
update public.ratings set rating = 1500, peak = 1500 where user_id = '00000000-0000-0000-0000-0000000000a3' and kind = 'puzzle';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.submit_puzzle('p0002', array['b1b2'], true);
select pg_temp.act_as_admin();
select pg_temp.ok((select rating_after < rating_before from public.puzzle_progress where puzzle_id = 'p0002' and user_id = '00000000-0000-0000-0000-0000000000a3'),
  'a hinted solve of an easier puzzle scores below expectation');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.must_fail($$insert into public.puzzle_progress (user_id, puzzle_id, solved) values ('00000000-0000-0000-0000-0000000000a2','p0003',true)$$, 'progress cannot be written directly');

-- full credit beats half credit on the same puzzle for equally rated players
select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000a4', '{"username":"solver4"}');
update public.ratings set rating = 1500, peak = 1500 where user_id = '00000000-0000-0000-0000-0000000000a4' and kind = 'puzzle';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select public.submit_puzzle('p0002', array['b1b2'], false);
select pg_temp.act_as_admin();
select pg_temp.ok((select rating_after from public.puzzle_progress where user_id = '00000000-0000-0000-0000-0000000000a4')
                > (select rating_after from public.puzzle_progress where user_id = '00000000-0000-0000-0000-0000000000a3' and puzzle_id = 'p0002'),
  'a clean solve earns more than a hinted one');

-- ── lessons and Opening Expert ──
select pg_temp.act_as_admin();
select pg_temp.ok((select count(*) from public.lessons) >= 9, 'lesson rows are seeded');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
insert into public.lesson_progress (user_id, lesson_id) values ('00000000-0000-0000-0000-0000000000a1', 'opening-principles');
select pg_temp.expect((select count(*) from public.user_achievements where achievement_id = 'opening_expert'), 0::bigint, 'one opening lesson is not enough');
insert into public.lesson_progress (user_id, lesson_id) values ('00000000-0000-0000-0000-0000000000a1', 'opening-lines');
select pg_temp.expect((select count(*) from public.user_achievements where achievement_id = 'opening_expert' and user_id = '00000000-0000-0000-0000-0000000000a1'), 1::bigint, 'finishing every opening lesson grants Opening Expert');
select pg_temp.must_fail($$insert into public.lesson_progress (user_id, lesson_id) values ('00000000-0000-0000-0000-0000000000a2', 'basics-goal')$$, 'cannot complete lessons for someone else');
select pg_temp.must_fail($$insert into public.lesson_progress (user_id, lesson_id) values ('00000000-0000-0000-0000-0000000000a1', 'no-such-lesson')$$, 'unknown lesson rejected');

rollback;
