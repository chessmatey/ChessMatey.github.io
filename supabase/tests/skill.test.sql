-- Sign-up skill level: starting ratings, whitelist fallback, and that clients cannot change it.
begin;

create function pg_temp.expect(actual double precision, wanted double precision, label text) returns void language plpgsql as $$
begin
  if actual is distinct from wanted then
    raise exception 'FAIL: % (got %, wanted %)', label, actual, wanted;
  end if;
  raise notice 'PASS: %', label;
end $$;

reset role;
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', '{"username":"skill_new","skill_level":"new"}'),
  ('00000000-0000-0000-0000-0000000000a2', '{"username":"skill_beg","skill_level":"beginner"}'),
  ('00000000-0000-0000-0000-0000000000a3', '{"username":"skill_cas","skill_level":"casual"}'),
  ('00000000-0000-0000-0000-0000000000a4', '{"username":"skill_lar","skill_level":"larper"}'),
  ('00000000-0000-0000-0000-0000000000a5', '{"username":"skill_tou","skill_level":"tournament"}'),
  ('00000000-0000-0000-0000-0000000000a6', '{"username":"skill_adv","skill_level":"advanced"}'),
  ('00000000-0000-0000-0000-0000000000a7', '{"username":"skill_none"}'),
  ('00000000-0000-0000-0000-0000000000a8', '{"username":"skill_bad","skill_level":"grandmaster"}'),
  ('00000000-0000-0000-0000-0000000000a9', '{"username":"skill_hack","skill_level":"tournament'' or 1=1 --"}'),
  ('00000000-0000-0000-0000-0000000000aa', '{"username":"skill_caps","skill_level":"  TOURNAMENT "}'),
  ('00000000-0000-0000-0000-0000000000ab', '{"username":"skill_num","skill_level":3000}');

-- every rating row for a user starts at the chosen level (all five kinds, rating and peak, rd 350)
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'blitz'), 400, 'new starts at 400');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a2' and kind = 'rapid'), 800, 'beginner starts at 800');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a3' and kind = 'bullet'), 1200, 'casual starts at 1200');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a4' and kind = 'classical'), 1200, 'larper starts at 1200 (same as casual)');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a5' and kind = 'puzzle'), 1500, 'tournament starts at 1500');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a6' and kind = 'blitz'), 1800, 'advanced starts at 1800');
select pg_temp.expect((select count(*) from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a5' and rating = 1500 and peak = 1500 and rd = 350 and games = 0)::double precision, 5, 'all five kinds seeded with rating=peak, rd 350, 0 games');

-- larper and casual are identical apart from the stored label
select pg_temp.expect((select count(*) from public.profiles where username = 'skill_lar' and skill_level = 'larper')::double precision, 1, 'larper label stored');
select pg_temp.expect((select count(*) from public.profiles where username = 'skill_cas' and skill_level = 'casual')::double precision, 1, 'casual label stored');

-- missing / unknown / hostile / wrong-type values fall back to casual and never break sign-up
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a7' and kind = 'blitz'), 1200, 'missing level -> 1200');
select pg_temp.expect((select count(*) from public.profiles where username = 'skill_none' and skill_level = 'casual')::double precision, 1, 'missing level -> casual label');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000a8' and kind = 'blitz'), 1200, 'unknown level -> 1200');
select pg_temp.expect((select count(*) from public.profiles where username = 'skill_hack' and skill_level = 'casual')::double precision, 1, 'injection string -> casual');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000aa' and kind = 'blitz'), 1500, 'case/whitespace tolerated');
select pg_temp.expect((select rating from public.ratings where user_id = '00000000-0000-0000-0000-0000000000ab' and kind = 'blitz'), 1200, 'numeric level -> 1200');

-- the DB itself rejects values outside the whitelist
do $$ begin
  begin
    update public.profiles set skill_level = 'grandmaster' where username = 'skill_cas';
  exception when check_violation then
    raise notice 'PASS (blocked): check constraint rejects unknown level';
    return;
  end;
  raise exception 'FAIL (was allowed): unknown level written';
end $$;

-- clients cannot change their own level (or the rating that came from it)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
set local role authenticated;
do $$ begin
  begin
    update public.profiles set skill_level = 'advanced' where id = '00000000-0000-0000-0000-0000000000a3';
  exception when others then
    raise notice 'PASS (blocked): client cannot update skill_level';
    return;
  end;
  raise exception 'FAIL (was allowed): client updated skill_level';
end $$;
do $$ begin
  begin
    update public.ratings set rating = 3000 where user_id = '00000000-0000-0000-0000-0000000000a3';
  exception when others then
    raise notice 'PASS (blocked): client cannot update rating';
    return;
  end;
  raise exception 'FAIL (was allowed): client updated rating';
end $$;
-- but it is readable (shown on the public profile)
select pg_temp.expect((select count(*) from public.profiles where skill_level = 'larper')::double precision, 1, 'skill_level is publicly readable');
-- and the helper / trigger functions are not callable by clients
do $$ begin
  begin
    perform public.skill_start_rating('advanced');
  exception when insufficient_privilege then
    raise notice 'PASS (blocked): clients cannot call skill_start_rating';
    return;
  end;
  raise exception 'FAIL (was allowed): skill_start_rating callable';
end $$;

rollback;
