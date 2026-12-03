-- Staff role requests: every self-signup is a Researcher unless an admin approves.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('Administrator','Registrar','Curator','Collection Manager','Conservator','Museum Staff','Researcher'));
create or replace function public.can_edit() returns boolean language sql stable security definer set search_path=public as $$
 select coalesce(public.app_role() in ('Administrator','Registrar','Curator','Collection Manager','Conservator','Museum Staff'),false);
$$;
create table public.role_requests (
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references public.profiles(id) on delete cascade,
 requested_role text not null check (requested_role in ('Curator','Collection Manager')),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references auth.users(id) on delete set null
);
create unique index role_requests_one_pending_per_profile on public.role_requests(profile_id) where status='pending';
alter table public.role_requests enable row level security;
revoke all on public.role_requests from public,anon,authenticated;
grant select on public.role_requests to authenticated;
create policy role_requests_select on public.role_requests for select to authenticated using (public.is_admin() or exists(select 1 from public.profiles p where p.id=profile_id and p.auth_id=auth.uid()));
create function public.create_signup_role_request() returns trigger language plpgsql security definer set search_path=public as $$
declare v_role text := new.raw_user_meta_data->>'requested_role'; p public.profiles%rowtype;
begin
 if v_role is null or v_role not in ('Curator','Collection Manager') then return new; end if;
 select * into p from public.profiles where auth_id=new.id;
 -- An existing invitation is already admin-authorized; never replace its role.
 if found and p.role='Researcher' then insert into public.role_requests(profile_id,requested_role) values(p.id,v_role); end if;
 return new;
end $$;
revoke all on function public.create_signup_role_request() from public,anon,authenticated;
create trigger zz_signup_role_request after insert on auth.users for each row execute function public.create_signup_role_request();
create function public.review_role_request(p_request_id uuid,p_approve boolean) returns void language plpgsql security definer set search_path=public as $$
declare r public.role_requests%rowtype; p public.profiles%rowtype;
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_approve is null then raise exception 'Decision is required'; end if;
 select * into r from public.role_requests where id=p_request_id for update;
 if not found or r.status<>'pending' then raise exception 'Request is missing or already reviewed'; end if;
 select * into p from public.profiles where id=r.profile_id for update;
 if not found or p.status<>'Active' or p.role<>'Researcher' or p.auth_id is null then raise exception 'Account is unavailable or its role has changed'; end if;
 if p_approve and not exists(select 1 from auth.users u where u.id=p.auth_id and u.email_confirmed_at is not null) then raise exception 'The user must confirm their email before approval'; end if;
 if p_approve then update public.profiles set role=r.requested_role where id=p.id; end if;
 update public.role_requests set status=case when p_approve then 'approved' else 'declined' end,reviewed_at=now(),reviewed_by=auth.uid() where id=r.id;
end $$;
revoke all on function public.review_role_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.review_role_request(uuid,boolean) to authenticated;

-- Bidding announcements are visible only to active signed-in members.
create table public.bidding_events (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(title) between 1 and 200),
 details text, event_at timestamptz not null, venue text, status text not null default 'scheduled' check(status in ('scheduled','cancelled')),
 created_at timestamptz not null default now(), created_by uuid references auth.users(id) on delete set null
);
alter table public.bidding_events enable row level security;
revoke all on public.bidding_events from public,anon,authenticated;
grant select,insert,update on public.bidding_events to authenticated;
create policy bidding_active_read on public.bidding_events for select to authenticated using(public.app_role() is not null);
create policy bidding_admin_insert on public.bidding_events for insert to authenticated with check(public.is_admin() and created_by=auth.uid());
create policy bidding_admin_update on public.bidding_events for update to authenticated using(public.is_admin()) with check(public.is_admin());
create trigger dashboard_audit after insert or update or delete on public.bidding_events for each row execute function public.audit_dashboard_change();

-- Counts distinct recently active accounts, not total accounts or a guarantee
-- of currently valid sessions. Browser tabs expire after two minutes.
create table public.user_presence (auth_id uuid not null references auth.users(id) on delete cascade, tab_id uuid not null, seen_at timestamptz not null default now(), primary key(auth_id,tab_id));
alter table public.user_presence enable row level security;
revoke all on public.user_presence from public,anon,authenticated;
create function public.touch_presence(p_tab_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if public.app_role() is null or p_tab_id is null then raise exception 'Active account required' using errcode='42501'; end if;
 insert into public.user_presence(auth_id,tab_id,seen_at) values(auth.uid(),p_tab_id,now()) on conflict(auth_id,tab_id) do update set seen_at=excluded.seen_at;
 delete from public.user_presence where seen_at < now()-interval '1 day';
end $$;
create function public.leave_presence(p_tab_id uuid) returns void language sql security definer set search_path=public as $$
 delete from public.user_presence where auth_id=auth.uid() and tab_id=p_tab_id;
$$;
create function public.active_presence_count() returns bigint language plpgsql stable security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 return (select count(distinct u.auth_id) from public.user_presence u join public.profiles p on p.auth_id=u.auth_id and p.status='Active' where u.seen_at>now()-interval '2 minutes');
end $$;
revoke all on function public.touch_presence(uuid),public.leave_presence(uuid),public.active_presence_count() from public,anon,authenticated;
grant execute on function public.touch_presence(uuid),public.leave_presence(uuid),public.active_presence_count() to authenticated;
alter publication supabase_realtime add table public.role_requests, public.bidding_events;
