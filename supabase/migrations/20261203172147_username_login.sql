-- Return an email only to the trusted Edge Function, never to an anonymous browser.
create or replace function public.resolve_login_username(login_username text)
returns text language sql stable security definer set search_path = public as $$
  select p.email from public.profiles p
  where lower(p.username) = lower(btrim(login_username))
    and p.status = 'Active' and p.auth_id is not null
  limit 1;
$$;
revoke all on function public.resolve_login_username(text) from public, anon, authenticated;
grant execute on function public.resolve_login_username(text) to service_role;

-- Keep existing email-only signup behavior but never silently change a
-- username explicitly selected at signup, including under a concurrent race.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(new.email);
  v_username text := lower(nullif(btrim(coalesce(new.raw_user_meta_data->>'username','')), ''));
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data->>'full_name','')), '');
  v_requested boolean := v_username is not null;
begin
  if v_email is null then return new; end if;
  if v_requested then
    if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'Invalid username'; end if;
    if exists (select 1 from public.profiles p where lower(p.username) = v_username
               and (p.auth_id is not null or lower(p.email) is distinct from v_email)) then
      raise exception 'Username is not available';
    end if;
  end if;
  update public.profiles p set auth_id = new.id, status = 'Active', full_name = coalesce(v_name, p.full_name),
    username = case when v_username is not null and not exists
      (select 1 from public.profiles x where x.id <> p.id and lower(x.username) = v_username)
      then v_username else coalesce(nullif(p.username,''), v_username, split_part(v_email,'@',1)) end
  where lower(p.email) = v_email and p.auth_id is null;
  if found then return new; end if;
  v_username := coalesce(v_username, split_part(v_email,'@',1));
  begin
    insert into public.profiles (id, auth_id, full_name, username, email, role, access, status)
    values (gen_random_uuid(), new.id, coalesce(v_name, v_email), v_username, v_email, 'Researcher', 'All collections', 'Active');
  exception when unique_violation then
    if v_requested then raise exception 'Username is not available'; end if;
    insert into public.profiles (id, auth_id, full_name, username, email, role, access, status)
    values (gen_random_uuid(), new.id, coalesce(v_name, v_email), v_username || '_' || substr(replace(new.id::text,'-',''),1,4), v_email, 'Researcher', 'All collections', 'Active');
  end;
  return new;
end;
$$;
