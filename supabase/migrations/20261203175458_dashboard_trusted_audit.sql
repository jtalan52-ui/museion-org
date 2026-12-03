-- Database-generated audit entries cannot be forged by a browser.
revoke execute on function public.log_event(text,text,text,text) from public, anon, authenticated;
create or replace function public.audit_dashboard_change()
returns trigger language plpgsql security definer set search_path=public as $$
declare actor text; target_id text;
begin
  select coalesce(nullif(full_name,''), 'Unknown') into actor from public.profiles where auth_id=auth.uid() limit 1;
  if tg_op='DELETE' then target_id := to_jsonb(old)->>'id'; else target_id := to_jsonb(new)->>'id'; end if;
  insert into public.audit_log(event,target,category,user_name,ip,result)
  values (tg_table_name || ' ' || lower(tg_op),target_id,'data',coalesce(actor,'System'),null,'Success');
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function public.audit_dashboard_change() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['objects','assets','profiles','requests','reports','settings','object_movements','object_condition_records'] loop
    execute format('create trigger dashboard_audit after insert or update or delete on public.%I for each row execute function public.audit_dashboard_change()',t);
  end loop;
end $$;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='audit_log') then
    alter publication supabase_realtime add table public.audit_log;
  end if;
end $$;
