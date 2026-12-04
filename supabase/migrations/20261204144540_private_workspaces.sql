-- The assigned holder is the source of truth for private object access.
-- Existing records are preserved; unassigned objects are administrator-only.
create function public.can_access_object(p_object_id text) returns boolean
language sql stable security definer set search_path=public as $$
 select public.is_admin() or (public.app_role() is not null and exists (
   select 1 from public.object_publications op join public.profiles p on p.id=op.custodian_id
   where op.object_id=p_object_id and p.auth_id=auth.uid() and p.status='Active'
 ));
$$;
revoke all on function public.can_access_object(text) from public,anon,authenticated;
grant execute on function public.can_access_object(text) to authenticated;
drop policy objects_select on public.objects;
create policy objects_select on public.objects for select to authenticated using (public.can_access_object(id));
drop policy objects_update on public.objects;
create policy objects_update on public.objects for update to authenticated using (public.can_edit() and public.can_access_object(id)) with check (public.can_edit() and public.can_access_object(id));

drop policy object_movements_read on public.object_movements;
create policy object_movements_read on public.object_movements for select to authenticated using (public.can_access_object(object_id));
drop policy object_movements_insert on public.object_movements;
create policy object_movements_insert on public.object_movements for insert to authenticated with check (public.can_edit() and public.can_access_object(object_id) and (moved_by is null or moved_by=auth.uid()));
drop policy object_conditions_read on public.object_condition_records;
create policy object_conditions_read on public.object_condition_records for select to authenticated using (public.can_access_object(object_id));
drop policy object_conditions_insert on public.object_condition_records;
create policy object_conditions_insert on public.object_condition_records for insert to authenticated with check (public.can_edit() and public.can_access_object(object_id) and (recorded_by is null or recorded_by=auth.uid()));

-- Requests belong to the requesting profile; administrators review them.
drop policy requests_select on public.requests;
create policy requests_select on public.requests for select to authenticated using (public.is_admin() or (public.app_role() is not null and exists(select 1 from public.profiles p where p.id=requests.user_id and p.auth_id=auth.uid() and p.status='Active')));
drop policy requests_insert on public.requests;
create policy requests_insert on public.requests for insert to authenticated with check (
 public.can_edit() and exists(select 1 from public.profiles p where p.id=requests.user_id and p.auth_id=auth.uid() and p.status='Active' and requests.requested_by=coalesce(nullif(p.full_name,''),p.email))
 and status='pending' and (object_id is null or public.can_access_object(object_id))
);

-- Approved accession requests are assigned to their active requester. No existing
-- ownership is guessed or changed. Old unlinked requests create unassigned items.
create or replace function public.approve_object_request(request_id text) returns text language plpgsql security definer set search_path=public as $$
declare req public.requests%rowtype; v_object_id text; object_name text; holder_id uuid;
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 select * into req from public.requests where id=request_id for update;
 if not found or req.status<>'pending' or req.type<>'New accession record' or jsonb_typeof(req.object_data)<>'object' then raise exception 'Request is missing, already reviewed or not a new object request'; end if;
 v_object_id:=nullif(btrim(req.object_data->>'id'),''); object_name:=nullif(btrim(req.object_data->>'name'),'');
 if v_object_id is null or object_name is null then raise exception 'Request must include an object ID and name'; end if;
 insert into public.objects(id,name,detail,collection,location,condition,status) values(v_object_id,object_name,req.object_data->>'detail',req.object_data->>'collection',req.object_data->>'location',req.object_data->>'condition',coalesce(nullif(req.object_data->>'status',''),'In storage'));
 select p.id into holder_id from public.profiles p where p.id=req.user_id and p.status='Active' and p.auth_id is not null;
 if holder_id is not null then insert into public.object_publications(object_id,custodian_id) values(v_object_id,holder_id); end if;
 update public.requests set status='approved', object_id=v_object_id where id=request_id;
 return v_object_id;
end $$;

-- Reports have a non-spoofable owner for new records. Historical reports with
-- unknown owners remain intact and visible only to administrators.
alter table public.reports add column owner_auth_id uuid references auth.users(id) on delete set null;
alter table public.reports alter column owner_auth_id set default auth.uid();
drop policy reports_select on public.reports;
create policy reports_select on public.reports for select to authenticated using (public.is_admin() or (public.app_role() is not null and owner_auth_id=auth.uid()));
drop policy reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated with check (public.app_role() is not null and owner_auth_id=auth.uid());

-- Museum-wide asset, location and configuration tables contain private details.
-- Only administrators can see them; user location screens derive from own objects.
drop policy assets_active_read on public.assets;
create policy assets_admin_read on public.assets for select to authenticated using (public.is_admin());
drop policy categories_active_read on public.categories;
create policy categories_admin_read on public.categories for select to authenticated using (public.is_admin());
drop policy locations_active_read on public.locations;
create policy locations_admin_read on public.locations for select to authenticated using (public.is_admin());
drop policy movements_active_read on public.movements;
create policy movements_admin_read on public.movements for select to authenticated using (public.is_admin());
drop policy condition_records_active_read on public.condition_records;
create policy condition_records_admin_read on public.condition_records for select to authenticated using (public.is_admin());
drop policy settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated using (public.is_admin());
