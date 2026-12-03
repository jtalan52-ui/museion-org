-- Per-username throttle. Bucket hashes contain no passwords or email addresses.
create schema if not exists private;
create table if not exists private.username_login_limits (
  bucket text primary key,
  window_started timestamptz not null,
  attempts integer not null
);
revoke all on schema private from public, anon, authenticated;
revoke all on private.username_login_limits from public, anon, authenticated;
create or replace function public.allow_username_login(login_username text)
returns boolean language plpgsql security definer set search_path = public, private as $$
declare tries integer;
begin
  if login_username is null or length(btrim(login_username)) not between 1 and 128 then return false; end if;
  if random() < 0.01 then delete from private.username_login_limits where window_started < now() - interval '1 day'; end if;
  insert into private.username_login_limits (bucket, window_started, attempts)
  values (md5(lower(btrim(login_username))), now(), 1)
  on conflict (bucket) do update set
    window_started = case when private.username_login_limits.window_started < now() - interval '10 minutes' then now() else private.username_login_limits.window_started end,
    attempts = case when private.username_login_limits.window_started < now() - interval '10 minutes' then 1 else private.username_login_limits.attempts + 1 end
  returning attempts into tries;
  return tries <= 10;
end;
$$;
revoke all on function public.allow_username_login(text) from public, anon, authenticated;
grant execute on function public.allow_username_login(text) to service_role;
