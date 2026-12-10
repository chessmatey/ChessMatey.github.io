-- 1. Pin search_path on the pure helper functions (Supabase security advisor: function_search_path_mutable).
alter function public.assert_time_control(integer, integer) set search_path = public, pg_temp;
alter function public.glicko_f(double precision, double precision, double precision, double precision, double precision, double precision) set search_path = public, pg_temp;
alter function public.glicko2_update(double precision, double precision, double precision, double precision, double precision, double precision, double precision) set search_path = public, pg_temp;
alter function public.kind_for(integer, integer) set search_path = public, pg_temp;
alter function public.new_room_code() set search_path = public, pg_temp;
alter function public.server_time() set search_path = public, pg_temp;
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.side_can_mate(text, text) set search_path = public, pg_temp;

-- 2. Finish abandoned games and stale puzzle battles every minute. Only where pg_cron exists
--    (Supabase has it; the plain-Postgres test database does not, so this block is skipped there).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobname) from cron.job where jobname in ('chessmatey-sweep-games', 'chessmatey-sweep-battles');
    perform cron.schedule('chessmatey-sweep-games', '* * * * *', 'select public.sweep_games()');
    perform cron.schedule('chessmatey-sweep-battles', '* * * * *', 'select public.sweep_battles()');
  end if;
end $$;
