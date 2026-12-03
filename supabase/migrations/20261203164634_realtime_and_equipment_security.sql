-- Separate historic collection entries from equipment without deleting records.
alter table public.assets add column if not exists asset_kind text not null default 'equipment';
update public.assets set asset_kind = 'collection_legacy' where id in (select legacy_asset_id from public.objects where legacy_asset_id is not null) and asset_kind = 'equipment';

-- Replace the broad ALL policy that permitted any authenticated user to
-- modify equipment, locations and equipment history. Never trust UI roles.
do $$
declare t text;
begin
  foreach t in array array['assets','categories','locations','condition_records','movements'] loop
    execute format('drop policy if exists %I on public.%I', 'logged in users', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.app_role() is not null)', t || '_active_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t || '_admin_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t || '_admin_delete', t);
  end loop;
end $$;

-- Enable realtime on the canonical tables. Existing publication members are
-- left alone; no publication or user data is dropped.
do $$
declare t text;
begin
  foreach t in array array['objects','assets','categories','locations','profiles','requests','reports','settings','object_movements','object_condition_records','movements','condition_records'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
