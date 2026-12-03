-- Preserve existing data while giving the collection screens atomic history actions.
create or replace function public.record_object_movement(p_object_id text, p_expected_updated_at timestamptz, p_destination text, p_reason text)
returns void language plpgsql security invoker set search_path = public as $$
declare previous_location text;
begin
  if not public.can_edit() then raise exception 'Editor access required' using errcode='42501'; end if;
  if nullif(btrim(p_destination),'') is null then raise exception 'Destination is required'; end if;
  select location into previous_location from public.objects where id=p_object_id and updated_at=p_expected_updated_at for update;
  if not found then raise exception 'The object changed or is unavailable. Refresh and try again.'; end if;
  if previous_location is not distinct from btrim(p_destination) then raise exception 'Destination is already the current location'; end if;
  insert into public.object_movements(object_id,from_location,to_location,reason,moved_by)
  values (p_object_id,previous_location,btrim(p_destination),nullif(btrim(p_reason),''),auth.uid());
  update public.objects set location=btrim(p_destination) where id=p_object_id;
end $$;
create or replace function public.record_object_condition(p_object_id text, p_expected_updated_at timestamptz, p_condition text, p_notes text)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.can_edit() then raise exception 'Editor access required' using errcode='42501'; end if;
  if nullif(btrim(p_condition),'') is null then raise exception 'Condition is required'; end if;
  perform 1 from public.objects where id=p_object_id and updated_at=p_expected_updated_at for update;
  if not found then raise exception 'The object changed or is unavailable. Refresh and try again.'; end if;
  insert into public.object_condition_records(object_id,condition,notes,recorded_by)
  values (p_object_id,btrim(p_condition),nullif(btrim(p_notes),''),auth.uid());
  update public.objects set condition=btrim(p_condition) where id=p_object_id;
end $$;
revoke all on function public.record_object_movement(text,timestamptz,text,text) from public,anon;
revoke all on function public.record_object_condition(text,timestamptz,text,text) from public,anon;
grant execute on function public.record_object_movement(text,timestamptz,text,text) to authenticated;
grant execute on function public.record_object_condition(text,timestamptz,text,text) to authenticated;

-- RLS does not govern TRUNCATE, REFERENCES, or TRIGGER. Web roles have no
-- reason to possess those privileges on application tables.
do $$ declare r record; begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') loop
    execute format('revoke truncate, references, trigger on table public.%I from anon, authenticated', r.relname);
  end loop;
end $$;
