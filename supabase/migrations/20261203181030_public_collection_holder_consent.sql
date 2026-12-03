-- Public catalogue entries contain only deliberately reviewed public fields.
-- Existing objects remain private until an assigned holder opts them in.
create table public.object_publications (
  object_id text primary key references public.objects(id) on delete cascade,
  public_id uuid not null default gen_random_uuid() unique,
  custodian_id uuid references public.profiles(id) on delete set null,
  visible boolean not null default false,
  public_name text,
  public_description text,
  public_location text not null default 'Not specified'
    check (public_location in ('In museum for viewing', 'In storage', 'Not specified')),
  updated_at timestamptz not null default now(),
  check (public_name is null or char_length(public_name) <= 200),
  check (public_description is null or char_length(public_description) <= 1200),
  check (not visible or nullif(btrim(public_name), '') is not null)
);
alter table public.object_publications enable row level security;
revoke all on public.object_publications from public, anon, authenticated;
grant select on public.object_publications to authenticated;
create policy publication_holder_or_admin_read on public.object_publications for select to authenticated using (
  public.is_admin() or exists (select 1 from public.profiles p where p.id=custodian_id and p.auth_id=auth.uid() and p.status='Active')
);

-- Admins may choose an active, linked holder, but cannot publish on their behalf.
-- Reassigning/unassigning an item always hides it until the new holder consents.
create function public.assign_object_holder(p_object_id text, p_holder_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare current_holder uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if not exists(select 1 from public.objects where id=p_object_id) then raise exception 'Object not found'; end if;
  if p_holder_id is not null and not exists(select 1 from public.profiles where id=p_holder_id and status='Active' and auth_id is not null) then raise exception 'Choose an active user with a linked account'; end if;
  insert into public.object_publications(object_id) values(p_object_id) on conflict (object_id) do nothing;
  select custodian_id into current_holder from public.object_publications where object_id=p_object_id for update;
  if current_holder is distinct from p_holder_id then
    update public.object_publications set custodian_id=p_holder_id,visible=false,updated_at=now() where object_id=p_object_id;
  end if;
end $$;

-- Only the currently assigned active holder can publish, change or hide it.
-- Public text is independent from private descriptions, locations and history.
create function public.set_object_publication(p_object_id text, p_visible boolean, p_public_name text, p_public_description text, p_public_location text)
returns void language plpgsql security definer set search_path=public as $$
declare holder uuid;
begin
  if auth.uid() is null or public.app_role() is null then raise exception 'Active account required' using errcode='42501'; end if;
  if p_visible is null then raise exception 'Visibility is required'; end if;
  select custodian_id into holder from public.object_publications where object_id=p_object_id for update;
  if holder is null or not exists(select 1 from public.profiles where id=holder and auth_id=auth.uid() and status='Active') then
    raise exception 'Only the assigned item holder may change public visibility' using errcode='42501';
  end if;
  if p_visible and nullif(btrim(p_public_name),'') is null then raise exception 'A public name is required'; end if;
  if p_public_location is null or p_public_location not in ('In museum for viewing', 'In storage', 'Not specified') then raise exception 'Choose a general public location'; end if;
  if char_length(coalesce(p_public_name,'')) > 200 or char_length(coalesce(p_public_description,'')) > 1200 then raise exception 'Public text is too long'; end if;
  update public.object_publications set visible=p_visible, public_name=nullif(btrim(p_public_name),''),
    public_description=nullif(btrim(p_public_description),''), public_location=p_public_location, updated_at=now()
  where object_id=p_object_id;
end $$;

-- The public endpoint cannot return private locations, internal notes, object IDs,
-- custodians, equipment or records that are not explicitly published.
create function public.public_collection()
returns table (public_id uuid, public_name text, public_description text, public_location text)
language sql stable security definer set search_path=public as $$
  select op.public_id,op.public_name,op.public_description,op.public_location
  from public.object_publications op join public.profiles p on p.id=op.custodian_id
  where op.visible and p.status='Active' and p.auth_id is not null
  order by op.public_name,op.public_id;
$$;
revoke all on function public.assign_object_holder(text,uuid) from public,anon,authenticated;
revoke all on function public.set_object_publication(text,boolean,text,text,text) from public,anon,authenticated;
revoke all on function public.public_collection() from public,anon,authenticated;
grant execute on function public.assign_object_holder(text,uuid) to authenticated;
grant execute on function public.set_object_publication(text,boolean,text,text,text) to authenticated;
grant execute on function public.public_collection() to anon,authenticated;
create function public.audit_publication_change() returns trigger language plpgsql security definer set search_path=public as $$
declare actor text; target_id text;
begin
  select coalesce(nullif(full_name,''), 'Unknown') into actor from public.profiles where auth_id=auth.uid() limit 1;
  if tg_op='DELETE' then target_id:=old.object_id; else target_id:=new.object_id; end if;
  insert into public.audit_log(event,target,category,user_name,result) values ('public catalogue ' || lower(tg_op),target_id,'data',coalesce(actor,'System'),'Success');
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.audit_publication_change() from public,anon,authenticated;
create trigger dashboard_audit after insert or update or delete on public.object_publications for each row execute function public.audit_publication_change();
alter publication supabase_realtime add table public.object_publications;
