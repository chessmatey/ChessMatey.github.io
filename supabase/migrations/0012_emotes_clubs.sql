-- 0012: preset emotes in online games, and clubs.
-- Emotes are a fixed list of friendly phrases (no free text, so nothing to moderate), sent through a function that checks
-- you are a player in the game, rate-limits you and respects blocks. Clubs are open groups with a member leaderboard.

-- ───────────────────────── emotes ─────────────────────────
create table public.game_emotes (
  id         bigint generated always as identity primary key,
  game_id    uuid not null references public.games(id) on delete cascade,
  sender_id  uuid not null references public.profiles(id) on delete cascade,
  emote      text not null check (emote in ('hello', 'good_luck', 'good_move', 'nice_try', 'oops', 'thanks', 'well_played', 'good_game')),
  created_at timestamptz not null default now()
);
create index game_emotes_game_idx on public.game_emotes (game_id, id);
create index game_emotes_sender_idx on public.game_emotes (sender_id, created_at desc);
alter table public.game_emotes enable row level security;

-- Whoever can see the game can see its emotes (players, and spectators of public games), except from someone they blocked.
create policy game_emotes_read on public.game_emotes for select using (
  exists (select 1 from public.games g where g.id = game_id)
  and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = sender_id)
);

create or replace function public.send_emote(p_game uuid, p_emote text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g public.games%rowtype; other uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  select * into g from public.games where id = p_game;
  if not found or (g.white_id is distinct from me and g.black_id is distinct from me) then
    raise exception 'You are not a player in this game' using errcode = 'P0001';
  end if;
  if g.status = 'finished' and g.ended_at < now() - interval '10 minutes' then
    raise exception 'This game ended a while ago' using errcode = 'P0001';
  end if;
  if g.status = 'waiting' then raise exception 'The game has not started' using errcode = 'P0001'; end if;
  other := case when g.white_id = me then g.black_id else g.white_id end;
  if other is not null and exists (select 1 from public.blocks where (blocker_id = other and blocked_id = me) or (blocker_id = me and blocked_id = other)) then
    raise exception 'Cannot send this' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.game_emotes where sender_id = me and created_at > now() - interval '2 seconds') then
    raise exception 'Slow down' using errcode = 'P0001';
  end if;
  if (select count(*) from public.game_emotes where sender_id = me and game_id = p_game) >= 30 then
    raise exception 'Emote limit reached for this game' using errcode = 'P0001';
  end if;
  insert into public.game_emotes (game_id, sender_id, emote) values (p_game, me, p_emote);
end $$;
revoke all on function public.send_emote(uuid, text) from public, anon;
grant execute on function public.send_emote(uuid, text) to authenticated;

alter publication supabase_realtime add table public.game_emotes;

-- ───────────────────────── clubs ─────────────────────────
create table public.clubs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 3 and 30 and name ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]*[A-Za-z0-9]$'),
  description text not null default '' check (char_length(description) <= 280),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create unique index clubs_name_lower_idx on public.clubs (lower(name));
create index clubs_owner_idx on public.clubs (owner_id);

create table public.club_members (
  club_id   uuid not null references public.clubs(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index club_members_user_idx on public.club_members (user_id);

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
create policy clubs_read on public.clubs for select using (true);
create policy club_members_read on public.club_members for select using (true);
-- no insert/update/delete policies: every change goes through the functions below

create or replace function public.create_club(p_name text, p_description text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); nm text := btrim(coalesce(p_name, '')); ds text := btrim(coalesce(p_description, '')); cid uuid; r record;
        letters text := public.name_letters(btrim(coalesce(p_description, '')));
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if char_length(nm) < 3 or char_length(nm) > 30 or nm !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]*[A-Za-z0-9]$' then
    raise exception 'Club names use 3 to 30 letters, numbers, spaces, dots, dashes or underscores' using errcode = 'P0001';
  end if;
  if public.username_problem(nm) is not null then raise exception 'club_name_not_allowed' using errcode = 'P0001'; end if;
  if char_length(ds) > 280 then raise exception 'The description is limited to 280 characters' using errcode = 'P0001'; end if;
  if ds <> '' then
    for r in select term from public.blocked_terms where mode = 'sub' and reason = 'offensive' loop
      if position(r.term in letters) > 0 then raise exception 'club_description_not_allowed' using errcode = 'P0001'; end if;
    end loop;
  end if;
  if (select count(*) from public.clubs where owner_id = me) >= 3 then raise exception 'You can run up to 3 clubs' using errcode = 'P0001'; end if;
  if (select count(*) from public.club_members where user_id = me) >= 10 then raise exception 'You can be in up to 10 clubs' using errcode = 'P0001'; end if;
  if exists (select 1 from public.clubs where lower(name) = lower(nm)) then raise exception 'A club with that name already exists' using errcode = 'P0001'; end if;
  insert into public.clubs (name, description, owner_id) values (nm, ds, me) returning id into cid;
  insert into public.club_members (club_id, user_id) values (cid, me);
  return cid;
end $$;

create or replace function public.join_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.clubs where id = p_club) then raise exception 'That club does not exist' using errcode = 'P0001'; end if;
  if exists (select 1 from public.club_members where club_id = p_club and user_id = me) then return; end if;
  if (select count(*) from public.club_members where user_id = me) >= 10 then raise exception 'You can be in up to 10 clubs' using errcode = 'P0001'; end if;
  if (select count(*) from public.club_members where club_id = p_club) >= 200 then raise exception 'This club is full' using errcode = 'P0001'; end if;
  insert into public.club_members (club_id, user_id) values (p_club, me);
end $$;

create or replace function public.leave_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if exists (select 1 from public.clubs where id = p_club and owner_id = me) then
    raise exception 'The owner cannot leave: delete the club instead' using errcode = 'P0001';
  end if;
  delete from public.club_members where club_id = p_club and user_id = me;
end $$;

create or replace function public.remove_club_member(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.clubs where id = p_club and owner_id = me) and not public.is_admin(me) then
    raise exception 'Only the club owner can remove members' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.clubs where id = p_club and owner_id = p_user) then
    raise exception 'The owner cannot be removed' using errcode = 'P0001';
  end if;
  delete from public.club_members where club_id = p_club and user_id = p_user;
end $$;

create or replace function public.delete_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.clubs where id = p_club and owner_id = me) and not public.is_admin(me) then
    raise exception 'Only the club owner can delete it' using errcode = 'P0001';
  end if;
  delete from public.clubs where id = p_club;
end $$;

-- Members ranked by their rapid rating (an honest, single scale; unrated members show the starting value with 0 games).
create or replace function public.club_standings(p_club uuid)
returns table (user_id uuid, username text, rating double precision, games integer, is_owner boolean, joined_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select m.user_id, p.username, coalesce(r.rating, 1500)::double precision, coalesce(r.games, 0), (c.owner_id = m.user_id), m.joined_at
    from public.club_members m
    join public.clubs c on c.id = m.club_id
    join public.profiles p on p.id = m.user_id
    left join public.ratings r on r.user_id = m.user_id and r.kind = 'rapid'
   where m.club_id = p_club
   order by coalesce(r.rating, 1500) desc, m.joined_at
$$;

revoke all on function public.create_club(text, text), public.join_club(uuid), public.leave_club(uuid),
  public.remove_club_member(uuid, uuid), public.delete_club(uuid), public.club_standings(uuid) from public, anon;
grant execute on function public.create_club(text, text), public.join_club(uuid), public.leave_club(uuid),
  public.remove_club_member(uuid, uuid), public.delete_club(uuid), public.club_standings(uuid) to authenticated;
