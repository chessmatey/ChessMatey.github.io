-- Inappropriate and impersonating usernames are refused by the database itself, so no client can bypass it.
--
-- username_problem(name) returns NULL when the name is fine, otherwise 'offensive' or 'reserved'. It normalises the name
-- before checking (lower case, digits that stand in for letters such as 4->a 3->e 0->o 1->i/l 5->s 7->t, separators removed,
-- long runs of one letter shortened), so "F_u_c_k", "fvck-style" digit tricks and "fuuuck" are caught.
-- Terms live in public.blocked_terms with a match mode that avoids the Scunthorpe problem (blocking innocent words):
--   sub     the term appears anywhere in the normalised name        (long, unambiguous terms)
--   token   the term is a whole word of the name (split at _, digits and camelCase)   (short terms such as "ass")
--   exact   the whole normalised name equals the term
--   prefix  the normalised name starts with the term               (reserved staff-like names)
--   raw     the raw lower-case name contains the term (digit codes)
-- The list is English-centred and cannot be complete: add terms with an INSERT, report names with the in-app report button.
create table public.blocked_terms (
  term   text not null check (term = lower(term) and char_length(term) between 2 and 40),
  mode   text not null check (mode in ('sub', 'token', 'exact', 'prefix', 'raw')),
  reason text not null default 'offensive' check (reason in ('offensive', 'reserved')),
  primary key (term, mode)
);

-- Innocent words that contain a blocked 'sub' term; they are removed from the name before the 'sub' check.
create table public.allowed_words (word text primary key check (word = lower(word)));
alter table public.allowed_words enable row level security;
revoke all on public.allowed_words from anon, authenticated;
insert into public.allowed_words (word) values
  ('scunthorpe'), ('penistone'), ('nazir'), ('nazim'), ('nazia'), ('nazario'), ('cocktail'), ('peacock'), ('hancock'), ('cockburn'),
  ('cockpit'), ('shitake'), ('shiitake'), ('whorf'), ('pussyfoot'), ('pussywillow'), ('analyst'), ('analysis'), ('titanic'), ('titan')
on conflict do nothing;
alter table public.blocked_terms enable row level security;
revoke all on public.blocked_terms from anon, authenticated;

insert into public.blocked_terms (term, mode, reason) values
  ('anal', 'exact', 'offensive'),
  ('ass', 'exact', 'offensive'),
  ('boob', 'exact', 'offensive'),
  ('cock', 'exact', 'offensive'),
  ('cum', 'exact', 'offensive'),
  ('dick', 'exact', 'offensive'),
  ('fag', 'exact', 'offensive'),
  ('nude', 'exact', 'offensive'),
  ('porn', 'exact', 'offensive'),
  ('pussy', 'exact', 'offensive'),
  ('rape', 'exact', 'offensive'),
  ('sex', 'exact', 'offensive'),
  ('tit', 'exact', 'offensive'),
  ('1488', 'raw', 'offensive'),
  ('arsehole', 'sub', 'offensive'),
  ('asshole', 'sub', 'offensive'),
  ('beaner', 'sub', 'offensive'),
  ('bestiality', 'sub', 'offensive'),
  ('bitch', 'sub', 'offensive'),
  ('blowjob', 'sub', 'offensive'),
  ('bukkake', 'sub', 'offensive'),
  ('bullshit', 'sub', 'offensive'),
  ('cocksuck', 'sub', 'offensive'),
  ('cumshot', 'sub', 'offensive'),
  ('cumslut', 'sub', 'offensive'),
  ('cunt', 'sub', 'offensive'),
  ('deepthroat', 'sub', 'offensive'),
  ('dickhead', 'sub', 'offensive'),
  ('dildo', 'sub', 'offensive'),
  ('faggot', 'sub', 'offensive'),
  ('fagot', 'sub', 'offensive'),
  ('fuck', 'sub', 'offensive'),
  ('gangbang', 'sub', 'offensive'),
  ('genocide', 'sub', 'offensive'),
  ('handjob', 'sub', 'offensive'),
  ('hangyourself', 'sub', 'offensive'),
  ('hentai', 'sub', 'offensive'),
  ('hitler', 'sub', 'offensive'),
  ('holocaust', 'sub', 'offensive'),
  ('incest', 'sub', 'offensive'),
  ('jackoff', 'sub', 'offensive'),
  ('jerkoff', 'sub', 'offensive'),
  ('jizz', 'sub', 'offensive'),
  ('killyourself', 'sub', 'offensive'),
  ('molest', 'sub', 'offensive'),
  ('motherfuck', 'sub', 'offensive'),
  ('neckyourself', 'sub', 'offensive'),
  ('nigga', 'sub', 'offensive'),
  ('nigger', 'sub', 'offensive'),
  ('onlyfans', 'sub', 'offensive'),
  ('orgasm', 'sub', 'offensive'),
  ('paedophile', 'sub', 'offensive'),
  ('pedophile', 'sub', 'offensive'),
  ('penis', 'sub', 'offensive'),
  ('porn', 'sub', 'offensive'),
  ('pussy', 'sub', 'offensive'),
  ('raghead', 'sub', 'offensive'),
  ('retarded', 'sub', 'offensive'),
  ('shit', 'sub', 'offensive'),
  ('siegheil', 'sub', 'offensive'),
  ('spastic', 'sub', 'offensive'),
  ('threesome', 'sub', 'offensive'),
  ('titties', 'sub', 'offensive'),
  ('towelhead', 'sub', 'offensive'),
  ('tranny', 'sub', 'offensive'),
  ('twat', 'sub', 'offensive'),
  ('vagina', 'sub', 'offensive'),
  ('wanker', 'sub', 'offensive'),
  ('wetback', 'sub', 'offensive'),
  ('whitepower', 'sub', 'offensive'),
  ('whitepride', 'sub', 'offensive'),
  ('whore', 'sub', 'offensive'),
  ('anal', 'token', 'offensive'),
  ('anus', 'token', 'offensive'),
  ('arse', 'token', 'offensive'),
  ('ass', 'token', 'offensive'),
  ('bastard', 'token', 'offensive'),
  ('boob', 'token', 'offensive'),
  ('boobs', 'token', 'offensive'),
  ('chink', 'token', 'offensive'),
  ('chinks', 'token', 'offensive'),
  ('cock', 'token', 'offensive'),
  ('coon', 'token', 'offensive'),
  ('cum', 'token', 'offensive'),
  ('dick', 'token', 'offensive'),
  ('dyke', 'token', 'offensive'),
  ('fag', 'token', 'offensive'),
  ('fap', 'token', 'offensive'),
  ('gook', 'token', 'offensive'),
  ('gooks', 'token', 'offensive'),
  ('horny', 'token', 'offensive'),
  ('isis', 'token', 'offensive'),
  ('kike', 'token', 'offensive'),
  ('kkk', 'token', 'offensive'),
  ('kys', 'token', 'offensive'),
  ('milf', 'token', 'offensive'),
  ('nazi', 'sub', 'offensive'),
  ('nazis', 'token', 'offensive'),
  ('negro', 'token', 'offensive'),
  ('nude', 'token', 'offensive'),
  ('nudes', 'token', 'offensive'),
  ('paedo', 'token', 'offensive'),
  ('paki', 'token', 'offensive'),
  ('pedo', 'token', 'offensive'),
  ('pedos', 'token', 'offensive'),
  ('piss', 'token', 'offensive'),
  ('prick', 'token', 'offensive'),
  ('rape', 'token', 'offensive'),
  ('retard', 'token', 'offensive'),
  ('sex', 'token', 'offensive'),
  ('slut', 'token', 'offensive'),
  ('sluts', 'token', 'offensive'),
  ('slutty', 'token', 'offensive'),
  ('sperm', 'token', 'offensive'),
  ('spic', 'token', 'offensive'),
  ('tit', 'token', 'offensive'),
  ('tits', 'token', 'offensive'),
  ('vulva', 'token', 'offensive'),
  ('anonymous', 'exact', 'reserved'),
  ('bot', 'exact', 'reserved'),
  ('computer', 'exact', 'reserved'),
  ('engine', 'exact', 'reserved'),
  ('fide', 'exact', 'reserved'),
  ('founder', 'exact', 'reserved'),
  ('guest', 'exact', 'reserved'),
  ('help', 'exact', 'reserved'),
  ('mod', 'exact', 'reserved'),
  ('mods', 'exact', 'reserved'),
  ('null', 'exact', 'reserved'),
  ('official', 'exact', 'reserved'),
  ('owner', 'exact', 'reserved'),
  ('root', 'exact', 'reserved'),
  ('security', 'exact', 'reserved'),
  ('staff', 'exact', 'reserved'),
  ('stockfish', 'exact', 'reserved'),
  ('support', 'exact', 'reserved'),
  ('system', 'exact', 'reserved'),
  ('undefined', 'exact', 'reserved'),
  ('admin', 'prefix', 'reserved'),
  ('administrator', 'prefix', 'reserved'),
  ('chessmatey', 'prefix', 'reserved'),
  ('moderator', 'prefix', 'reserved')
on conflict do nothing;
insert into public.blocked_terms (term, mode, reason) values ('chessmatey', 'sub', 'reserved'), ('rapist', 'token', 'offensive'), ('rapists', 'token', 'offensive') on conflict do nothing;

-- letter-ised form of a name; p_l = which letter the digit 1 stands for ('i' or 'l')
create or replace function public.name_letters(p_name text, p_l text default 'i') returns text
language sql immutable set search_path = public, pg_temp as $$
  select regexp_replace(translate(lower(p_name), '01345789', 'oieastbg'), '[^a-z]', '', 'g')
$$;

-- shorten runs of the same letter to one ("fuuuck" -> "fuck"), for comparing against likewise shortened terms
create or replace function public.name_squash(p_text text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select regexp_replace(p_text, '(.)\1+', '\1', 'g')
$$;

create or replace function public.username_problem(p_name text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  lowered text := lower(coalesce(p_name, ''));
  forms text[];
  tokens text[];
  f text;
  t text;
  r record;
  elongated boolean;
  a record;
  cleaned text[];
begin
  if lowered = '' then return null; end if;
  -- two readings of the digit 1: i (sh1t) and l (he11o)
  forms := array[
    regexp_replace(translate(lowered, '01345789', 'oieastbg'), '[^a-z]', '', 'g'),
    regexp_replace(translate(lowered, '01345789', 'olea' || 'stbg'), '[^a-z]', '', 'g')
  ];
  -- tokens: split the ORIGINAL at separators, digits-to-letters inside each word, and at camelCase
  tokens := array(
    -- words split at separators AND digits ("dick123" -> dick) ...
    select regexp_replace(translate(lower(w), '01345789', 'oieastbg'), '[^a-z]', '', 'g')
      from regexp_split_to_table(regexp_replace(coalesce(p_name, ''), '([a-z])([A-Z])', '\1 \2', 'g'), '[^A-Za-z]+') w
     where w <> ''
    union
    -- ... and split at separators only, with digits read as letters ("a55_hole" -> ass, hole)
    select regexp_replace(translate(lower(w), '01345789', 'oieastbg'), '[^a-z]', '', 'g')
      from regexp_split_to_table(regexp_replace(coalesce(p_name, ''), '([a-z])([A-Z])', '\1 \2', 'g'), '[^A-Za-z0-9]+') w
     where w <> ''
  );
  -- 'sub' terms are checked against the name with innocent look-alike words removed
  cleaned := forms;
  for a in select word from public.allowed_words loop
    cleaned := array(select replace(x, a.word, '') from unnest(cleaned) x);
  end loop;
  for r in select * from public.blocked_terms order by (reason = 'reserved') desc loop
    if r.mode = 'raw' then
      if position(r.term in lowered) > 0 then return r.reason; end if;
      continue;
    end if;
    foreach f in array (case when r.mode = 'sub' then cleaned else forms end) loop
      -- the shortened-letters comparison only applies when the name really contains a repeated letter ("fuuuck"),
      -- otherwise it would match innocent words ("nigger" shortens to "niger", a country)
      elongated := public.name_squash(f) <> f;
      if r.mode = 'sub' and (position(r.term in f) > 0 or (elongated and position(public.name_squash(r.term) in public.name_squash(f)) > 0)) then return r.reason; end if;
      if r.mode = 'exact' and (f = r.term or (elongated and public.name_squash(f) = public.name_squash(r.term))) then return r.reason; end if;
      if r.mode = 'prefix' and left(f, char_length(r.term)) = r.term then return r.reason; end if;
    end loop;
    if r.mode = 'token' then
      foreach t in array tokens loop
        if t = r.term or (public.name_squash(t) <> t and public.name_squash(t) = public.name_squash(r.term)) then return r.reason; end if;
      end loop;
    end if;
  end loop;
  return null;
end $$;

-- Is this username acceptable right now? Returns 'ok', 'invalid', 'taken', 'offensive' or 'reserved'. Safe to call from the sign-up form.
create or replace function public.username_status(p_name text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare problem text;
begin
  if p_name is null or p_name !~ '^[A-Za-z0-9_]{3,20}$' then return 'invalid'; end if;
  problem := public.username_problem(p_name);
  if problem is not null then return problem; end if;
  if exists (select 1 from public.profiles where lower(username) = lower(p_name) and id is distinct from auth.uid()) then return 'taken'; end if;
  return 'ok';
end $$;
grant execute on function public.username_status(text) to anon, authenticated;

-- Refuse bad names on every insert and rename, whatever the client does.
create or replace function public.guard_username() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.username = old.username then return new; end if;
  if public.username_problem(new.username) is not null then
    raise exception 'username_not_allowed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger profiles_username_guard before insert or update of username on public.profiles
  for each row execute function public.guard_username();

-- Profile bios: the long unambiguous terms only (a bio is free text, so short terms would block innocent sentences).
create or replace function public.guard_bio() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; letters text := public.name_letters(coalesce(new.bio, ''));
begin
  if new.bio is null or new.bio = '' or (tg_op = 'UPDATE' and new.bio = old.bio) then return new; end if;
  for r in select term from public.blocked_terms where mode = 'sub' and reason = 'offensive' loop
    if position(r.term in letters) > 0 then raise exception 'bio_not_allowed' using errcode = 'P0001'; end if;
  end loop;
  return new;
end $$;
create trigger profiles_bio_guard before insert or update of bio on public.profiles
  for each row execute function public.guard_bio();

-- Sign-up: a requested name that is not allowed falls back to a generated one (the form checks first, so this is a safety net).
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
     and public.username_problem(wanted) is null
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

revoke execute on function public.username_problem(text) from public, anon, authenticated;
revoke execute on function public.guard_username() from public, anon, authenticated;
revoke execute on function public.guard_bio() from public, anon, authenticated;
