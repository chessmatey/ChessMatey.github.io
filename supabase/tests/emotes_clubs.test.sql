-- Behavioural tests for 0012_emotes_clubs.sql (rolled back at the end).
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
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid $$;


select pg_temp.act_as_admin();
insert into auth.users (id, raw_user_meta_data)
select pg_temp.u(n), jsonb_build_object('username', 'e' || n) from generate_series(80, 86) n;
-- u80 = white, u81 = black, u82 = spectator, u83 = blocked by u81, u84/u85 = other
insert into public.games (id, white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, is_public, white_ms, black_ms, started_at)
values ('11111111-1111-1111-1111-111111111111', pg_temp.u(80), pg_temp.u(81), 'active', 'blitz', 300, 0, false, true, 300000, 300000, now());
insert into public.games (id, white_id, black_id, status, time_kind, base_seconds, increment_seconds, rated, is_public, white_ms, black_ms, started_at)
values ('22222222-2222-2222-2222-222222222222', pg_temp.u(80), pg_temp.u(81), 'active', 'blitz', 300, 0, false, false, 300000, 300000, now());

-- ═════════════ emotes ═════════════
select pg_temp.act_as(pg_temp.u(80));
select public.send_emote('11111111-1111-1111-1111-111111111111', 'hello');
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'good_move')$$, 'two emotes within 2 seconds are refused');
select pg_temp.must_fail($$insert into public.game_emotes (game_id, sender_id, emote) values ('11111111-1111-1111-1111-111111111111', auth.uid(), 'hello')$$, 'emotes cannot be inserted directly');
select pg_temp.act_as_admin();
update public.game_emotes set created_at = now() - interval '1 minute';
select pg_temp.act_as(pg_temp.u(80));
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'you are rubbish')$$, 'free text is not an emote');
delete from public.game_emotes;
select pg_temp.act_as_admin();
select pg_temp.expect((select count(*) from public.game_emotes), 1::bigint, 'players cannot delete emotes (no policy)');
select pg_temp.act_as(pg_temp.u(80));
select pg_temp.act_as(pg_temp.u(82));
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'hello')$$, 'a spectator cannot send emotes');
select pg_temp.expect((select count(*) from public.game_emotes), 1::bigint, 'a spectator can see emotes in a public game');
select pg_temp.act_as(pg_temp.u(80));
select public.send_emote('22222222-2222-2222-2222-222222222222', 'good_luck');
select pg_temp.act_as(pg_temp.u(82));
select pg_temp.expect((select count(*) from public.game_emotes where game_id = '22222222-2222-2222-2222-222222222222'), 0::bigint, 'a spectator cannot see emotes in a private game');
select pg_temp.act_as(pg_temp.u(81));
select pg_temp.expect((select count(*) from public.game_emotes), 2::bigint, 'the opponent sees both');
-- blocks
select pg_temp.act_as_admin();
update public.game_emotes set created_at = now() - interval '1 minute';
select pg_temp.act_as(pg_temp.u(81));
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.u(81), pg_temp.u(80));
select pg_temp.expect((select count(*) from public.game_emotes), 0::bigint, 'emotes from someone you blocked are hidden');
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'thanks')$$, 'cannot send to someone you blocked');
select pg_temp.act_as(pg_temp.u(80));
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'thanks')$$, 'cannot send to someone who blocked you');
select pg_temp.act_as_admin();
delete from public.blocks;
-- per-game cap
insert into public.game_emotes (game_id, sender_id, emote, created_at)
select '11111111-1111-1111-1111-111111111111', pg_temp.u(80), 'hello', now() - interval '5 minutes' from generate_series(1, 29);
select pg_temp.act_as(pg_temp.u(80));
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'thanks')$$, 'the per-game emote cap applies');
-- finished games
select pg_temp.act_as_admin();
update public.games set status = 'finished', result = 'white', end_reason = 'resignation', ended_at = now() where id = '22222222-2222-2222-2222-222222222222';
select pg_temp.act_as(pg_temp.u(81));
select public.send_emote('22222222-2222-2222-2222-222222222222', 'good_game');
select pg_temp.act_as_admin();
update public.games set ended_at = now() - interval '1 hour' where id = '22222222-2222-2222-2222-222222222222';
update public.game_emotes set created_at = now() - interval '1 minute';
select pg_temp.act_as(pg_temp.u(81));
select pg_temp.must_fail($$select public.send_emote('22222222-2222-2222-2222-222222222222', 'good_game')$$, 'no emotes long after the game ended');
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.send_emote('11111111-1111-1111-1111-111111111111', 'hello')$$, 'signed-out visitors cannot send emotes');

-- ═════════════ clubs ═════════════
select pg_temp.act_as(pg_temp.u(80));
select public.create_club('Night Owls', 'We play after midnight.');
select pg_temp.expect((select count(*) from public.clubs where name = 'Night Owls'), 1::bigint, 'a club is created');
select pg_temp.expect((select count(*) from public.club_members where user_id = pg_temp.u(80)), 1::bigint, 'the owner is a member');
select pg_temp.must_fail($$select public.create_club('night owls', '')$$, 'club names are unique ignoring case');
select pg_temp.must_fail($$select public.create_club('ab', '')$$, 'too-short club name');
select pg_temp.must_fail($$select public.create_club('<script>', '')$$, 'markup in a club name');
select pg_temp.must_fail($$select public.create_club('Admin', '')$$, 'reserved names follow the username rules');
select pg_temp.must_fail($$insert into public.clubs (name, owner_id) values ('Sneaky', auth.uid())$$, 'clubs cannot be inserted directly');
select pg_temp.must_fail($$insert into public.club_members (club_id, user_id) select id, auth.uid() from public.clubs$$, 'membership cannot be inserted directly');
update public.clubs set owner_id = pg_temp.u(81), name = 'Hijacked';
select pg_temp.expect((select count(*) from public.clubs where name = 'Night Owls' and owner_id = pg_temp.u(80)), 1::bigint, 'clubs cannot be updated directly (no policy)');
select public.create_club('Club Two', '');
select public.create_club('Club Three', '');
select pg_temp.must_fail($$select public.create_club('Club Four', '')$$, 'at most 3 clubs per owner');

select pg_temp.act_as(pg_temp.u(81));
select public.join_club((select id from public.clubs where name = 'Night Owls'));
select public.join_club((select id from public.clubs where name = 'Night Owls'));
select pg_temp.expect((select count(*) from public.club_members m join public.clubs c on c.id = m.club_id where c.name = 'Night Owls'), 2::bigint, 'joining twice does not duplicate');
select pg_temp.must_fail($$select public.remove_club_member((select id from public.clubs where name = 'Night Owls'), pg_temp.u(80))$$, 'a member cannot remove people');
select pg_temp.must_fail($$select public.delete_club((select id from public.clubs where name = 'Night Owls'))$$, 'a member cannot delete the club');
select pg_temp.must_fail($$select public.join_club(gen_random_uuid())$$, 'joining a club that does not exist fails');

-- standings: rapid rating, best first
select pg_temp.act_as_admin();
update public.ratings set rating = 1700, games = 12 where user_id = pg_temp.u(81) and kind = 'rapid';
update public.ratings set rating = 1300, games = 3 where user_id = pg_temp.u(80) and kind = 'rapid';
select pg_temp.act_as(pg_temp.u(82));
select pg_temp.expect((select username from public.club_standings((select id from public.clubs where name = 'Night Owls')) limit 1), 'e81', 'standings put the highest rated member first');
select pg_temp.expect((select count(*) from public.club_standings((select id from public.clubs where name = 'Night Owls')) where is_owner), 1::bigint, 'standings mark the owner');

select pg_temp.act_as(pg_temp.u(81));
select public.leave_club((select id from public.clubs where name = 'Night Owls'));
select pg_temp.expect((select count(*) from public.club_members m join public.clubs c on c.id = m.club_id where c.name = 'Night Owls'), 1::bigint, 'a member can leave');
select pg_temp.act_as(pg_temp.u(80));
select pg_temp.must_fail($$select public.leave_club((select id from public.clubs where name = 'Night Owls'))$$, 'the owner cannot leave');
select pg_temp.act_as(pg_temp.u(81));
select public.join_club((select id from public.clubs where name = 'Night Owls'));
select pg_temp.act_as(pg_temp.u(80));
select public.remove_club_member((select id from public.clubs where name = 'Night Owls'), pg_temp.u(81));
select pg_temp.expect((select count(*) from public.club_members m join public.clubs c on c.id = m.club_id where c.name = 'Night Owls'), 1::bigint, 'the owner can remove a member');
select pg_temp.must_fail($$select public.remove_club_member((select id from public.clubs where name = 'Night Owls'), pg_temp.u(80))$$, 'the owner cannot be removed');

-- membership cap
select pg_temp.act_as_admin();
insert into public.clubs (name, owner_id) select 'Filler ' || n, pg_temp.u(84) from generate_series(1, 9) n;
insert into public.club_members (club_id, user_id) select id, pg_temp.u(85) from public.clubs where name like 'Filler %';
insert into public.club_members (club_id, user_id) select id, pg_temp.u(85) from public.clubs where name = 'Club Two';
select pg_temp.act_as(pg_temp.u(85));
select pg_temp.must_fail($$select public.join_club((select id from public.clubs where name = 'Night Owls'))$$, 'at most 10 clubs per player');

-- admin and owner deletion
select pg_temp.act_as(pg_temp.u(81));
select pg_temp.must_fail($$select public.delete_club((select id from public.clubs where name = 'Club Two'))$$, 'strangers cannot delete a club');
select pg_temp.act_as(pg_temp.u(80));
select public.delete_club((select id from public.clubs where name = 'Club Two'));
select pg_temp.expect((select count(*) from public.clubs where name = 'Club Two'), 0::bigint, 'the owner can delete the club');
select pg_temp.expect((select count(*) from public.club_members where user_id = pg_temp.u(85)), 9::bigint, 'deleting a club removes its members');
select pg_temp.act_as_admin();
insert into public.admins (user_id) values (pg_temp.u(86));
select pg_temp.act_as(pg_temp.u(86));
select public.delete_club((select id from public.clubs where name = 'Club Three'));
select pg_temp.expect((select count(*) from public.clubs where name = 'Club Three'), 0::bigint, 'an admin can delete any club');

-- permissions
select pg_temp.act_as_anon();
select pg_temp.must_fail($$select public.create_club('Anon Club', '')$$, 'signed-out visitors cannot create clubs');
select pg_temp.ok((select count(*) from public.clubs) >= 1, 'anyone can read the club list');

rollback;
