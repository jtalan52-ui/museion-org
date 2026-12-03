-- Public locations are holder-reviewed. If an object moves or changes status,
-- do not keep displaying a possibly stale location until the holder reviews it.
create function public.reset_public_location_on_object_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.location is distinct from new.location or old.status is distinct from new.status then
    update public.object_publications set public_location='Not specified', updated_at=clock_timestamp()
    where object_id=new.id and public_location <> 'Not specified';
  end if;
  return new;
end $$;
revoke all on function public.reset_public_location_on_object_change() from public,anon,authenticated;
create trigger reset_public_location after update of location,status on public.objects for each row execute function public.reset_public_location_on_object_change();
