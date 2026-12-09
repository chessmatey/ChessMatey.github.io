-- Skill level chosen at sign-up (like chess.com's "what's your chess level?"), which sets the
-- starting rating of every new account. The level is stored on the profile for display only; the
-- rating itself is then driven by Glicko-2 as usual (rd 350, so it moves quickly at first).
--
--   new 400 · beginner 800 · casual 1200 · larper 1200 · tournament 1500 · advanced 1800
--
-- Security: the value comes from user-controlled sign-up metadata, so it is whitelisted here;
-- anything else (missing, misspelt, hostile) silently falls back to 'casual' so a sign-up can never
-- fail or be given an arbitrary rating. profiles.skill_level is NOT in the client-updatable column
-- list, so it cannot be changed afterwards.

alter table public.profiles
  add column if not exists skill_level text not null default 'casual';

alter table public.profiles
  drop constraint if exists profiles_skill_level_check;
alter table public.profiles
  add constraint profiles_skill_level_check
  check (skill_level in ('new', 'beginner', 'casual', 'larper', 'tournament', 'advanced'));

create or replace function public.skill_start_rating(level text) returns double precision
language sql immutable set search_path = '' as $$
  select case level
    when 'new'        then 400
    when 'beginner'   then 800
    when 'casual'     then 1200
    when 'larper'     then 1200
    when 'tournament' then 1500
    when 'advanced'   then 1800
    else 1200
  end::double precision
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := nullif(trim(new.raw_user_meta_data ->> 'username'), '');
  asked_level text := lower(nullif(trim(new.raw_user_meta_data ->> 'skill_level'), ''));
  lvl text;
  start_rating double precision;
  final_name text;
  k public.rating_kind;
begin
  lvl := case when asked_level in ('new', 'beginner', 'casual', 'larper', 'tournament', 'advanced')
              then asked_level else 'casual' end;
  start_rating := public.skill_start_rating(lvl);

  if wanted is not null and wanted ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where lower(username) = lower(wanted)) then
    final_name := wanted;
  else
    for attempt in 0..9 loop
      final_name := 'player_' || substr(md5(new.id::text || ':' || attempt), 1, 12);
      exit when not exists (select 1 from public.profiles where lower(username) = lower(final_name));
    end loop;
  end if;

  insert into public.profiles (id, username, skill_level) values (new.id, final_name, lvl);
  insert into public.user_settings (user_id) values (new.id);
  foreach k in array enum_range(null::public.rating_kind) loop
    insert into public.ratings (user_id, kind, rating, peak) values (new.id, k, start_rating, start_rating);
  end loop;
  return new;
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.skill_start_rating(text) from public, anon, authenticated;
