-- Reject stale publication changes, including a stale tab attempting to republish a hidden item.
drop function public.set_object_publication(text,boolean,text,text,text);
create function public.set_object_publication(p_object_id text, p_expected_updated_at timestamptz, p_visible boolean, p_public_name text, p_public_description text, p_public_location text)
returns void language plpgsql security definer set search_path=public as $$
declare holder uuid; current_version timestamptz;
begin
  if auth.uid() is null or public.app_role() is null then raise exception 'Active account required' using errcode='42501'; end if;
  if p_visible is null then raise exception 'Visibility is required'; end if;
  select custodian_id,updated_at into holder,current_version from public.object_publications where object_id=p_object_id for update;
  if holder is null or not exists(select 1 from public.profiles where id=holder and auth_id=auth.uid() and status='Active') then
    raise exception 'Only the assigned item holder may change public visibility' using errcode='42501';
  end if;
  if p_expected_updated_at is null or current_version is distinct from p_expected_updated_at then raise exception 'Public settings changed. Refresh and review before saving.'; end if;
  if p_visible and nullif(btrim(p_public_name),'') is null then raise exception 'A public name is required'; end if;
  if p_public_location is null or p_public_location not in ('In museum for viewing', 'In storage', 'Not specified') then raise exception 'Choose a general public location'; end if;
  if char_length(coalesce(p_public_name,'')) > 200 or char_length(coalesce(p_public_description,'')) > 1200 then raise exception 'Public text is too long'; end if;
  update public.object_publications set visible=p_visible, public_name=nullif(btrim(p_public_name),''),
    public_description=nullif(btrim(p_public_description),''), public_location=p_public_location, updated_at=clock_timestamp()
  where object_id=p_object_id;
end $$;
revoke all on function public.set_object_publication(text,timestamptz,boolean,text,text,text) from public,anon,authenticated;
grant execute on function public.set_object_publication(text,timestamptz,boolean,text,text,text) to authenticated;
