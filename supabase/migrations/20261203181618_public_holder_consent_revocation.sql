-- Deactivating or relinking a holder revokes public visibility. Reactivation
-- requires the holder to opt in again rather than publishing automatically.
create function public.revoke_publications_on_holder_change() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if (old.status is distinct from new.status and new.status <> 'Active') or old.auth_id is distinct from new.auth_id then
    update public.object_publications set visible=false, updated_at=clock_timestamp() where custodian_id=new.id and visible;
  end if;
  return new;
end $$;
revoke all on function public.revoke_publications_on_holder_change() from public,anon,authenticated;
create trigger revoke_publications_on_holder_change after update of status,auth_id on public.profiles for each row execute function public.revoke_publications_on_holder_change();

create or replace function public.assign_object_holder(p_object_id text, p_holder_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare current_holder uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if not exists(select 1 from public.objects where id=p_object_id) then raise exception 'Object not found'; end if;
  if p_holder_id is not null and not exists(select 1 from public.profiles where id=p_holder_id and status='Active' and auth_id is not null) then raise exception 'Choose an active user with a linked account'; end if;
  insert into public.object_publications(object_id) values(p_object_id) on conflict (object_id) do nothing;
  select custodian_id into current_holder from public.object_publications where object_id=p_object_id for update;
  if current_holder is distinct from p_holder_id then
    update public.object_publications set custodian_id=p_holder_id,visible=false,updated_at=clock_timestamp() where object_id=p_object_id;
  end if;
end $$;
