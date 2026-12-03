-- Ensure new requests belong to the authenticated user's active profile.
drop policy if exists requests_insert on public.requests;
create policy requests_insert on public.requests for insert to authenticated
with check (
  public.can_edit() and exists (
    select 1 from public.profiles p
    where p.id = requests.user_id and p.auth_id = auth.uid() and p.status = 'Active'
      and requests.requested_by = coalesce(nullif(p.full_name, ''), p.email)
  ) and status = 'pending'
);

-- The review and creation must commit together: neither a false approval nor
-- a duplicated object should result if another admin reviews simultaneously.
create or replace function public.approve_object_request(request_id text)
returns text language plpgsql security definer set search_path = public as $$
declare req public.requests%rowtype; object_id text; object_name text;
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  select * into req from public.requests where id = request_id for update;
  if not found or req.status <> 'pending' or req.type <> 'New accession record' or jsonb_typeof(req.object_data) <> 'object' then
    raise exception 'Request is missing, already reviewed or not a new object request';
  end if;
  object_id := nullif(btrim(req.object_data->>'id'), '');
  object_name := nullif(btrim(req.object_data->>'name'), '');
  if object_id is null or object_name is null then raise exception 'Request must include an object ID and name'; end if;
  insert into public.objects (id, name, detail, collection, location, condition, status)
  values (object_id, object_name, req.object_data->>'detail', req.object_data->>'collection', req.object_data->>'location', req.object_data->>'condition', coalesce(nullif(req.object_data->>'status',''), 'In storage'));
  update public.requests set status = 'approved' where id = request_id;
  return object_id;
end $$;
revoke all on function public.approve_object_request(text) from public, anon;
grant execute on function public.approve_object_request(text) to authenticated;
