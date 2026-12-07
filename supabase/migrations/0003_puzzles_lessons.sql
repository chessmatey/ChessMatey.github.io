-- Puzzles (server-checked results and rating), daily puzzle, and lesson bookkeeping.
--
-- Known limitation: the `puzzles` table is publicly readable (the browser needs the position and
-- the opponent's replies), so a determined user can read the solution. Puzzle ratings are
-- therefore not as tamper-proof as game ratings. The server still verifies the submitted
-- moves against the stored solution and applies rating changes only once per puzzle.

-- ───────────────────────── puzzle selection ─────────────────────────
-- Next puzzle near the caller's puzzle rating that they have not attempted. Guests get ~1200.
create or replace function public.next_puzzle(p_theme text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r float8 := 1200;
  w int; n int; pz public.puzzles;
begin
  if me is not null then
    select rating into r from ratings where user_id = me and kind = 'puzzle';
  end if;
  foreach w in array array[100, 250, 500, 1000, 5000] loop
    select count(*) into n from puzzles p
     where p.rating between r - w and r + w
       and (p_theme is null or p_theme = any(p.themes))
       and (me is null or not exists (select 1 from puzzle_progress pp where pp.user_id = me and pp.puzzle_id = p.id));
    if n > 0 then
      select * into pz from puzzles p
       where p.rating between r - w and r + w
         and (p_theme is null or p_theme = any(p.themes))
         and (me is null or not exists (select 1 from puzzle_progress pp where pp.user_id = me and pp.puzzle_id = p.id))
       order by p.id offset floor(random() * n)::int limit 1;
      return to_jsonb(pz);
    end if;
  end loop;
  return null;
end $$;
grant execute on function public.next_puzzle(text) to anon, authenticated;

create or replace function public.daily_puzzle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'utc')::date; pid text;
begin
  select puzzle_id into pid from daily_puzzles where day = today;
  if pid is null then
    select id into pid from puzzles where rating between 1000 and 1800
     order by md5(id || today::text) limit 1;
    if pid is null then select id into pid from puzzles order by md5(id || today::text) limit 1; end if;
    if pid is null then return null; end if;
    insert into daily_puzzles (day, puzzle_id) values (today, pid) on conflict (day) do nothing;
    select puzzle_id into pid from daily_puzzles where day = today;
  end if;
  return (select to_jsonb(p) from puzzles p where p.id = pid);
end $$;
grant execute on function public.daily_puzzle() to anon, authenticated;

-- ───────────────────────── puzzle results ─────────────────────────
-- p_moves: the SOLVER's moves in UCI, in order. The solution is moves[2], moves[4], ...
-- Scoring: solved without a hint = 1, solved with a hint = 0.5, not solved = 0.
-- Only the first attempt at each puzzle counts, so repeating one cannot farm rating.
create or replace function public.submit_puzzle(p_puzzle text, p_moves text[], p_used_hint boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pz public.puzzles;
  expected text[] := '{}';
  i int;
  solved boolean;
  score float8;
  cur public.ratings;
  nr record;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into pz from puzzles where id = p_puzzle;
  if not found then raise exception 'puzzle_not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from puzzle_progress where user_id = me and puzzle_id = p_puzzle) then
    return jsonb_build_object('counted', false, 'reason', 'already_attempted');
  end if;

  i := 2;
  while i <= array_length(pz.moves, 1) loop
    expected := array_append(expected, pz.moves[i]);
    i := i + 2;
  end loop;
  solved := coalesce(p_moves, '{}') = expected;
  score := case when solved and not coalesce(p_used_hint, false) then 1 when solved then 0.5 else 0 end;

  select * into cur from ratings where user_id = me and kind = 'puzzle' for update;
  select * into nr from public.glicko2_update(cur.rating, cur.rd, cur.vol, pz.rating, coalesce(pz.rating_deviation, 80), score);

  update ratings set rating = nr.rating, rd = nr.rd, vol = nr.vol, peak = greatest(peak, nr.rating),
         games = games + 1, wins = wins + (score >= 0.5)::int, losses = losses + (score < 0.5)::int, updated_at = now()
   where user_id = me and kind = 'puzzle';
  insert into rating_history (user_id, kind, rating, delta) values (me, 'puzzle', nr.rating, nr.rating - cur.rating);
  insert into puzzle_progress (user_id, puzzle_id, solved, used_hint, rating_before, rating_after)
  values (me, p_puzzle, solved, coalesce(p_used_hint, false), cur.rating, nr.rating);

  perform public.grant_activity(me, case when solved then 5 else 1 end);
  perform public.award_achievements(me);
  return jsonb_build_object('counted', true, 'solved', solved, 'rating_before', cur.rating, 'rating_after', nr.rating);
end $$;
revoke all on function public.submit_puzzle(text, text[], boolean) from public, anon;
grant execute on function public.submit_puzzle(text, text[], boolean) to authenticated;

-- ───────────────────────── lessons ─────────────────────────
-- Lesson content lives in the app (src/content/lessons.ts); these rows exist so progress can reference them.
insert into public.lessons (id, category, title, summary, position, content) values
  ('basics-goal',         'basics',    'The goal and the pieces',       'Checkmate, piece values and how to capture.',  1, '{}'),
  ('basics-special',      'basics',    'Castling, en passant, promotion','The three special moves.',                      2, '{}'),
  ('opening-principles',  'openings',  'Opening principles',            'Centre, development and king safety.',         3, '{}'),
  ('opening-lines',       'openings',  'Popular openings',              'Four classic ways to start a game.',           4, '{}'),
  ('tactics-fork',        'tactics',   'Forks',                         'Attack two things at once.',                   5, '{}'),
  ('tactics-pins',        'tactics',   'Pins, skewers, discoveries',    'Using lines to win material.',                 6, '{}'),
  ('mates-patterns',      'checkmates','Checkmate patterns',            'Back rank, ladder, Scholar''s and Fool''s mate.', 7, '{}'),
  ('endgame-basics',      'endgames',  'Endgame basics',                'Promotion, stalemate and the opposition.',     8, '{}'),
  ('mistakes-common',     'mistakes',  'Common mistakes',               'Hanging pieces and early queen sorties.',      9, '{}')
on conflict (id) do nothing;

-- Finishing a lesson earns XP and may complete the Opening Expert achievement.
create or replace function public.on_lesson_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.grant_activity(new.user_id, 10);
  perform public.award_achievements(new.user_id);
  return new;
end $$;
create trigger lesson_progress_done after insert on public.lesson_progress
  for each row execute function public.on_lesson_done();
revoke all on function public.on_lesson_done() from public, anon, authenticated;

-- Re-define the achievement checker so Opening Expert is real: every lesson in the 'openings' category is done.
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
  if exists (select 1 from lessons where category = 'openings')
     and not exists (select 1 from lessons l where l.category = 'openings'
                       and not exists (select 1 from lesson_progress lp where lp.user_id = p_user and lp.lesson_id = l.id)) then
    candidates := array_append(candidates, 'opening_expert'::text);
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
revoke all on function public.award_achievements(uuid) from public, anon, authenticated;

-- ───────────────────────── housekeeping ─────────────────────────
-- Finishes games nobody is around to finish: a mover whose clock ran out (both players gone),
-- and games where White never made a first move. Run it every minute or so, e.g. from Supabase Cron
-- (pg_cron) or a scheduled Edge Function using the service role:  select public.sweep_games();
create or replace function public.sweep_games() returns int
language plpgsql security definer set search_path = public as $$
declare g public.games; n int := 0; mover_white boolean; remaining float8;
begin
  for g in select * from games where status = 'active' and ply >= 1 and last_move_at is not null for update skip locked loop
    mover_white := (g.ply % 2 = 0);
    remaining := (case when mover_white then g.white_ms else g.black_ms end)
                 - extract(epoch from (now() - g.last_move_at)) * 1000;
    if remaining <= 0 then
      if public.side_can_mate(g.fen, case when mover_white then 'b' else 'w' end) then
        perform public.finish_game(g.id, case when mover_white then 'black' else 'white' end::public.game_result, 'timeout');
      else
        perform public.finish_game(g.id, 'draw', 'insufficient_material');
      end if;
      n := n + 1;
    end if;
  end loop;
  update games set status = 'aborted', end_reason = 'aborted', ended_at = now()
   where status = 'active' and ply = 0 and started_at < now() - interval '10 minutes';
  get diagnostics remaining = row_count;
  return n + remaining::int;
end $$;
revoke all on function public.sweep_games() from public, anon, authenticated;
grant execute on function public.sweep_games() to service_role;
