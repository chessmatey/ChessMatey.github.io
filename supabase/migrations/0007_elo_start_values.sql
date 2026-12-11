-- Lower the sign-up starting Elo values (they were too high for casual players) and align them with
-- chess.com's floor of 100 for brand-new players.
--   new 100 · beginner 400 · casual 800 · larper 800 (same as casual) · tournament 1500 · advanced 1800
-- Anything unrecognised falls back to casual (800).

create or replace function public.skill_start_rating(level text) returns double precision
language sql immutable set search_path = '' as $$
  select case level
    when 'new'        then 100
    when 'beginner'   then 400
    when 'casual'     then 800
    when 'larper'     then 800
    when 'tournament' then 1500
    when 'advanced'   then 1800
    else 800
  end::double precision
$$;
revoke execute on function public.skill_start_rating(text) from public, anon, authenticated;

-- accounts that have not played a rated game yet get the new value for their chosen level
update public.ratings r
set rating = public.skill_start_rating(p.skill_level), peak = public.skill_start_rating(p.skill_level)
from public.profiles p
where r.user_id = p.id and r.games = 0;
