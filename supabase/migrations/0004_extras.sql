-- Extras: validated privacy/notification settings, suspensions and moderation, daily missions,
-- bookmarks and archive search, statistics, practice-your-mistakes, knockout tournaments,
-- and asynchronous puzzle battles.
--
-- Every new table starts with all browser privileges revoked and only what is needed is granted
-- back. Every new function is revoked from public/anon and granted explicitly.

-- ───────────────────────── notification kinds ─────────────────────────
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('friend_request','friend_accepted','game_invite','message','achievement','system','tournament','battle'));

-- ───────────────────────── settings validation ─────────────────────────
-- The settings JSON is private to its owner but it drives behaviour for other people (who may
-- challenge or message them), so its shape is checked rather than trusted.
create or replace function public.validate_user_settings() returns trigger
language plpgsql set search_path = public as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(new.settings) <> 'object' or octet_length(new.settings::text) > 2000 then
    raise exception 'invalid_settings' using errcode = 'P0001';
  end if;
  for k, v in select * from jsonb_each(new.settings) loop
    if k = 'language' then
      if v #>> '{}' not in ('en', 'es', 'fr', 'de') or jsonb_typeof(v) <> 'string' then
        raise exception 'invalid_settings: language' using errcode = 'P0001';
      end if;
    elsif k = 'allow_challenges' then
      if jsonb_typeof(v) <> 'string' or v #>> '{}' not in ('everyone', 'friends', 'none') then
        raise exception 'invalid_settings: allow_challenges' using errcode = 'P0001';
      end if;
    elsif k = 'allow_messages' then
      if jsonb_typeof(v) <> 'string' or v #>> '{}' not in ('friends', 'none') then
        raise exception 'invalid_settings: allow_messages' using errcode = 'P0001';
      end if;
    elsif k in ('show_online', 'show_stats', 'notify_friend_requests', 'notify_challenges',
                'notify_messages', 'notify_achievements') then
      if jsonb_typeof(v) <> 'boolean' then
        raise exception 'invalid_settings: %', k using errcode = 'P0001';
      end if;
    else
      raise exception 'invalid_settings: unknown key %', k using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
create trigger user_settings_validate before insert or update on public.user_settings
  for each row execute function public.validate_user_settings();
revoke execute on function public.validate_user_settings() from public, anon, authenticated;

create or replace function public.setting_of(p_user uuid, p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select settings -> p_key from public.user_settings where user_id = p_user
$$;
revoke execute on function public.setting_of(uuid, text) from public, anon, authenticated;

-- Notification preferences: a muted kind is simply not stored.
create or replace function public.respect_notification_prefs() returns trigger
language plpgsql security definer set search_path = public as $$
declare key text;
begin
  key := case new.kind
    when 'friend_request' then 'notify_friend_requests'
    when 'friend_accepted' then 'notify_friend_requests'
    when 'game_invite' then 'notify_challenges'
    when 'message' then 'notify_messages'
    when 'achievement' then 'notify_achievements'
    else null end;
  if key is not null and public.setting_of(new.user_id, key) = 'false'::jsonb then
    return null;
  end if;
  return new;
end $$;
create trigger notifications_prefs before insert on public.notifications
  for each row execute function public.respect_notification_prefs();
revoke execute on function public.respect_notification_prefs() from public, anon, authenticated;

-- Who may challenge me: everyone, friends only, or nobody. (challenge_user sets challenged_id after creating the game.)
create or replace function public.respect_challenge_prefs() returns trigger
language plpgsql security definer set search_path = public as $$
declare pref text;
begin
  if new.challenged_id is not null and new.challenged_id is distinct from old.challenged_id then
    pref := coalesce(public.setting_of(new.challenged_id, 'allow_challenges') #>> '{}', 'everyone');
    if pref = 'none' then
      raise exception 'recipient_not_accepting_challenges' using errcode = 'P0001';
    elsif pref = 'friends' and not public.are_friends(new.created_by, new.challenged_id) then
      raise exception 'recipient_accepts_friends_only' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger games_challenge_prefs before update of challenged_id on public.games
  for each row execute function public.respect_challenge_prefs();
revoke execute on function public.respect_challenge_prefs() from public, anon, authenticated;

create or replace function public.respect_message_prefs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.setting_of(new.recipient_id, 'allow_messages') #>> '{}', 'friends') = 'none' then
    raise exception 'recipient_not_accepting_messages' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_prefs before insert on public.messages
  for each row execute function public.respect_message_prefs();
revoke execute on function public.respect_message_prefs() from public, anon, authenticated;

-- "Show when I'm online" off: the heartbeat stops recording presence.
create or replace function public.touch_presence() returns void
language sql security definer set search_path = public as $$
  update public.profiles
     set last_seen_at = case when public.setting_of(id, 'show_online') = 'false'::jsonb then null else now() end
   where id = auth.uid();
$$;
revoke all on function public.touch_presence() from public, anon;
grant execute on function public.touch_presence() to authenticated;

-- ───────────────────────── moderation ─────────────────────────
-- Admins are listed in a table the browser cannot read or write. Add one from the SQL editor:
--   insert into public.admins (user_id) values ('<user uuid>');
create table public.admins (user_id uuid primary key references public.profiles(id) on delete cascade);
create table public.suspensions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  until   timestamptz not null,
  reason  text not null,
  by_admin uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.mod_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target uuid,
  detail text,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
alter table public.suspensions enable row level security;
alter table public.mod_actions enable row level security;
revoke all on public.admins, public.suspensions, public.mod_actions from anon, authenticated;

alter table public.reports
  add column resolved_by uuid references public.profiles(id) on delete set null,
  add column resolved_at timestamptz,
  add column resolution text;

create or replace function public.is_admin(p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = p_user)
$$;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_admin(auth.uid()) then
    raise exception 'not_authorised' using errcode = 'P0001';
  end if;
end $$;
revoke execute on function public.assert_admin() from public, anon, authenticated;

create or replace function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.suspensions where user_id = p_user and until > now())
$$;
revoke execute on function public.is_suspended(uuid) from public, anon, authenticated;

create or replace function public.block_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  uid := (to_jsonb(new) ->> case tg_table_name when 'games' then 'created_by' when 'messages' then 'sender_id' else 'user_id' end)::uuid;
  if uid is not null and public.is_suspended(uid) then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger games_suspended before insert on public.games for each row execute function public.block_suspended();
create trigger messages_suspended before insert on public.messages for each row execute function public.block_suspended();
create trigger seeks_suspended before insert on public.seeks for each row execute function public.block_suspended();
revoke execute on function public.block_suspended() from public, anon, authenticated;

-- Joining a waiting game is an UPDATE, so check there too.
create or replace function public.block_suspended_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'waiting' and new.status = 'active'
     and (public.is_suspended(new.white_id) or public.is_suspended(new.black_id)) then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger games_suspended_join before update of status on public.games
  for each row execute function public.block_suspended_join();
revoke execute on function public.block_suspended_join() from public, anon, authenticated;

create or replace function public.mod_list_reports(p_resolved boolean default false, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select r.id, r.reason, r.game_id, r.created_at, r.resolved, r.resolution,
           rep.username as reporter, tgt.username as reported, r.reported_id,
           (select count(*) from reports o where o.reported_id = r.reported_id) as reports_against,
           public.is_suspended(r.reported_id) as suspended
      from reports r
      join profiles rep on rep.id = r.reporter_id
      join profiles tgt on tgt.id = r.reported_id
     where r.resolved = p_resolved
     order by r.created_at desc
     limit least(greatest(p_limit, 1), 200)) x), '[]'::jsonb);
end $$;

create or replace function public.mod_resolve_report(p_report uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update reports set resolved = true, resolved_by = auth.uid(), resolved_at = now(),
         resolution = left(coalesce(p_note, ''), 500)
   where id = p_report and not resolved;
  if not found then raise exception 'report_not_found' using errcode = 'P0001'; end if;
  insert into mod_actions (admin_id, action, target, detail) values (auth.uid(), 'resolve_report', p_report, left(p_note, 500));
end $$;

create or replace function public.mod_suspend(p_user uuid, p_hours int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  if p_user = auth.uid() or public.is_admin(p_user) then raise exception 'cannot_suspend_admin' using errcode = 'P0001'; end if;
  if p_hours is null or p_hours not between 1 and 8760 then raise exception 'invalid_duration' using errcode = 'P0001'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  insert into suspensions (user_id, until, reason, by_admin)
  values (p_user, now() + make_interval(hours => p_hours), left(trim(p_reason), 500), auth.uid())
  on conflict (user_id) do update set until = excluded.until, reason = excluded.reason, by_admin = excluded.by_admin, created_at = now();
  insert into mod_actions (admin_id, action, target, detail) values (auth.uid(), 'suspend', p_user, p_hours || 'h: ' || left(p_reason, 400));
end $$;

create or replace function public.mod_unsuspend(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  delete from suspensions where user_id = p_user;
  insert into mod_actions (admin_id, action, target) values (auth.uid(), 'unsuspend', p_user);
end $$;

create or replace function public.mod_recent_actions(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select a.id, a.action, a.detail, a.created_at, adm.username as admin, tgt.username as target_name
      from mod_actions a
      left join profiles adm on adm.id = a.admin_id
      left join profiles tgt on tgt.id = a.target
     order by a.id desc limit least(greatest(p_limit, 1), 100)) x), '[]'::jsonb);
end $$;

revoke all on function public.mod_list_reports(boolean, int), public.mod_resolve_report(uuid, text),
  public.mod_suspend(uuid, int, text), public.mod_unsuspend(uuid), public.mod_recent_actions(int) from public, anon;
grant execute on function public.mod_list_reports(boolean, int), public.mod_resolve_report(uuid, text),
  public.mod_suspend(uuid, int, text), public.mod_unsuspend(uuid), public.mod_recent_actions(int) to authenticated;

-- ───────────────────────── daily missions ─────────────────────────
-- Progress is computed from real activity (finished games, solved puzzles) for the current UTC day,
-- never counted separately, so it cannot drift. Claiming grants XP once per mission per day.
create table public.mission_claims (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  mission_id text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, day, mission_id)
);
alter table public.mission_claims enable row level security;
revoke all on public.mission_claims from anon, authenticated;
grant select on public.mission_claims to authenticated;
create policy mission_claims_read on public.mission_claims for select using (user_id = auth.uid());

create or replace function public.mission_progress(p_user uuid) returns table (id text, title text, goal int, xp int, progress int, available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  today date := (now() at time zone 'utc')::date;
  played int; won int; solved int; daily_id text; daily_done int;
begin
  select count(*) into played from games g
   where g.status = 'finished' and g.ply >= 4 and g.ended_at >= day_start and p_user in (g.white_id, g.black_id);
  select count(*) into won from games g
   where g.status = 'finished' and g.ply >= 4 and g.ended_at >= day_start
     and ((g.white_id = p_user and g.result = 'white') or (g.black_id = p_user and g.result = 'black'));
  select count(*) into solved from puzzle_progress pp where pp.user_id = p_user and pp.solved and pp.solved_at >= day_start;
  select dp.puzzle_id into daily_id from daily_puzzles dp where dp.day = today;
  select count(*) into daily_done from puzzle_progress pp
   where pp.user_id = p_user and pp.puzzle_id = daily_id and pp.solved and pp.solved_at >= day_start;
  return query values
    ('play_2'::text,       'Play 2 games'::text,          2, 20, least(played, 2), true),
    ('win_1'::text,        'Win a game'::text,            1, 25, least(won, 1),    true),
    ('puzzles_3'::text,    'Solve 3 puzzles'::text,       3, 30, least(solved, 3), true),
    ('daily_puzzle'::text, 'Solve the daily puzzle'::text, 1, 25, least(daily_done, 1), daily_id is not null);
end $$;
revoke execute on function public.mission_progress(uuid) from public, anon, authenticated;

create or replace function public.my_missions() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today date := (now() at time zone 'utc')::date;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform public.daily_puzzle();   -- make sure today's daily puzzle exists (if any puzzles are imported)
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'title', m.title, 'goal', m.goal, 'xp', m.xp, 'progress', m.progress,
      'available', m.available, 'complete', m.available and m.progress >= m.goal,
      'claimed', exists (select 1 from mission_claims c where c.user_id = me and c.day = today and c.mission_id = m.id))
    order by m.xp, m.id)
    from public.mission_progress(me) m), '[]'::jsonb);
end $$;

create or replace function public.claim_mission(p_mission text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today date := (now() at time zone 'utc')::date; m record;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into m from public.mission_progress(me) x where x.id = p_mission;
  if not found then raise exception 'unknown_mission' using errcode = 'P0001'; end if;
  if not m.available or m.progress < m.goal then raise exception 'mission_not_complete' using errcode = 'P0001'; end if;
  insert into mission_claims (user_id, day, mission_id) values (me, today, p_mission)
  on conflict do nothing;
  if not found then raise exception 'already_claimed' using errcode = 'P0001'; end if;
  perform public.grant_activity(me, m.xp);
  update profiles set level = 1 + floor(sqrt(xp / 50.0))::int where id = me;
  return jsonb_build_object('xp', m.xp);
end $$;
revoke all on function public.my_missions(), public.claim_mission(text) from public, anon;
grant execute on function public.my_missions(), public.claim_mission(text) to authenticated;

-- ───────────────────────── bookmarks and archive ─────────────────────────
create table public.game_bookmarks (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  game_id    uuid not null references public.games(id) on delete cascade,
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
alter table public.game_bookmarks enable row level security;
revoke all on public.game_bookmarks from anon, authenticated;
grant select, insert, delete on public.game_bookmarks to authenticated;
grant update (note) on public.game_bookmarks to authenticated;
create policy bookmarks_owner_read on public.game_bookmarks for select using (user_id = auth.uid());
create policy bookmarks_owner_insert on public.game_bookmarks for insert with check (
  user_id = auth.uid()
  and exists (select 1 from public.games g where g.id = game_id and g.status = 'finished')  -- RLS limits this to games the user can see
);
create policy bookmarks_owner_update on public.game_bookmarks for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy bookmarks_owner_delete on public.game_bookmarks for delete using (user_id = auth.uid());

create or replace function public.limit_bookmarks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from game_bookmarks where user_id = new.user_id) >= 500 then
    raise exception 'too_many_bookmarks' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger bookmarks_limit before insert on public.game_bookmarks for each row execute function public.limit_bookmarks();
revoke execute on function public.limit_bookmarks() from public, anon, authenticated;

-- Search the caller's own finished games. SECURITY INVOKER: row-level security still applies.
create or replace function public.search_my_games(
  p_outcome text default null, p_color text default null, p_kind public.rating_kind default null,
  p_opponent text default null, p_bookmarked boolean default false,
  p_from date default null, p_to date default null, p_limit int default 25, p_offset int default 0
) returns jsonb language plpgsql stable set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if p_outcome is not null and p_outcome not in ('win', 'loss', 'draw') then raise exception 'invalid_filter' using errcode = 'P0001'; end if;
  if p_color is not null and p_color not in ('white', 'black') then raise exception 'invalid_filter' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.ended_at desc) from (
    select g.id, g.ended_at, g.time_kind, g.base_seconds, g.increment_seconds, g.rated, g.ply,
           g.result, g.end_reason,
           case when g.white_id = me then 'white' else 'black' end as my_color,
           case when g.result = 'draw' then 'draw'
                when (g.white_id = me and g.result = 'white') or (g.black_id = me and g.result = 'black') then 'win'
                else 'loss' end as outcome,
           opp.username as opponent, opp.id as opponent_id,
           (b.game_id is not null) as bookmarked, b.note
      from games g
      left join profiles opp on opp.id = case when g.white_id = me then g.black_id else g.white_id end
      left join game_bookmarks b on b.game_id = g.id and b.user_id = me
     where g.status = 'finished' and me in (g.white_id, g.black_id)
       and (p_color is null or (p_color = 'white' and g.white_id = me) or (p_color = 'black' and g.black_id = me))
       and (p_kind is null or g.time_kind = p_kind)
       and (p_from is null or g.ended_at >= p_from)
       and (p_to is null or g.ended_at < p_to + 1)
       and (p_opponent is null or p_opponent = '' or position(lower(p_opponent) in lower(coalesce(opp.username, ''))) > 0)
       and (not coalesce(p_bookmarked, false) or b.game_id is not null)
       and (p_outcome is null or p_outcome = case when g.result = 'draw' then 'draw'
                when (g.white_id = me and g.result = 'white') or (g.black_id = me and g.result = 'black') then 'win'
                else 'loss' end)
     order by g.ended_at desc
     limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x), '[]'::jsonb);
end $$;
revoke all on function public.search_my_games(text, text, public.rating_kind, text, boolean, date, date, int, int) from public, anon;
grant execute on function public.search_my_games(text, text, public.rating_kind, text, boolean, date, date, int, int) to authenticated;

-- ───────────────────────── statistics ─────────────────────────
create or replace function public.player_stats(p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target uuid := coalesce(p_user, auth.uid());
  res jsonb;
begin
  if target is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if target <> me and coalesce(public.setting_of(target, 'show_stats'), 'true'::jsonb) = 'false'::jsonb then
    return jsonb_build_object('hidden', true);
  end if;
  with mine as (
    select g.*, (g.white_id = target) as is_white,
           case when g.result = 'draw' then 'draw'
                when (g.white_id = target and g.result = 'white') or (g.black_id = target and g.result = 'black') then 'win'
                else 'loss' end as outcome
      from games g
     where g.status = 'finished' and g.ply >= 2 and target in (g.white_id, g.black_id)
  ), streaks as (
    select coalesce(max(c), 0) as best from (
      select count(*) as c from (
        select outcome,
               row_number() over (order by ended_at, id) - row_number() over (partition by outcome order by ended_at, id) as grp
          from mine) s
      where outcome = 'win' group by grp) t
  )
  select jsonb_build_object(
    'games',   (select count(*) from mine),
    'wins',    (select count(*) from mine where outcome = 'win'),
    'losses',  (select count(*) from mine where outcome = 'loss'),
    'draws',   (select count(*) from mine where outcome = 'draw'),
    'as_white', (select jsonb_build_object('games', count(*), 'wins', count(*) filter (where outcome = 'win'),
                   'draws', count(*) filter (where outcome = 'draw')) from mine where is_white),
    'as_black', (select jsonb_build_object('games', count(*), 'wins', count(*) filter (where outcome = 'win'),
                   'draws', count(*) filter (where outcome = 'draw')) from mine where not is_white),
    'avg_moves', (select round(avg(ply) / 2.0, 1) from mine),
    'best_win_streak', (select best from streaks),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', k, 'games', n, 'wins', w, 'draws', d, 'losses', n - w - d) order by k)
                 from (select time_kind::text as k, count(*) as n, count(*) filter (where outcome = 'win') as w,
                              count(*) filter (where outcome = 'draw') as d from mine group by time_kind) z), '[]'::jsonb),
    'win_reasons', coalesce((select jsonb_object_agg(r, n) from (
                    select end_reason::text as r, count(*) as n from mine where outcome = 'win' group by end_reason) q), '{}'::jsonb),
    'loss_reasons', coalesce((select jsonb_object_agg(r, n) from (
                    select end_reason::text as r, count(*) as n from mine where outcome = 'loss' group by end_reason) q), '{}'::jsonb),
    'puzzles_attempted', (select count(*) from puzzle_progress where user_id = target),
    'puzzles_solved', (select count(*) from puzzle_progress where user_id = target and solved)
  ) into res;
  return res;
end $$;
revoke all on function public.player_stats(uuid) from public;
grant execute on function public.player_stats(uuid) to anon, authenticated;

-- ───────────────────────── practice your mistakes ─────────────────────────
-- Saved from the browser's own Stockfish analysis. This is private study data with no effect on
-- ratings or XP, so the owner may write it (and cannot farm anything from it).
create table public.practice_mistakes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  game_id    uuid not null references public.games(id) on delete cascade,
  ply        integer not null check (ply >= 1),
  fen        text not null check (char_length(fen) between 15 and 100),
  played_uci text not null check (played_uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  best_uci   text not null check (best_uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  best_san   text not null check (char_length(best_san) between 2 and 10),
  loss_cp    integer not null check (loss_cp between 0 and 10000),
  kind       text not null check (kind in ('mistake', 'blunder', 'missed_win')),
  attempts   integer not null default 0 check (attempts >= 0),
  solved_at  timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, game_id, ply)
);
create index practice_mistakes_user_idx on public.practice_mistakes (user_id, solved_at nulls first, created_at desc);
alter table public.practice_mistakes enable row level security;
revoke all on public.practice_mistakes from anon, authenticated;
grant select, insert, delete on public.practice_mistakes to authenticated;
grant update (attempts, solved_at) on public.practice_mistakes to authenticated;
create policy pm_read on public.practice_mistakes for select using (user_id = auth.uid());
create policy pm_insert on public.practice_mistakes for insert with check (
  user_id = auth.uid()
  and exists (select 1 from public.games g where g.id = game_id and auth.uid() in (g.white_id, g.black_id))
);
create policy pm_update on public.practice_mistakes for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pm_delete on public.practice_mistakes for delete using (user_id = auth.uid());

create or replace function public.limit_practice_mistakes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from practice_mistakes where user_id = new.user_id) >= 300 then
    raise exception 'too_many_saved_mistakes' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger pm_limit before insert on public.practice_mistakes for each row execute function public.limit_practice_mistakes();
revoke execute on function public.limit_practice_mistakes() from public, anon, authenticated;

-- ───────────────────────── tournaments (single elimination) ─────────────────────────
-- Players join an open tournament; the creator starts it. Round-1 is seeded by rating in the
-- tournament's time control (standard bracket, byes for the top seeds). Each match is a real,
-- unrated game created by the server. A drawn or aborted game is replayed once with colours
-- swapped; if that also fails to produce a winner, the higher seed advances.
alter table public.games add column tournament_id uuid;

create table public.tournaments (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 3 and 40),
  created_by   uuid references public.profiles(id) on delete set null,
  base_seconds integer not null check (base_seconds between 10 and 10800),
  increment_seconds integer not null default 0 check (increment_seconds between 0 and 180),
  time_kind    public.rating_kind not null,
  max_players  integer not null check (max_players in (4, 8, 16)),
  status       text not null default 'open' check (status in ('open', 'active', 'finished', 'cancelled')),
  rounds       integer,
  winner_id    uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  ended_at     timestamptz
);
alter table public.games add constraint games_tournament_fk foreign key (tournament_id) references public.tournaments(id) on delete set null;
create index games_tournament_idx on public.games (tournament_id) where tournament_id is not null;

create table public.tournament_players (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  seed          integer,
  joined_at     timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create table public.tournament_matches (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round   integer not null,
  slot    integer not null,
  p1      uuid references public.profiles(id) on delete set null,
  p2      uuid references public.profiles(id) on delete set null,
  game_id uuid references public.games(id) on delete set null,
  winner_id uuid references public.profiles(id) on delete set null,
  decided boolean not null default false,
  replays integer not null default 0,
  primary key (tournament_id, round, slot)
);
create index tournament_matches_game_idx on public.tournament_matches (game_id);

alter table public.tournaments enable row level security;
alter table public.tournament_players enable row level security;
alter table public.tournament_matches enable row level security;
revoke all on public.tournaments, public.tournament_players, public.tournament_matches from anon, authenticated;
grant select on public.tournaments, public.tournament_players, public.tournament_matches to anon, authenticated;
create policy tournaments_read on public.tournaments for select using (true);
create policy tournament_players_read on public.tournament_players for select using (true);
create policy tournament_matches_read on public.tournament_matches for select using (true);
alter publication supabase_realtime add table public.tournament_matches;

-- Create (or replay) the game for a ready match.
create or replace function public.t_make_game(p_t uuid, p_round int, p_slot int) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tournaments; m public.tournament_matches; w uuid; b uuid; gid uuid;
begin
  select * into t from tournaments where id = p_t;
  select * into m from tournament_matches where tournament_id = p_t and round = p_round and slot = p_slot for update;
  if m.decided or m.p1 is null or m.p2 is null then return; end if;
  if m.game_id is not null and exists (select 1 from games where id = m.game_id and status in ('active', 'waiting')) then return; end if;
  if m.replays % 2 = 0 then w := m.p1; b := m.p2; else w := m.p2; b := m.p1; end if;
  insert into games (white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, is_public,
                     white_ms, black_ms, created_by, started_at, white_seen_at, black_seen_at, tournament_id)
  values (w, b, 'active', t.time_kind, t.base_seconds, t.increment_seconds, false, true,
          t.base_seconds * 1000, t.base_seconds * 1000, null, now(), now(), now(), p_t)
  returning id into gid;
  update tournament_matches set game_id = gid where tournament_id = p_t and round = p_round and slot = p_slot;
  insert into notifications (user_id, kind, payload)
  select u, 'tournament', jsonb_build_object('tournament_id', p_t, 'name', t.name, 'game_id', gid, 'round', p_round)
    from unnest(array[w, b]) u;
end $$;
revoke execute on function public.t_make_game(uuid, int, int) from public, anon, authenticated;

create or replace function public.t_set_winner(p_t uuid, p_round int, p_slot int, p_winner uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tournaments;
begin
  update tournament_matches set winner_id = p_winner, decided = true
   where tournament_id = p_t and round = p_round and slot = p_slot and not decided;
  if not found then return; end if;
  select * into t from tournaments where id = p_t;
  if p_round >= t.rounds then
    update tournaments set status = 'finished', winner_id = p_winner, ended_at = now() where id = p_t;
    insert into notifications (user_id, kind, payload)
    select tp.user_id, 'tournament', jsonb_build_object('tournament_id', p_t, 'name', t.name, 'finished', true, 'winner_id', p_winner)
      from tournament_players tp where tp.tournament_id = p_t;
  else
    if p_slot % 2 = 0 then
      update tournament_matches set p1 = p_winner where tournament_id = p_t and round = p_round + 1 and slot = p_slot / 2;
    else
      update tournament_matches set p2 = p_winner where tournament_id = p_t and round = p_round + 1 and slot = p_slot / 2;
    end if;
    perform public.t_make_game(p_t, p_round + 1, p_slot / 2);
  end if;
end $$;
revoke execute on function public.t_set_winner(uuid, int, int, uuid) from public, anon, authenticated;

create or replace function public.create_tournament(p_name text, p_base int, p_inc int, p_max int) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if public.is_suspended(me) then raise exception 'account_suspended' using errcode = 'P0001'; end if;
  perform public.assert_time_control(p_base, p_inc);
  if p_name is null or char_length(trim(p_name)) not between 3 and 40 then raise exception 'invalid_name' using errcode = 'P0001'; end if;
  if p_max not in (4, 8, 16) then raise exception 'invalid_size' using errcode = 'P0001'; end if;
  if (select count(*) from tournaments where created_by = me and status in ('open', 'active')) >= 2 then
    raise exception 'too_many_tournaments' using errcode = 'P0001';
  end if;
  insert into tournaments (name, created_by, base_seconds, increment_seconds, time_kind, max_players)
  values (trim(p_name), me, p_base, p_inc, public.kind_for(p_base, p_inc), p_max) returning id into tid;
  insert into tournament_players (tournament_id, user_id) values (tid, me);
  return tid;
end $$;

create or replace function public.join_tournament(p_t uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t public.tournaments;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if public.is_suspended(me) then raise exception 'account_suspended' using errcode = 'P0001'; end if;
  select * into t from tournaments where id = p_t for update;
  if not found then raise exception 'tournament_not_found' using errcode = 'P0001'; end if;
  if t.status <> 'open' then raise exception 'tournament_not_open' using errcode = 'P0001'; end if;
  if exists (select 1 from tournament_players where tournament_id = p_t and user_id = me) then
    raise exception 'already_joined' using errcode = 'P0001';
  end if;
  if (select count(*) from tournament_players where tournament_id = p_t) >= t.max_players then
    raise exception 'tournament_full' using errcode = 'P0001';
  end if;
  insert into tournament_players (tournament_id, user_id) values (p_t, me);
end $$;

create or replace function public.leave_tournament(p_t uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t public.tournaments;
begin
  select * into t from tournaments where id = p_t for update;
  if not found or t.status <> 'open' then raise exception 'tournament_not_open' using errcode = 'P0001'; end if;
  if t.created_by = me then raise exception 'creator_cannot_leave' using errcode = 'P0001'; end if;
  delete from tournament_players where tournament_id = p_t and user_id = me;
end $$;

create or replace function public.cancel_tournament(p_t uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update tournaments set status = 'cancelled', ended_at = now()
   where id = p_t and created_by = auth.uid() and status = 'open';
  if not found then raise exception 'tournament_not_found' using errcode = 'P0001'; end if;
end $$;

create or replace function public.start_tournament(p_t uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); t public.tournaments; n int; size int; n_rounds int;
  ord int[] := array[1]; nxt int[]; x int; i int; rn int; sl int; pa uuid; pb uuid;
  seeded uuid[];
begin
  select * into t from tournaments where id = p_t for update;
  if not found or t.created_by is distinct from me then raise exception 'tournament_not_found' using errcode = 'P0001'; end if;
  if t.status <> 'open' then raise exception 'tournament_not_open' using errcode = 'P0001'; end if;
  select count(*) into n from tournament_players where tournament_id = p_t;
  if n < 2 then raise exception 'need_two_players' using errcode = 'P0001'; end if;

  size := 2; n_rounds := 1;
  while size < n loop size := size * 2; n_rounds := n_rounds + 1; end loop;

  -- seeds: highest rating first, ties by join time
  select array_agg(tp.user_id order by rt.rating desc, tp.joined_at, tp.user_id) into seeded
    from tournament_players tp
    join ratings rt on rt.user_id = tp.user_id and rt.kind = t.time_kind
   where tp.tournament_id = p_t;
  for i in 1..n loop
    update tournament_players set seed = i where tournament_id = p_t and user_id = seeded[i];
  end loop;

  -- standard bracket order: 1 v size, 2 v size-1 ... arranged so top seeds meet late
  while array_length(ord, 1) < size loop
    nxt := '{}';
    foreach x in array ord loop
      nxt := nxt || x || (2 * array_length(ord, 1) + 1 - x);
    end loop;
    ord := nxt;
  end loop;

  for rn in 1..n_rounds loop
    for sl in 0..(size / (2 ^ rn)::int) - 1 loop
      if rn = 1 then
        pa := case when ord[2 * sl + 1] <= n then seeded[ord[2 * sl + 1]] end;
        pb := case when ord[2 * sl + 2] <= n then seeded[ord[2 * sl + 2]] end;
        insert into tournament_matches (tournament_id, round, slot, p1, p2) values (p_t, rn, sl, pa, pb);
      else
        insert into tournament_matches (tournament_id, round, slot) values (p_t, rn, sl);
      end if;
    end loop;
  end loop;

  update tournaments set status = 'active', started_at = now(), rounds = n_rounds where id = p_t;

  for sl in 0..(size / 2) - 1 loop
    select p1, p2 into pa, pb from tournament_matches where tournament_id = p_t and round = 1 and slot = sl;
    if pb is null then
      perform public.t_set_winner(p_t, 1, sl, pa);      -- bye
    else
      perform public.t_make_game(p_t, 1, sl);
    end if;
  end loop;
end $$;

-- Called whenever a tournament game ends.
create or replace function public.t_game_done() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.tournament_matches; w uuid; sa int; sb int;
begin
  if new.tournament_id is null or old.status <> 'active' or new.status not in ('finished', 'aborted') then return new; end if;
  select * into m from tournament_matches where tournament_id = new.tournament_id and game_id = new.id and not decided for update;
  if not found then return new; end if;

  if new.status = 'finished' and new.result in ('white', 'black') then
    w := case when new.result = 'white' then new.white_id else new.black_id end;
    if w is null then w := coalesce(m.p1, m.p2); end if;     -- the winner's account was deleted: the other player advances
    perform public.t_set_winner(new.tournament_id, m.round, m.slot, w);
  elsif m.p1 is null or m.p2 is null then
    perform public.t_set_winner(new.tournament_id, m.round, m.slot, coalesce(m.p1, m.p2));
  elsif m.replays = 0 then
    update tournament_matches set replays = 1 where tournament_id = new.tournament_id and round = m.round and slot = m.slot;
    perform public.t_make_game(new.tournament_id, m.round, m.slot);
  else
    select seed into sa from tournament_players where tournament_id = new.tournament_id and user_id = m.p1;
    select seed into sb from tournament_players where tournament_id = new.tournament_id and user_id = m.p2;
    perform public.t_set_winner(new.tournament_id, m.round, m.slot, case when coalesce(sa, 999) <= coalesce(sb, 999) then m.p1 else m.p2 end);
  end if;
  return new;
end $$;
create trigger games_tournament_done after update of status on public.games
  for each row execute function public.t_game_done();
revoke execute on function public.t_game_done() from public, anon, authenticated;

revoke all on function public.create_tournament(text, int, int, int), public.join_tournament(uuid),
  public.leave_tournament(uuid), public.cancel_tournament(uuid), public.start_tournament(uuid) from public, anon;
grant execute on function public.create_tournament(text, int, int, int), public.join_tournament(uuid),
  public.leave_tournament(uuid), public.cancel_tournament(uuid), public.start_tournament(uuid) to authenticated;

-- ───────────────────────── puzzle battles ─────────────────────────
-- Asynchronous head-to-head: both players get the SAME ordered puzzle set and play their own timed
-- run (3 minutes, three strikes). The server times each run and checks every answer. Higher score wins.
-- No rating or XP changes, so friends cannot farm each other. Puzzle solutions are publicly readable
-- (see 0003), so this is a friendly contest, not a tamper-proof one.
create table public.puzzle_battles (
  id          uuid primary key default gen_random_uuid(),
  code        text unique check (code ~ '^[A-Z0-9]{6}$'),
  created_by  uuid not null references public.profiles(id) on delete cascade,
  opponent_id uuid references public.profiles(id) on delete cascade,
  puzzle_ids  text[] not null,
  seconds     integer not null default 180,
  status      text not null default 'open' check (status in ('open', 'active', 'finished', 'cancelled')),
  winner_id   uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  joined_at   timestamptz,
  check (opponent_id is null or opponent_id <> created_by)
);
create table public.puzzle_battle_runs (
  battle_id  uuid not null references public.puzzle_battles(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  correct    integer not null default 0,
  strikes    integer not null default 0,
  next_index integer not null default 0,
  finished   boolean not null default false,
  primary key (battle_id, user_id)
);
alter table public.puzzle_battles enable row level security;
alter table public.puzzle_battle_runs enable row level security;
revoke all on public.puzzle_battles, public.puzzle_battle_runs from anon, authenticated;

create or replace function public.battle_settle(p_battle uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b public.puzzle_battles; ra public.puzzle_battle_runs; rb public.puzzle_battle_runs; w uuid;
begin
  select * into b from puzzle_battles where id = p_battle for update;
  if not found or b.status <> 'active' then return; end if;
  update puzzle_battle_runs set finished = true where battle_id = p_battle and not finished and ends_at + interval '3 seconds' < now();
  select * into ra from puzzle_battle_runs where battle_id = p_battle and user_id = b.created_by;
  select * into rb from puzzle_battle_runs where battle_id = p_battle and user_id = b.opponent_id;
  if ra.user_id is not null and ra.finished and rb.user_id is not null and rb.finished then
    w := case when ra.correct > rb.correct then b.created_by when rb.correct > ra.correct then b.opponent_id end;
    update puzzle_battles set status = 'finished', winner_id = w where id = p_battle;
  elsif b.joined_at < now() - interval '24 hours' then
    -- one side never played: the finished side takes it; if neither played, no winner
    if ra.finished and rb.user_id is null then
      update puzzle_battles set status = 'finished', winner_id = b.created_by where id = p_battle;
    elsif rb.finished and ra.user_id is null then
      update puzzle_battles set status = 'finished', winner_id = b.opponent_id where id = p_battle;
    elsif ra.user_id is null and rb.user_id is null then
      update puzzle_battles set status = 'finished' where id = p_battle;
    end if;
  end if;
end $$;
revoke execute on function public.battle_settle(uuid) from public, anon, authenticated;

create or replace function public.create_battle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r float8; ids text[]; code text; bid uuid; tries int := 0;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if public.is_suspended(me) then raise exception 'account_suspended' using errcode = 'P0001'; end if;
  update puzzle_battles set status = 'cancelled' where status = 'open' and created_at < now() - interval '2 days';
  if (select count(*) from puzzle_battles where created_by = me and status in ('open', 'active')) >= 3 then
    raise exception 'too_many_battles' using errcode = 'P0001';
  end if;
  select rating into r from ratings where user_id = me and kind = 'puzzle';
  select array_agg(id order by rating, id) into ids from (
    select id, rating from puzzles where rating between r - 400 and r + 400 order by random() limit 40) q;
  if ids is null or array_length(ids, 1) < 10 then
    select array_agg(id order by rating, id) into ids from (select id, rating from puzzles order by random() limit 40) q;
  end if;
  if ids is null or array_length(ids, 1) < 10 then raise exception 'not_enough_puzzles' using errcode = 'P0001'; end if;
  loop
    code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    begin
      insert into puzzle_battles (code, created_by, puzzle_ids) values (code, me, ids) returning id into bid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 8 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('id', bid, 'code', code);
end $$;

create or replace function public.join_battle(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b public.puzzle_battles;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if public.is_suspended(me) then raise exception 'account_suspended' using errcode = 'P0001'; end if;
  select * into b from puzzle_battles where code = upper(trim(p_code)) and status = 'open' for update;
  if not found then raise exception 'battle_not_found' using errcode = 'P0001'; end if;
  if b.created_by = me then raise exception 'cannot_join_own_battle' using errcode = 'P0001'; end if;
  if exists (select 1 from blocks where (blocker_id = me and blocked_id = b.created_by) or (blocker_id = b.created_by and blocked_id = me)) then
    raise exception 'cannot_join' using errcode = 'P0001';
  end if;
  update puzzle_battles set opponent_id = me, status = 'active', joined_at = now(), code = null where id = b.id;
  insert into notifications (user_id, kind, payload)
  values (b.created_by, 'battle', jsonb_build_object('battle_id', b.id, 'joined_by', me));
  return b.id;
end $$;

create or replace function public.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update puzzle_battles set status = 'cancelled', code = null where id = p_battle and created_by = auth.uid() and status = 'open';
  if not found then raise exception 'battle_not_found' using errcode = 'P0001'; end if;
end $$;

-- Starts the caller's own timed run and hands back the puzzle set. Calling it again while the run is
-- still going resumes it (same deadline, same position in the set), so a page reload does not lose the run.
create or replace function public.battle_start_run(p_battle uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b public.puzzle_battles; run public.puzzle_battle_runs;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into b from puzzle_battles where id = p_battle for update;
  if not found or me not in (b.created_by, coalesce(b.opponent_id, b.created_by)) then raise exception 'battle_not_found' using errcode = 'P0001'; end if;
  if b.status <> 'active' then raise exception 'battle_not_active' using errcode = 'P0001'; end if;
  select * into run from puzzle_battle_runs where battle_id = p_battle and user_id = me for update;
  if found then
    if run.finished or now() > run.ends_at then raise exception 'run_already_started' using errcode = 'P0001'; end if;
  else
    insert into puzzle_battle_runs (battle_id, user_id, ends_at) values (p_battle, me, now() + make_interval(secs => b.seconds))
    returning * into run;
  end if;
  return jsonb_build_object(
    'ends_at', run.ends_at, 'seconds', b.seconds, 'next_index', run.next_index,
    'correct', run.correct, 'strikes', run.strikes,
    'puzzles', (select jsonb_agg(jsonb_build_object('id', p.id, 'fen', p.fen, 'moves', p.moves, 'rating', p.rating) order by u.ord)
                  from unnest(b.puzzle_ids) with ordinality u(pid, ord) join puzzles p on p.id = u.pid));
end $$;

-- p_index must be the next puzzle in the sequence; p_moves are the solver's UCI moves.
create or replace function public.battle_answer(p_battle uuid, p_index int, p_moves text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b public.puzzle_battles; run public.puzzle_battle_runs; pz public.puzzles;
        expected text[] := '{}'; i int; ok boolean;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into run from puzzle_battle_runs where battle_id = p_battle and user_id = me for update;
  if not found then raise exception 'run_not_started' using errcode = 'P0001'; end if;
  select * into b from puzzle_battles where id = p_battle;
  if run.finished or now() > run.ends_at + interval '2 seconds' then
    update puzzle_battle_runs set finished = true where battle_id = p_battle and user_id = me;
    perform public.battle_settle(p_battle);
    return jsonb_build_object('finished', true, 'correct', run.correct, 'strikes', run.strikes, 'late', true);
  end if;
  if p_index <> run.next_index or p_index >= array_length(b.puzzle_ids, 1) then
    raise exception 'wrong_puzzle_index' using errcode = 'P0001';
  end if;
  select * into pz from puzzles where id = b.puzzle_ids[p_index + 1];
  i := 2;
  while i <= array_length(pz.moves, 1) loop expected := array_append(expected, pz.moves[i]); i := i + 2; end loop;
  ok := coalesce(p_moves, '{}') = expected;
  update puzzle_battle_runs
     set correct = correct + ok::int, strikes = strikes + (not ok)::int, next_index = next_index + 1,
         finished = (strikes + (not ok)::int >= 3) or (next_index + 1 >= array_length(b.puzzle_ids, 1))
   where battle_id = p_battle and user_id = me returning * into run;
  if run.finished then perform public.battle_settle(p_battle); end if;
  return jsonb_build_object('ok', ok, 'correct', run.correct, 'strikes', run.strikes, 'finished', run.finished);
end $$;

-- Stop early (or confirm the clock ran out).
create or replace function public.battle_finish_run(p_battle uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update puzzle_battle_runs set finished = true where battle_id = p_battle and user_id = auth.uid();
  perform public.battle_settle(p_battle);
end $$;

create or replace function public.battle_state(p_battle uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b public.puzzle_battles; done boolean;
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform public.battle_settle(p_battle);
  select * into b from puzzle_battles where id = p_battle;
  if not found or me not in (b.created_by, coalesce(b.opponent_id, b.created_by)) then raise exception 'battle_not_found' using errcode = 'P0001'; end if;
  done := b.status = 'finished';
  return jsonb_build_object(
    'id', b.id, 'status', b.status, 'code', b.code, 'seconds', b.seconds, 'winner_id', b.winner_id, 'me', me,
    'creator', (select username from profiles where id = b.created_by),
    'creator_id', b.created_by,
    'opponent', (select username from profiles where id = b.opponent_id),
    'opponent_id', b.opponent_id,
    'runs', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', r.user_id, 'started', true, 'finished', r.finished, 'ends_at', r.ends_at,
        -- the other player's score stays hidden until the battle is over
        'correct', case when r.user_id = me or done then r.correct end,
        'strikes', case when r.user_id = me or done then r.strikes end))
      from puzzle_battle_runs r where r.battle_id = b.id), '[]'::jsonb));
end $$;

create or replace function public.my_battles() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'status', b.status, 'code', case when b.created_by = auth.uid() then b.code end, 'created_at', b.created_at,
      'creator', (select username from profiles where id = b.created_by),
      'opponent', (select username from profiles where id = b.opponent_id),
      'winner_id', b.winner_id) order by b.created_at desc), '[]'::jsonb)
    from (select * from puzzle_battles where auth.uid() in (created_by, opponent_id) and status <> 'cancelled'
           order by created_at desc limit 20) b
$$;

revoke all on function public.create_battle(), public.join_battle(text), public.cancel_battle(uuid),
  public.battle_start_run(uuid), public.battle_answer(uuid, int, text[]), public.battle_finish_run(uuid),
  public.battle_state(uuid), public.my_battles() from public, anon;
grant execute on function public.create_battle(), public.join_battle(text), public.cancel_battle(uuid),
  public.battle_start_run(uuid), public.battle_answer(uuid, int, text[]), public.battle_finish_run(uuid),
  public.battle_state(uuid), public.my_battles() to authenticated;

-- ───────────────────────── sweeper additions ─────────────────────────
-- Settle stale battles together with the existing game sweep.
create or replace function public.sweep_battles() returns int
language plpgsql security definer set search_path = public as $$
declare id uuid; n int := 0;
begin
  for id in select b.id from puzzle_battles b where b.status = 'active' loop
    perform public.battle_settle(id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.sweep_battles() from public, anon, authenticated;
grant execute on function public.sweep_battles() to service_role;
