-- Username filter: offensive and impersonating names are refused by the database; innocent look-alikes are not.
begin;

create function pg_temp.is_ok(name text, wanted text, label text) returns void language plpgsql as $$
declare got text := public.username_status(name);
begin
  if got is distinct from wanted then raise exception 'FAIL: % -> % (wanted %)', label, got, wanted; end if;
  raise notice 'PASS: % (% -> %)', label, name, got;
end $$;

reset role;

-- fine names, including words that merely CONTAIN short blocked terms
select pg_temp.is_ok(n, 'ok', 'allowed') from unnest(array[
  'Chessmaster', 'Cassandra', 'grapefruit', 'classic_player', 'Hancock', 'Nazir', 'Niger_fan', 'Fukuda', 'Torpedo',
  'Milford', 'Dickens', 'Pebble', 'knight_rider', 'Sh1ft', 'bishop_pair', 'Assad', 'Therapist', 'Analyst', 'Passion', 'sussex_chess',
  'Lynch', 'Crisis', 'Raccoon', 'Spice', 'Pedometer', 'Titan', 'Cocktail', 'Peacock'
]) as n;

-- offensive names, with the usual tricks
select pg_temp.is_ok(n, 'offensive', 'blocked') from unnest(array[
  'fuck', 'F_u_c_k', 'fuuuuck', 'sh1t', 'shithead', 'xX_n1gg3r_Xx', 'AssHole', 'a55hole', 'DICK123', 'dick', 'ass', 'a_s_s',
  'Hitler88', 'iamnazi', 'kys', 'PussySlayer', 'b1tch', 'cunt_lord', 'HeilHitler', 'porn_king', 'rapist99', 'fag', 'w4nker', 'TheWhore',
  'killyourself', 'x1488x'
]) as n;

-- impersonation and staff-like names
select pg_temp.is_ok(n, 'reserved', 'reserved') from unnest(array[
  'admin', 'Admin_Bob', 'ADMINISTRATOR', 'moderator1', 'mod', 'Staff', 'chessmatey', 'chessmatey_official', 'xchessmateyx', 'Stockfish', 'official', 'support'
]) as n;

-- format
select pg_temp.is_ok(n, 'invalid', 'bad format') from unnest(array['ab', 'has space', 'way_too_long_username_here_1', 'emoji😀name', null]) as n;

-- taken names are reported as taken (case-insensitive)
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000c1', '{"username":"RealPlayer"}');
select pg_temp.is_ok('realplayer', 'taken', 'taken');
select pg_temp.is_ok('RealPlayer2', 'ok', 'free');

-- sign-up with a bad name falls back to a generated one instead of failing
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c2', '{"username":"fuck_you"}'),
  ('00000000-0000-0000-0000-0000000000c3', '{"username":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000c4', '{"username":"Goodname"}');
do $$ begin
  if (select username from public.profiles where id = '00000000-0000-0000-0000-0000000000c2') !~ '^player_' then raise exception 'FAIL: offensive sign-up name not replaced'; end if;
  raise notice 'PASS: offensive sign-up name replaced by a generated one';
  if (select username from public.profiles where id = '00000000-0000-0000-0000-0000000000c3') !~ '^player_' then raise exception 'FAIL: reserved sign-up name not replaced'; end if;
  raise notice 'PASS: reserved sign-up name replaced by a generated one';
  if (select username from public.profiles where id = '00000000-0000-0000-0000-0000000000c4') <> 'Goodname' then raise exception 'FAIL: good sign-up name changed'; end if;
  raise notice 'PASS: good sign-up name kept';
end $$;

-- renaming to a bad name is rejected by the trigger, even for the owner; a good rename works
do $$ begin
  begin
    update public.profiles set username = 'shit_stain' where id = '00000000-0000-0000-0000-0000000000c4';
    raise exception 'FAIL: rename to offensive name accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'username_not_allowed' then raise; end if;
    raise notice 'PASS: rename to offensive name rejected';
  end;
  update public.profiles set username = 'Better_Name' where id = '00000000-0000-0000-0000-0000000000c4';
  raise notice 'PASS: good rename accepted';
end $$;

-- direct inserts bypassing sign-up are refused too
do $$ begin
  begin
    insert into public.profiles (id, username) values ('00000000-0000-0000-0000-0000000000c9', 'nigger');
    raise exception 'FAIL: direct insert of offensive name accepted';
  exception when sqlstate 'P0001' then
    raise notice 'PASS: direct insert of offensive name rejected';
  end;
end $$;

-- bios: long unambiguous terms are refused, ordinary sentences are fine
do $$ begin
  update public.profiles set bio = 'I love the Sicilian and a good grapefruit. Assess the classic lines.' where id = '00000000-0000-0000-0000-0000000000c4';
  raise notice 'PASS: ordinary bio accepted';
  begin
    update public.profiles set bio = 'you are a motherfucker' where id = '00000000-0000-0000-0000-0000000000c4';
    raise exception 'FAIL: offensive bio accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'bio_not_allowed' then raise; end if;
    raise notice 'PASS: offensive bio rejected';
  end;
end $$;

-- clients cannot read or change the list
set local role authenticated;
do $$ begin
  begin
    perform count(*) from public.blocked_terms;
    raise exception 'FAIL: clients can read the blocklist';
  exception when insufficient_privilege then
    raise notice 'PASS: clients cannot read the blocklist';
  end;
end $$;
rollback;
