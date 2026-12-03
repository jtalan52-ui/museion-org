-- Private-by-default item photos. Only assigned holders can attach/share photos.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('object-photos','object-photos',false,5242880,array['image/jpeg','image/png','image/webp']);
alter table public.object_publications add column photo_path text, add column photo_shared boolean not null default false;
create policy object_photo_upload on storage.objects for insert to authenticated with check (
 bucket_id='object-photos' and public.app_role() is not null and (storage.foldername(name))[1]=auth.uid()::text
);
create policy object_photo_private_read on storage.objects for select to authenticated using (
 bucket_id='object-photos' and exists(select 1 from public.object_publications p where p.photo_path=storage.objects.name and (public.is_admin() or exists(select 1 from public.profiles u where u.id=p.custodian_id and u.auth_id=auth.uid() and u.status='Active')))
);
create function public.update_object_photo(p_object_id text,p_expected_updated_at timestamptz,p_photo_path text,p_share boolean)
returns void language plpgsql security definer set search_path=public as $$
declare pub public.object_publications%rowtype;
begin
 if public.app_role() is null or p_share is null then raise exception 'Active account and decision required' using errcode='42501'; end if;
 select * into pub from public.object_publications where object_id=p_object_id for update;
 if not found or not exists(select 1 from public.profiles where id=pub.custodian_id and auth_id=auth.uid() and status='Active') then raise exception 'Only the assigned holder can manage this photo' using errcode='42501'; end if;
 if pub.updated_at is distinct from p_expected_updated_at or p_expected_updated_at is null then raise exception 'Item sharing settings changed. Refresh and try again.'; end if;
 if p_photo_path is distinct from pub.photo_path and (p_photo_path is null or split_part(p_photo_path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='object-photos' and name=p_photo_path)) then raise exception 'Upload the photo before attaching it'; end if;
 if p_share and p_photo_path is null then raise exception 'Upload a photo before sharing it'; end if;
 update public.object_publications set photo_path=p_photo_path,photo_shared=p_share,updated_at=clock_timestamp() where object_id=p_object_id;
end $$;
revoke all on function public.update_object_photo(text,timestamptz,text,boolean) from public,anon,authenticated;
grant execute on function public.update_object_photo(text,timestamptz,text,boolean) to authenticated;

-- Holder changes and account deactivation revoke the previous photo's public consent.
create function public.revoke_photo_on_holder_change() returns trigger language plpgsql security definer set search_path=public as $$
begin if old.custodian_id is distinct from new.custodian_id then new.photo_shared=false; end if; return new; end $$;
revoke all on function public.revoke_photo_on_holder_change() from public,anon,authenticated;
create trigger revoke_photo_on_holder_change before update of custodian_id on public.object_publications for each row execute function public.revoke_photo_on_holder_change();
create or replace function public.revoke_publications_on_holder_change() returns trigger language plpgsql security definer set search_path=public as $$
begin if (old.status is distinct from new.status and new.status<>'Active') or old.auth_id is distinct from new.auth_id then update public.object_publications set visible=false,photo_shared=false,updated_at=clock_timestamp() where custodian_id=new.id and (visible or photo_shared); end if; return new; end $$;

-- No storage paths, internal IDs or private object fields are returned publicly.
drop function public.public_collection();
create function public.public_collection() returns table(public_id uuid,public_name text,public_description text,public_location text,photo_available boolean)
language sql stable security definer set search_path=public as $$
 select op.public_id,op.public_name,op.public_description,op.public_location,(op.photo_shared and op.photo_path is not null)
 from public.object_publications op join public.profiles p on p.id=op.custodian_id
 where op.visible and p.status='Active' and p.auth_id is not null order by op.public_name,op.public_id;
$$;
revoke all on function public.public_collection() from public,anon,authenticated;
grant execute on function public.public_collection() to anon,authenticated;
create function public.public_photo_path(p_public_id uuid) returns text language sql stable security definer set search_path=public as $$
 select op.photo_path from public.object_publications op join public.profiles p on p.id=op.custodian_id
 where op.public_id=p_public_id and op.visible and op.photo_shared and p.status='Active' and p.auth_id is not null;
$$;
revoke all on function public.public_photo_path(uuid) from public,anon,authenticated;
grant execute on function public.public_photo_path(uuid) to service_role;
