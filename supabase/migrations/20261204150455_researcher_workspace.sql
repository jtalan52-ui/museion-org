-- Researcher accounts use only the public collection and member notices.
-- Preserve every existing item and holder; stop rather than strand a holder.
lock table public.profiles, public.object_publications in share row exclusive mode;
do $$ begin
 if exists (select 1 from public.object_publications op join public.profiles p on p.id=op.custodian_id where p.role='Researcher') then
  raise exception 'A Researcher still holds an object. Change their role or reassign the object before enabling the Researcher workspace.';
 end if;
end $$;

create function public.guard_holder_role() returns trigger language plpgsql security definer set search_path=public as $$
declare holder public.profiles%rowtype;
begin
 if new.custodian_id is not null and (tg_op='INSERT' or new.custodian_id is distinct from old.custodian_id) then
  select * into holder from public.profiles where id=new.custodian_id for update;
  if not found or holder.status<>'Active' or holder.auth_id is null or holder.role='Researcher' then
   raise exception 'Assign an active collection staff member or administrator as holder';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_holder_role() from public,anon,authenticated;
create trigger guard_holder_role before insert or update of custodian_id on public.object_publications for each row execute function public.guard_holder_role();

create function public.prevent_holder_researcher_role() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.role='Researcher' and old.role is distinct from new.role and exists(select 1 from public.object_publications where custodian_id=old.id) then
  raise exception 'Reassign this person’s objects before changing their role to Researcher.';
 end if;
 return new;
end $$;
revoke all on function public.prevent_holder_researcher_role() from public,anon,authenticated;
create trigger prevent_holder_researcher_role before update of role on public.profiles for each row execute function public.prevent_holder_researcher_role();

create or replace function public.can_access_object(p_object_id text) returns boolean language sql stable security definer set search_path=public as $$
 select public.is_admin() or (public.can_edit() and exists(select 1 from public.object_publications op join public.profiles p on p.id=op.custodian_id where op.object_id=p_object_id and p.auth_id=auth.uid() and p.status='Active'));
$$;
drop policy publication_holder_or_admin_read on public.object_publications;
create policy publication_holder_or_admin_read on public.object_publications for select to authenticated using (
 public.is_admin() or (public.can_edit() and exists(select 1 from public.profiles p where p.id=custodian_id and p.auth_id=auth.uid() and p.status='Active'))
);
drop policy object_photo_upload on storage.objects;
create policy object_photo_upload on storage.objects for insert to authenticated with check (bucket_id='object-photos' and public.can_edit() and (storage.foldername(name))[1]=auth.uid()::text);
drop policy object_photo_private_read on storage.objects;
create policy object_photo_private_read on storage.objects for select to authenticated using (
 bucket_id='object-photos' and public.can_edit() and exists(select 1 from public.object_publications p where p.photo_path=storage.objects.name and (public.is_admin() or exists(select 1 from public.profiles u where u.id=p.custodian_id and u.auth_id=auth.uid() and u.status='Active')))
);
drop policy requests_select on public.requests;
create policy requests_select on public.requests for select to authenticated using (public.is_admin() or (public.can_edit() and exists(select 1 from public.profiles p where p.id=requests.user_id and p.auth_id=auth.uid() and p.status='Active')));
drop policy reports_select on public.reports;
create policy reports_select on public.reports for select to authenticated using (public.is_admin() or (public.can_edit() and owner_auth_id=auth.uid()));
drop policy reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated with check (public.can_edit() and owner_auth_id=auth.uid());

-- Lock the chosen profile before assignment to serialize with role changes.
create or replace function public.assign_object_holder(p_object_id text,p_holder_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare current_holder uuid;
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if not exists(select 1 from public.objects where id=p_object_id) then raise exception 'Object not found'; end if;
 if p_holder_id is not null then
  perform 1 from public.profiles where id=p_holder_id and status='Active' and auth_id is not null and role<>'Researcher' for update;
  if not found then raise exception 'Choose an active collection staff member or administrator'; end if;
 end if;
 insert into public.object_publications(object_id) values(p_object_id) on conflict(object_id) do nothing;
 select custodian_id into current_holder from public.object_publications where object_id=p_object_id for update;
 if current_holder is distinct from p_holder_id then update public.object_publications set custodian_id=p_holder_id,visible=false,updated_at=clock_timestamp() where object_id=p_object_id; end if;
end $$;

-- If an applicant is now a Researcher, approval creates an unassigned object.
create or replace function public.approve_object_request(request_id text) returns text language plpgsql security definer set search_path=public as $$
declare req public.requests%rowtype; v_object_id text; object_name text; holder_id uuid;
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 select * into req from public.requests where id=request_id for update;
 if not found or req.status<>'pending' or req.type<>'New accession record' or jsonb_typeof(req.object_data)<>'object' then raise exception 'Request is missing, already reviewed or not a new object request'; end if;
 v_object_id:=nullif(btrim(req.object_data->>'id'),''); object_name:=nullif(btrim(req.object_data->>'name'),'');
 if v_object_id is null or object_name is null then raise exception 'Request must include an object ID and name'; end if;
 insert into public.objects(id,name,detail,collection,location,condition,status) values(v_object_id,object_name,req.object_data->>'detail',req.object_data->>'collection',req.object_data->>'location',req.object_data->>'condition',coalesce(nullif(req.object_data->>'status',''),'In storage'));
 select p.id into holder_id from public.profiles p where p.id=req.user_id and p.status='Active' and p.auth_id is not null and p.role<>'Researcher' for update;
 if holder_id is not null then insert into public.object_publications(object_id,custodian_id) values(v_object_id,holder_id); end if;
 update public.requests set status='approved', object_id=v_object_id where id=request_id;
 return v_object_id;
end $$;
