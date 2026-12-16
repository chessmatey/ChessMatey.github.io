-- Reports on every game, appeals for suspended players, outcome notifications, a rapid-climb signal for sandbagging,
-- and a privacy-conscious "same browser" link between accounts (moderators only, context never a verdict).

-- ───────────────────────── notifications ─────────────────────────
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('friend_request','friend_accepted','game_invite','message','achievement','system','tournament','battle',
   'report_update','moderation','appeal_update'));

-- ───────────────────────── reports ─────────────────────────
alter table public.reports add column category text not null default 'other'
  check (category in ('cheating', 'abuse', 'username', 'stalling', 'other'));
create unique index reports_one_open_per_game on public.reports (reporter_id, reported_id, game_id) where not resolved and game_id is not null;

-- All reports go through report_user(), which knows who was in the game; direct inserts are no longer allowed.
drop policy reports_insert on public.reports;
revoke insert on public.reports from authenticated;

create or replace function public.report_user(p_user uuid, p_game uuid, p_category text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); reason text := trim(coalesce(p_reason, ''));
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if p_user is null or p_user = me then raise exception 'cannot_report_self' using errcode = 'P0001'; end if;
  if p_category is null or p_category not in ('cheating', 'abuse', 'username', 'stalling', 'other') then raise exception 'bad_category' using errcode = 'P0001'; end if;
  if char_length(reason) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  if p_game is not null and not exists (
       select 1 from games g where g.id = p_game
          and ((g.white_id = me and g.black_id = p_user) or (g.white_id = p_user and g.black_id = me))) then
    raise exception 'not_in_game' using errcode = 'P0001';
  end if;
  if p_game is not null and exists (select 1 from reports where reporter_id = me and reported_id = p_user and game_id = p_game and not resolved) then
    raise exception 'already_reported' using errcode = 'P0001';
  end if;

  insert into reports (reporter_id, reported_id, game_id, category, reason) values (me, p_user, p_game, p_category, left(reason, 1000));

  -- A cheating report on a finished game puts that game in the moderators' fair-play queue so the engine check can be run on it.
  if p_category = 'cheating' and p_game is not null and exists (select 1 from games where id = p_game and status = 'finished') then
    insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
    values (p_game, p_user, 0, jsonb_build_array(jsonb_build_object('code', 'player_report', 'points', 0, 'detail', 'reported for cheating by the opponent (not evidence on its own)')), '{}'::jsonb, 'game')
    on conflict (game_id, user_id) do nothing;
  end if;
end $$;
revoke all on function public.report_user(uuid, uuid, text, text) from public, anon;
grant execute on function public.report_user(uuid, uuid, text, text) to authenticated;

-- tells the people who reported a game how it ended, without revealing what was decided about anyone
create or replace function public.close_game_reports(p_game uuid, p_reported uuid, p_action_taken boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in
    update reports set resolved = true, resolved_by = auth.uid(), resolved_at = now(), resolution = left(coalesce(p_note, ''), 500)
     where reported_id = p_reported and game_id = p_game and not resolved
    returning id, reporter_id
  loop
    insert into notifications (user_id, kind, payload) values (r.reporter_id, 'report_update', jsonb_build_object(
      'report_id', r.id,
      'message', case when p_action_taken
        then 'Thank you for your report. A moderator reviewed the game and action was taken.'
        else 'Thank you for your report. A moderator reviewed the game and found no clear evidence of a violation.' end));
  end loop;
end $$;
revoke all on function public.close_game_reports(uuid, uuid, boolean, text) from public, anon, authenticated;

create or replace function public.mod_resolve_report(p_report uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare rep uuid;
begin
  perform public.assert_admin();
  update reports set resolved = true, resolved_by = auth.uid(), resolved_at = now(),
         resolution = left(coalesce(p_note, ''), 500)
   where id = p_report and not resolved
  returning reporter_id into rep;
  if not found then raise exception 'report_not_found' using errcode = 'P0001'; end if;
  insert into notifications (user_id, kind, payload) values (rep, 'report_update', jsonb_build_object(
    'report_id', p_report, 'message', 'Thank you for your report. A moderator has reviewed it.'));
  insert into mod_actions (admin_id, action, target, detail) values (auth.uid(), 'resolve_report', p_report, left(p_note, 500));
end $$;

create or replace function public.mod_list_reports(p_resolved boolean default false, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select r.id, r.reason, r.category, r.game_id, r.created_at, r.resolved, r.resolution,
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

-- ───────────────────────── suspensions tell the player, and can be appealed ─────────────────────────
create or replace function public.mod_suspend(p_user uuid, p_hours int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare until_at timestamptz;
begin
  perform public.assert_admin();
  if p_user = auth.uid() or public.is_admin(p_user) then raise exception 'cannot_suspend_admin' using errcode = 'P0001'; end if;
  if p_hours is null or p_hours not between 1 and 8760 then raise exception 'invalid_duration' using errcode = 'P0001'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  until_at := now() + make_interval(hours => p_hours);
  insert into suspensions (user_id, until, reason, by_admin)
  values (p_user, until_at, left(trim(p_reason), 500), auth.uid())
  on conflict (user_id) do update set until = excluded.until, reason = excluded.reason, by_admin = excluded.by_admin, created_at = now();
  insert into notifications (user_id, kind, payload) values (p_user, 'moderation', jsonb_build_object(
    'message', 'Your account has been suspended until ' || to_char(until_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC. If you think this is a mistake you can appeal from the notice at the top of the site.'));
  insert into mod_actions (admin_id, action, target, detail) values (auth.uid(), 'suspend', p_user, p_hours || 'h: ' || left(p_reason, 400));
end $$;

create table public.appeals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  message       text not null check (char_length(message) between 10 and 2000),
  status        text not null default 'open' check (status in ('open', 'lifted', 'upheld')),
  decision_note text,
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create unique index appeals_one_open on public.appeals (user_id) where status = 'open';
alter table public.appeals enable row level security;
revoke all on public.appeals from anon, authenticated;

create or replace function public.submit_appeal(p_message text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); msg text := trim(coalesce(p_message, ''));
begin
  if me is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if not public.is_suspended(me) then raise exception 'not_suspended' using errcode = 'P0001'; end if;
  if char_length(msg) < 10 then raise exception 'appeal_too_short' using errcode = 'P0001'; end if;
  if exists (select 1 from appeals where user_id = me and status = 'open') then raise exception 'appeal_already_open' using errcode = 'P0001'; end if;
  if exists (select 1 from appeals a join suspensions s on s.user_id = a.user_id
              where a.user_id = me and a.status = 'upheld' and a.decided_at >= s.created_at) then
    raise exception 'appeal_already_decided' using errcode = 'P0001';
  end if;
  insert into appeals (user_id, message) values (me, left(msg, 2000));
end $$;
revoke all on function public.submit_appeal(text) from public, anon;
grant execute on function public.submit_appeal(text) to authenticated;

create or replace function public.my_suspension() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s suspensions; a appeals;
begin
  if auth.uid() is null then return null; end if;
  select * into s from suspensions where user_id = auth.uid() and until > now();
  if not found then return null; end if;
  select * into a from appeals where user_id = auth.uid() and created_at >= s.created_at order by created_at desc limit 1;
  return jsonb_build_object('until', s.until, 'reason', s.reason,
    'appeal', case when a.id is null then null else jsonb_build_object('status', a.status, 'note', a.decision_note, 'created_at', a.created_at) end);
end $$;
revoke all on function public.my_suspension() from public, anon;
grant execute on function public.my_suspension() to authenticated;

create or replace function public.mod_list_appeals(p_status text default 'open', p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if p_status not in ('open', 'lifted', 'upheld') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select a.id, a.user_id, p.username, a.message, a.status, a.decision_note, a.created_at,
           s.until, s.reason as suspension_reason,
           (select count(*) from fair_play_flags f where f.user_id = a.user_id and f.status = 'confirmed') as confirmed_flags
      from appeals a
      join profiles p on p.id = a.user_id
      left join suspensions s on s.user_id = a.user_id
     where a.status = p_status
     order by a.created_at desc
     limit least(greatest(p_limit, 1), 200)) x), '[]'::jsonb);
end $$;

create or replace function public.mod_decide_appeal(p_appeal uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a appeals;
begin
  perform public.assert_admin();
  if p_decision not in ('lift', 'uphold') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into a from appeals where id = p_appeal for update;
  if not found then raise exception 'appeal_not_found' using errcode = 'P0001'; end if;
  if a.status <> 'open' then raise exception 'already_decided' using errcode = 'P0001'; end if;
  update appeals set status = case p_decision when 'lift' then 'lifted' else 'upheld' end,
         decision_note = left(trim(p_note), 500), decided_by = auth.uid(), decided_at = now() where id = a.id;
  if p_decision = 'lift' then delete from suspensions where user_id = a.user_id; end if;
  insert into notifications (user_id, kind, payload) values (a.user_id, 'appeal_update', jsonb_build_object(
    'message', case p_decision
      when 'lift' then 'Your appeal was accepted and your account is active again. Moderator note: ' || left(trim(p_note), 300)
      else 'Your appeal was reviewed and the suspension stays. Moderator note: ' || left(trim(p_note), 300) end));
  insert into mod_actions (admin_id, action, target, detail) values (auth.uid(), 'appeal_' || p_decision, a.user_id, left(trim(p_note), 300));
end $$;

do $$
declare f text;
begin
  foreach f in array array['mod_list_appeals(text,int)', 'mod_decide_appeal(uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- fair-play decisions also close the player reports on that game
create or replace function public.mod_fp_decide(p_flag bigint, p_decision text, p_note text default '') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f fair_play_flags;
begin
  perform public.assert_admin();
  if p_decision not in ('clear', 'confirm') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if p_decision = 'confirm' and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into f from fair_play_flags where id = p_flag for update;
  if not found then raise exception 'flag_not_found' using errcode = 'P0001'; end if;
  if f.status <> 'open' then raise exception 'already_decided' using errcode = 'P0001'; end if;
  if p_decision = 'confirm' and (f.user_id = auth.uid() or public.is_admin(f.user_id)) then raise exception 'cannot_suspend_admin' using errcode = 'P0001'; end if;

  update fair_play_flags set status = case p_decision when 'confirm' then 'confirmed' else 'cleared' end,
         decided_by = auth.uid(), decided_at = now(), note = left(coalesce(p_note, ''), 500) where id = f.id;
  if p_decision = 'confirm' then
    perform public.mod_suspend(f.user_id, 8760, 'Fair play violation: ' || left(trim(p_note), 400));
    perform public.fp_void_game_rating(f.game_id);
    update fair_play_flags set status = 'confirmed', decided_by = auth.uid(), decided_at = now(), note = 'settled with flag ' || f.id
     where user_id = f.user_id and status = 'open' and id <> f.id;
  end if;
  perform public.close_game_reports(f.game_id, f.user_id, p_decision = 'confirm', p_note);
  insert into mod_actions (admin_id, action, target, detail)
  values (auth.uid(), 'fair_play_' || p_decision, f.user_id, format('flag %s (score %s): %s', f.id, f.score, left(coalesce(p_note, ''), 300)));
end $$;

-- ───────────────────────── "same browser" link between accounts ─────────────────────────
-- The browser makes a random identifier once and sends it after sign-in. Only a hash is stored. Moderators can see which
-- accounts share one; it is context (families, schools and libraries share computers), never an automatic decision.
create table public.device_links (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  device_hash text not null check (char_length(device_hash) = 64),
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  primary key (user_id, device_hash)
);
create index device_links_hash_idx on public.device_links (device_hash);
alter table public.device_links enable row level security;
revoke all on public.device_links from anon, authenticated;

create or replace function public.touch_device(p_token text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); h text;
begin
  if me is null then return; end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,128}$' then raise exception 'bad_token' using errcode = 'P0001'; end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if (select count(*) from device_links where user_id = me) >= 20 and not exists (select 1 from device_links where user_id = me and device_hash = h) then return; end if;
  insert into device_links (user_id, device_hash) values (me, h)
  on conflict (user_id, device_hash) do update set last_seen = now();
end $$;
revoke all on function public.touch_device(text) from public, anon;
grant execute on function public.touch_device(text) to authenticated;

create or replace function public.mod_linked_accounts(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select o.user_id as id, p.username, p.created_at, count(*) as shared_browsers, public.is_suspended(o.user_id) as suspended
      from device_links mine
      join device_links o on o.device_hash = mine.device_hash and o.user_id <> mine.user_id
      join profiles p on p.id = o.user_id
     where mine.user_id = p_user
     group by o.user_id, p.username, p.created_at
     order by 3) x), '[]'::jsonb);
end $$;
revoke all on function public.mod_linked_accounts(uuid) from public, anon;
grant execute on function public.mod_linked_accounts(uuid) to authenticated;

-- the fair-play queue now shows how many other accounts share a browser with the flagged player
create or replace function public.mod_fp_list(p_status text default 'open', p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if p_status not in ('open', 'cleared', 'confirmed') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(row_to_json(x)) from (
    select f.id, f.game_id, f.user_id, p.username, f.score, f.reasons, f.metrics, f.engine, f.status, f.source, f.note, f.created_at,
           public.is_suspended(f.user_id) as suspended,
           (select count(*) from fair_play_flags o where o.user_id = f.user_id and o.status = 'confirmed') as confirmed_before,
           (select count(*) from fair_play_flags o where o.user_id = f.user_id) as flags_total,
           (select count(*) from reports r where r.reported_id = f.user_id and r.created_at > now() - interval '30 days') as reports_30d,
           (select count(distinct d2.user_id) from device_links d1 join device_links d2 on d2.device_hash = d1.device_hash and d2.user_id <> d1.user_id where d1.user_id = f.user_id) as linked_accounts,
           g.time_kind, g.base_seconds, g.increment_seconds,
           case when g.white_id = f.user_id then g.white_rating_before else g.black_rating_before end as rating_before,
           p.created_at as account_created
      from fair_play_flags f
      join profiles p on p.id = f.user_id
      join games g on g.id = f.game_id
     where f.status = p_status
     order by f.score desc, f.created_at desc
     limit least(greatest(p_limit, 1), 200)) x), '[]'::jsonb);
end $$;

-- ───────────────────────── daily sweep: shared browsers raise win-trading, rapid climbs are flagged ─────────────────────────
create or replace function public.fair_play_sweep() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; added int := 0; k int; sc int; extra text;
begin
  for r in
    with pairs as (
      select least(white_id, black_id) as a, greatest(white_id, black_id) as b,
             count(*) as n,
             count(*) filter (where (result = 'white' and white_id = least(white_id, black_id)) or (result = 'black' and black_id = least(white_id, black_id))) as a_wins,
             count(*) filter (where (result = 'white' and white_id = greatest(white_id, black_id)) or (result = 'black' and black_id = greatest(white_id, black_id))) as b_wins,
             avg(ply) as avg_ply,
             (array_agg(id order by ended_at desc))[1] as latest
        from games
       where status = 'finished' and rated and rating_voided_at is null and ended_at > now() - interval '7 days'
         and white_id is not null and black_id is not null
       group by 1, 2
    )
    select p.*, exists (select 1 from device_links d1 join device_links d2 on d1.device_hash = d2.device_hash where d1.user_id = p.a and d2.user_id = p.b) as shared
      from pairs p where n >= 8 and greatest(a_wins, b_wins)::float8 / n >= 0.85 and avg_ply < 30
  loop
    sc := case when r.shared then 85 else 60 end;
    extra := case when r.shared then ', and the two accounts have been used in the same browser' else '' end;
    for k in 1..2 loop
      insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
      values (r.latest, case when k = 1 then r.a else r.b end, sc,
              jsonb_build_array(jsonb_build_object('code', 'win_trading', 'points', sc,
                'detail', format('%s rated games between the same two accounts in 7 days, one side won %s%%, average length %s half-moves%s', r.n, round((greatest(r.a_wins, r.b_wins)::float8 / r.n * 100)::numeric), round(r.avg_ply::numeric), extra))),
              jsonb_build_object('pair_games', r.n, 'a_wins', r.a_wins, 'b_wins', r.b_wins, 'shared_browser', r.shared), 'sweep')
      on conflict (game_id, user_id) do nothing;
      if found then added := added + 1; end if;
    end loop;
  end loop;

  for r in
    select distinct u.user_id, (select id from games where status = 'finished' and rated and (white_id = u.user_id or black_id = u.user_id) order by ended_at desc limit 1) as latest,
           public.fp_performance_z(u.user_id) as perf
      from (select white_id as user_id from games where status = 'finished' and rated and ended_at > now() - interval '2 days' and white_id is not null
            union select black_id from games where status = 'finished' and rated and ended_at > now() - interval '2 days' and black_id is not null) u
  loop
    if r.perf is not null and (r.perf ->> 'z')::float8 >= 4 and r.latest is not null then
      insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
      values (r.latest, r.user_id, 55,
              jsonb_build_array(jsonb_build_object('code', 'performance', 'points', 55,
                'detail', format('scored %s from %s games where their rating predicts %s (z = %s)', r.perf ->> 'score', r.perf ->> 'games', r.perf ->> 'expected', r.perf ->> 'z'))),
              jsonb_build_object('performance', r.perf), 'sweep')
      on conflict (game_id, user_id) do nothing;
      if found then added := added + 1; end if;
    end if;
  end loop;

  -- rapid climb: a new account that gained 350 or more rating points within its first 40 rated games (typical of choosing a low
  -- skill level on purpose). Weak evidence by itself, so it only reaches the queue for a moderator to look at.
  for r in
    select h.user_id, h.kind, count(*) as n,
           (array_agg(h.rating - h.delta order by h.id))[1] as start_rating,
           (array_agg(h.rating order by h.id desc))[1] as now_rating,
           (select id from games where status = 'finished' and rated and (white_id = h.user_id or black_id = h.user_id) order by ended_at desc limit 1) as latest
      from rating_history h
     where h.game_id is not null and h.kind <> 'puzzle'
     group by h.user_id, h.kind
    having count(*) between 10 and 40 and max(h.created_at) > now() - interval '2 days'
  loop
    if r.latest is not null and r.now_rating - r.start_rating >= 350
       and not exists (select 1 from fair_play_flags f where f.user_id = r.user_id and f.source = 'sweep' and f.created_at > now() - interval '7 days') then
      insert into fair_play_flags (game_id, user_id, score, reasons, metrics, source)
      values (r.latest, r.user_id, 40,
              jsonb_build_array(jsonb_build_object('code', 'rapid_climb', 'points', 40,
                'detail', format('%s Elo gained in %s rated %s games (%s to %s): can be a player who picked too low a skill level', round((r.now_rating - r.start_rating)::numeric), r.n, r.kind, round(r.start_rating::numeric), round(r.now_rating::numeric)))),
              jsonb_build_object('start_rating', r.start_rating, 'rating', r.now_rating, 'games', r.n), 'sweep')
      on conflict (game_id, user_id) do nothing;
      if found then added := added + 1; end if;
    end if;
  end loop;

  delete from device_links where last_seen < now() - interval '180 days';
  return added;
end $$;
revoke all on function public.fair_play_sweep() from public, anon, authenticated;
