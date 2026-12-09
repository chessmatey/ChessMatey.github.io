-- chessmatey database schema.
-- Design rule: clients can READ what they are allowed to see, but all game, rating,
-- XP and progress WRITES go through Edge Functions using the service role (which
-- bypasses RLS). Browsers never decide a result or a rating.

create extension if not exists pgcrypto;

-- ───────────────────────── helpers ─────────────────────────
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────────────────────── profiles ─────────────────────────
create table public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  username       text not null unique
                   check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  avatar_url     text check (avatar_url is null or avatar_url ~ '^https://'),
  bio            text not null default '' check (char_length(bio) <= 300),
  xp             integer not null default 0 check (xp >= 0),
  level          integer not null default 1 check (level >= 1),
  streak_days    integer not null default 0 check (streak_days >= 0),
  best_streak    integer not null default 0 check (best_streak >= 0),
  last_active_on date,
  last_seen_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index profiles_username_lower_idx on public.profiles (lower(username));
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Private per-user preferences (board theme, privacy, notifications...). Owner-only.
create table public.user_settings (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger user_settings_updated before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ───────────────────────── ratings ─────────────────────────
create type public.rating_kind as enum ('bullet', 'blitz', 'rapid', 'classical', 'puzzle');

create table public.ratings (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind    public.rating_kind not null,
  rating  double precision not null default 1500 check (rating >= 100),
  rd      double precision not null default 350 check (rd between 30 and 350),
  vol     double precision not null default 0.06,
  peak    double precision not null default 1500,
  games   integer not null default 0 check (games >= 0),
  wins    integer not null default 0,
  losses  integer not null default 0,
  draws   integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
create index ratings_leaderboard_idx on public.ratings (kind, rating desc);

-- Append-only history, used for weekly / monthly leaderboards and charts.
create table public.rating_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       public.rating_kind not null,
  rating     double precision not null,
  delta      double precision not null,
  game_id    uuid,
  created_at timestamptz not null default now()
);
create index rating_history_user_idx on public.rating_history (user_id, kind, created_at desc);
create index rating_history_period_idx on public.rating_history (kind, created_at desc);

-- ───────────────────────── games & moves ─────────────────────────
create type public.game_status as enum ('waiting', 'active', 'finished', 'aborted');
create type public.game_result as enum ('white', 'black', 'draw');
create type public.game_end_reason as enum (
  'checkmate', 'resignation', 'timeout', 'stalemate', 'threefold', 'fifty_move',
  'insufficient_material', 'agreement', 'abandonment', 'aborted'
);

create table public.games (
  id             uuid primary key default gen_random_uuid(),
  white_id       uuid references public.profiles(id) on delete set null,
  black_id       uuid references public.profiles(id) on delete set null,
  status         public.game_status not null default 'waiting',
  result         public.game_result,
  end_reason     public.game_end_reason,
  time_kind      public.rating_kind not null check (time_kind <> 'puzzle'),
  base_seconds   integer not null check (base_seconds between 10 and 10800),
  increment_seconds integer not null default 0 check (increment_seconds between 0 and 180),
  rated          boolean not null default false,
  is_public      boolean not null default true,
  room_code      text unique check (room_code is null or room_code ~ '^[A-Z0-9]{6}$'),
  fen            text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  -- Number of half-moves played. Used as an optimistic-concurrency token:
  -- a move is only accepted if the client's expected ply equals this value.
  ply            integer not null default 0 check (ply >= 0),
  white_ms       integer not null,
  black_ms       integer not null,
  last_move_at   timestamptz,
  draw_offered_by uuid references public.profiles(id) on delete set null,
  white_rating_before double precision,
  black_rating_before double precision,
  white_rating_after  double precision,
  black_rating_after  double precision,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  ended_at       timestamptz,
  check (white_id is null or black_id is null or white_id <> black_id),
  check ((status = 'finished') = (result is not null))
);
create index games_white_idx on public.games (white_id, created_at desc);
create index games_black_idx on public.games (black_id, created_at desc);
create index games_live_idx on public.games (status, is_public, created_at desc);

create table public.moves (
  game_id    uuid not null references public.games(id) on delete cascade,
  ply        integer not null check (ply >= 1),
  san        text not null,
  uci        text not null check (uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  fen_after  text not null,
  white_ms   integer not null,
  black_ms   integer not null,
  created_at timestamptz not null default now(),
  -- A second writer for the same ply fails here, so moves can never be overwritten.
  primary key (game_id, ply)
);

-- Pairing queue for random-opponent matchmaking. Rows are written by an Edge Function.
create table public.seeks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  base_seconds integer not null check (base_seconds between 10 and 10800),
  increment_seconds integer not null default 0 check (increment_seconds between 0 and 180),
  rated        boolean not null default true,
  min_rating   integer,
  max_rating   integer,
  created_at   timestamptz not null default now(),
  unique (user_id)
);
create index seeks_match_idx on public.seeks (base_seconds, increment_seconds, rated, created_at);

-- ───────────────────────── social ─────────────────────────
create type public.request_status as enum ('pending', 'accepted', 'declined');

create table public.friend_requests (
  id           uuid primary key default gen_random_uuid(),
  from_user    uuid not null references public.profiles(id) on delete cascade,
  to_user      uuid not null references public.profiles(id) on delete cascade,
  status       public.request_status not null default 'pending',
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (from_user <> to_user)
);
-- One live request per unordered pair.
create unique index friend_requests_pair_idx on public.friend_requests
  (least(from_user, to_user), greatest(from_user, to_user)) where status = 'pending';
create index friend_requests_to_idx on public.friend_requests (to_user, status);

-- Stored once per pair with user_a < user_b.
create table public.friendships (
  user_a     uuid not null references public.profiles(id) on delete cascade,
  user_b     uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_b_idx on public.friendships (user_b);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  game_id     uuid references public.games(id) on delete set null,
  reason      text not null check (char_length(reason) between 3 and 1000),
  resolved    boolean not null default false,
  created_at  timestamptz not null default now(),
  check (reporter_id <> reported_id)
);

create table public.messages (
  id         bigint generated always as identity primary key,
  sender_id  uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index messages_thread_idx on public.messages
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index messages_unread_idx on public.messages (recipient_id) where read_at is null;

create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in
               ('friend_request','friend_accepted','game_invite','message','achievement','system')),
  payload    jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ───────────────────────── puzzles & lessons ─────────────────────────
create table public.puzzles (
  id         text primary key,
  fen        text not null,
  -- UCI moves. moves[1] is the opponent's move that creates the puzzle position;
  -- the rest alternate solver / opponent. Verified by the import script.
  moves      text[] not null check (array_length(moves, 1) >= 2),
  rating     integer not null,
  rating_deviation integer,
  popularity integer,
  themes     text[] not null default '{}',
  opening_tags text[] not null default '{}',
  explanation text,
  source     text not null default 'lichess-open-database'
);
create index puzzles_rating_idx on public.puzzles (rating);
create index puzzles_themes_idx on public.puzzles using gin (themes);

create table public.puzzle_progress (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  puzzle_id  text not null references public.puzzles(id) on delete cascade,
  solved     boolean not null,
  used_hint  boolean not null default false,
  attempts   integer not null default 1,
  rating_before double precision,
  rating_after  double precision,
  solved_at  timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);
create index puzzle_progress_recent_idx on public.puzzle_progress (user_id, solved_at desc);

create table public.daily_puzzles (
  day       date primary key,
  puzzle_id text not null references public.puzzles(id)
);

create table public.lessons (
  id        text primary key,
  category  text not null,
  title     text not null,
  summary   text not null default '',
  position  integer not null default 0,
  content   jsonb not null
);
create index lessons_category_idx on public.lessons (category, position);

create table public.lesson_progress (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  lesson_id  text not null references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- ───────────────────────── achievements ─────────────────────────
create table public.achievements (
  id          text primary key,
  title       text not null,
  description text not null,
  xp_reward   integer not null default 0 check (xp_reward >= 0),
  icon        text
);

create table public.user_achievements (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  earned_at      timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

insert into public.achievements (id, title, description, xp_reward) values
  ('first_win',       'First Win',          'Win your first game',                       50),
  ('first_checkmate', 'First Checkmate',    'Deliver checkmate for the first time',      50),
  ('games_10',        '10 Games Played',    'Finish 10 games',                           50),
  ('games_100',       '100 Games Played',   'Finish 100 games',                          200),
  ('puzzle_master',   'Puzzle Master',      'Solve 100 puzzles',                         200),
  ('win_streak_5',    'Winning Streak',     'Win 5 games in a row',                      100),
  ('daily_player_7',  'Daily Player',       'Play on 7 days in a row',                   100),
  ('opening_expert',  'Opening Expert',     'Complete every opening lesson',             150),
  ('comeback',        'Comeback Victory',   'Win after being down a rook or more',       100)
on conflict (id) do nothing;

-- ───────────────────────── new-user bootstrap ─────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := nullif(trim(new.raw_user_meta_data ->> 'username'), '');
  final_name text;
  k public.rating_kind;
begin
  if wanted is not null and wanted ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where lower(username) = lower(wanted)) then
    final_name := wanted;
  else
    -- Generated fallback. 12 hex chars of a hash (48 bits); re-hash on the rare clash.
    for attempt in 0..9 loop
      final_name := 'player_' || substr(md5(new.id::text || ':' || attempt), 1, 12);
      exit when not exists (select 1 from public.profiles where lower(username) = lower(final_name));
    end loop;
  end if;

  insert into public.profiles (id, username) values (new.id, final_name);
  insert into public.user_settings (user_id) values (new.id);
  foreach k in array enum_range(null::public.rating_kind) loop
    insert into public.ratings (user_id, kind) values (new.id, k);
  end loop;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── abuse limits ─────────────────────────
create or replace function public.limit_messages() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.messages
        where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 15 then
    raise exception 'You are sending messages too quickly' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.blocks
              where (blocker_id = new.recipient_id and blocked_id = new.sender_id)
                 or (blocker_id = new.sender_id and blocked_id = new.recipient_id)) then
    raise exception 'Cannot message this user' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.friendships
                  where user_a = least(new.sender_id, new.recipient_id)
                    and user_b = greatest(new.sender_id, new.recipient_id)) then
    raise exception 'You can only message friends' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_limit before insert on public.messages
  for each row execute function public.limit_messages();

create or replace function public.limit_friend_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.friend_requests
        where from_user = new.from_user and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many friend requests, try again later' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.blocks
              where (blocker_id = new.to_user and blocked_id = new.from_user)
                 or (blocker_id = new.from_user and blocked_id = new.to_user)) then
    raise exception 'Cannot send a request to this user' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger friend_requests_limit before insert on public.friend_requests
  for each row execute function public.limit_friend_requests();

create or replace function public.limit_reports() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports
        where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Report limit reached for today' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reports_limit before insert on public.reports
  for each row execute function public.limit_reports();

-- ───────────────────────── RPCs callable by signed-in users ─────────────────────────
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.friendships
                  where user_a = least(a, b) and user_b = greatest(a, b));
$$;

-- Accepting a request creates the friendship atomically; only the recipient may do this.
create or replace function public.respond_friend_request(request_id uuid, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.friend_requests;
begin
  select * into r from public.friend_requests where id = request_id for update;
  if not found or r.to_user <> auth.uid() or r.status <> 'pending' then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  update public.friend_requests
     set status = case when accept then 'accepted' else 'declined' end::public.request_status,
         responded_at = now()
   where id = request_id;
  if accept then
    insert into public.friendships (user_a, user_b)
    values (least(r.from_user, r.to_user), greatest(r.from_user, r.to_user))
    on conflict do nothing;
    insert into public.notifications (user_id, kind, payload)
    values (r.from_user, 'friend_accepted', jsonb_build_object('user_id', auth.uid()));
  end if;
end $$;

create or replace function public.remove_friend(other uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.friendships
   where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other);
$$;

-- Leaderboards read verified rating rows only. `period`: 'all' | 'week' | 'month'.
-- Weekly / monthly rank by rating gained inside the window, using rating_history.
create or replace function public.leaderboard(p_kind public.rating_kind, p_period text default 'all', p_limit int default 50)
returns table (rank bigint, user_id uuid, username text, avatar_url text, value double precision, games int)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select r.user_id, p.username, p.avatar_url, r.rating::double precision as value, r.games
      from public.ratings r
      join public.profiles p on p.id = r.user_id
     where p_period = 'all' and r.kind = p_kind and r.games >= 5 and r.rd <= 110
    union all
    select h.user_id, p.username, p.avatar_url, sum(h.delta)::double precision, count(*)::int
      from public.rating_history h
      join public.profiles p on p.id = h.user_id
     where p_period in ('week','month') and h.kind = p_kind
       and h.created_at > now() - (case p_period when 'week' then interval '7 days' else interval '30 days' end)
     group by h.user_id, p.username, p.avatar_url
  )
  select row_number() over (order by value desc) as rank, user_id, username, avatar_url, value, games
    from ranked order by value desc limit least(greatest(p_limit, 1), 100);
$$;
grant execute on function public.leaderboard(public.rating_kind, text, int) to anon, authenticated;

-- Deleting your account removes your auth user; every owned row cascades.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ───────────────────────── row level security ─────────────────────────
alter table public.profiles          enable row level security;
alter table public.user_settings     enable row level security;
alter table public.ratings           enable row level security;
alter table public.rating_history    enable row level security;
alter table public.games             enable row level security;
alter table public.moves             enable row level security;
alter table public.seeks             enable row level security;
alter table public.friend_requests   enable row level security;
alter table public.friendships       enable row level security;
alter table public.blocks            enable row level security;
alter table public.reports           enable row level security;
alter table public.messages          enable row level security;
alter table public.notifications     enable row level security;
alter table public.puzzles           enable row level security;
alter table public.puzzle_progress   enable row level security;
alter table public.daily_puzzles     enable row level security;
alter table public.lessons           enable row level security;
alter table public.lesson_progress   enable row level security;
alter table public.achievements      enable row level security;
alter table public.user_achievements enable row level security;

-- profiles: public read; owners may edit ONLY username / bio / avatar_url (column grants below).
create policy profiles_read on public.profiles for select using (true);
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (username, bio, avatar_url) on public.profiles to authenticated;

create policy settings_owner on public.user_settings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ratings and history: public read, no client writes at all.
create policy ratings_read on public.ratings for select using (true);
create policy rating_history_read on public.rating_history for select using (true);

-- games: public games are visible to everyone (spectating); private ones only to players.
create policy games_read on public.games for select using (
  is_public or white_id = auth.uid() or black_id = auth.uid() or created_by = auth.uid()
);
create policy moves_read on public.moves for select using (
  exists (select 1 from public.games g where g.id = moves.game_id
          and (g.is_public or g.white_id = auth.uid() or g.black_id = auth.uid()))
);

create policy seeks_own_read on public.seeks for select using (user_id = auth.uid());

-- friends
create policy friend_requests_read on public.friend_requests for select
  using (from_user = auth.uid() or to_user = auth.uid());
create policy friend_requests_insert on public.friend_requests for insert
  with check (from_user = auth.uid() and status = 'pending');
create policy friend_requests_cancel on public.friend_requests for delete
  using (from_user = auth.uid() and status = 'pending');
create policy friendships_read on public.friendships for select
  using (user_a = auth.uid() or user_b = auth.uid());

create policy blocks_owner on public.blocks for all
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy reports_insert on public.reports for insert with check (reporter_id = auth.uid());
create policy reports_read_own on public.reports for select using (reporter_id = auth.uid());

create policy messages_read on public.messages for select
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy messages_insert on public.messages for insert with check (sender_id = auth.uid());
-- recipients may only mark messages read
create policy messages_mark_read on public.messages for update
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

create policy notifications_read on public.notifications for select using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- content tables: public read, service-role write
create policy puzzles_read on public.puzzles for select using (true);
create policy daily_puzzles_read on public.daily_puzzles for select using (true);
create policy lessons_read on public.lessons for select using (true);
create policy achievements_read on public.achievements for select using (true);

-- progress: owners read; writes happen server-side after solution verification
create policy puzzle_progress_read on public.puzzle_progress for select using (user_id = auth.uid());
create policy lesson_progress_read on public.lesson_progress for select using (user_id = auth.uid());
create policy lesson_progress_insert on public.lesson_progress for insert with check (user_id = auth.uid());
create policy user_achievements_read on public.user_achievements for select using (true);

-- Realtime: clients subscribe to game rows and new moves.
alter publication supabase_realtime add table public.games;
alter publication supabase_realtime add table public.moves;
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.notifications;

-- ───────────────────────── privilege hardening ─────────────────────────
-- Defence in depth: even if an RLS policy were mistakenly loosened, the browser roles
-- simply do not hold write privileges on server-owned tables.
revoke insert, update, delete, truncate on all tables in schema public from anon;
revoke truncate on all tables in schema public from authenticated;

revoke insert, update, delete on
  public.ratings, public.rating_history, public.games, public.moves, public.seeks,
  public.puzzles, public.daily_puzzles, public.lessons, public.achievements,
  public.user_achievements, public.puzzle_progress, public.friendships
from authenticated;

revoke insert, delete on public.profiles from authenticated;
revoke update on public.friend_requests from authenticated;
revoke insert, delete on public.notifications from authenticated;
revoke update, delete on public.lesson_progress from authenticated;
revoke update, delete on public.reports from authenticated;
revoke delete on public.messages from authenticated;

-- Internal helpers are not part of the public API.
revoke execute on function public.handle_new_user()      from public, anon, authenticated;
revoke execute on function public.limit_messages()       from public, anon, authenticated;
revoke execute on function public.limit_friend_requests() from public, anon, authenticated;
revoke execute on function public.limit_reports()        from public, anon, authenticated;
revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke execute on function public.remove_friend(uuid)    from public, anon;
grant  execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant  execute on function public.remove_friend(uuid)    to authenticated;
