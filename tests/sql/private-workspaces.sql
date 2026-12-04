-- Run against an already migrated project as a privileged database user.
-- The nested exception rolls back all fixture data even on success.
do $test$
declare
 u1 uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); admin_uid uuid; p1 uuid; p2 uuid;
 obj1 text:='rollback-a-'||gen_random_uuid()::text; obj2 text:='rollback-b-'||gen_random_uuid()::text;
 reqid text:='rollback-r-'||gen_random_uuid()::text; newobj text:='rollback-new-'||gen_random_uuid()::text;
 reportid text:='rollback-report-'||gen_random_uuid()::text; dummy integer;
begin
 begin
  select auth_id into admin_uid from public.profiles where role='Administrator' and status='Active' and auth_id is not null limit 1;
  if admin_uid is null then raise exception 'An active admin is required to test'; end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
   (u1,'rollback-'||u1::text||'@example.invalid',now(),jsonb_build_object('full_name','Private Test One','username','p_'||substr(replace(u1::text,'-',''),1,12))),
   (u2,'rollback-'||u2::text||'@example.invalid',now(),jsonb_build_object('full_name','Private Test Two','username','q_'||substr(replace(u2::text,'-',''),1,12)));
  update public.profiles set role='Curator' where auth_id in (u1,u2);
  select id into p1 from public.profiles where auth_id=u1; select id into p2 from public.profiles where auth_id=u2;
  insert into public.objects(id,name,location) values(obj1,'Private A','Secret A'),(obj2,'Private B','Secret B');
  insert into public.object_publications(object_id,custodian_id) values(obj1,p1),(obj2,p2);
  insert into public.object_movements(object_id,to_location) values(obj1,'Private movement');
  insert into public.object_condition_records(object_id,condition,notes) values(obj1,'Good','Private condition');
  perform set_config('request.jwt.claim.sub',u1::text,true); execute 'set local role authenticated';
  if (select count(*) from public.objects where id in (obj1,obj2))<>1 or not exists(select 1 from public.objects where id=obj1) then raise exception 'Object read isolation failed'; end if;
  update public.objects set name='Tampered' where id=obj2; get diagnostics dummy = row_count;
  if dummy<>0 then raise exception 'Cross-holder edit succeeded'; end if;
  insert into public.requests(id,type,title,user_id,requested_by,status,object_data) values(reqid,'New accession record','My new object',p1,'Private Test One','pending',jsonb_build_object('id',newobj,'name','My new object'));
  begin insert into public.requests(id,type,title,user_id,requested_by,object_id) values(gen_random_uuid()::text,'Outgoing loan request','Other object',p1,'Private Test One',obj2); raise exception 'Cross-holder request succeeded'; exception when insufficient_privilege then null; end;
  insert into public.reports(id,name,created_by) values(reportid,'My report','Private Test One');
  begin insert into public.reports(id,name,owner_auth_id) values(gen_random_uuid()::text,'Spoofed report',u2); raise exception 'Spoofed report owner'; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.assets) or exists(select 1 from public.locations) or exists(select 1 from public.settings) then raise exception 'Museum-wide private data visible'; end if;
  perform set_config('request.jwt.claim.sub',u2::text,true);
  if exists(select 1 from public.objects where id=obj1) or exists(select 1 from public.object_movements where object_id=obj1) or exists(select 1 from public.object_condition_records where object_id=obj1) or exists(select 1 from public.requests where id=reqid) or exists(select 1 from public.reports where id=reportid) then raise exception 'Cross-user data visible'; end if;
  begin insert into public.object_movements(object_id,to_location,moved_by) values(obj1,'Tampered',u2); raise exception 'Cross-holder movement succeeded'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin_uid::text,true);
  if (select count(*) from public.objects where id in(obj1,obj2))<>2 or not exists(select 1 from public.requests where id=reqid) then raise exception 'Administrator access failed'; end if;
  perform public.approve_object_request(reqid);
  if not exists(select 1 from public.object_publications where object_id=newobj and custodian_id=p1 and not visible) then raise exception 'Approved object was not assigned privately'; end if;
  perform public.assign_object_holder(obj1,p2);
  perform set_config('request.jwt.claim.sub',u1::text,true);
  if exists(select 1 from public.objects where id=obj1) then raise exception 'Old holder still sees reassigned object'; end if;
  perform set_config('request.jwt.claim.sub',u2::text,true);
  if not exists(select 1 from public.objects where id=obj1) or not exists(select 1 from public.object_movements where object_id=obj1) then raise exception 'New holder cannot see reassigned object'; end if;
  raise exception using errcode='P0009',message='rollback all test fixtures';
 exception when sqlstate 'P0009' then null; end;
end $test$;
