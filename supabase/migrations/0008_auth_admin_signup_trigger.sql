-- Supabase Auth runs as supabase_auth_admin and must be able to execute the sign-up trigger function,
-- otherwise creating an account fails. (Already applied to the live project; kept here for parity.)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.handle_new_user() to supabase_auth_admin';
  end if;
end $$;
