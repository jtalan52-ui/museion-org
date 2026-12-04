-- Run as a privileged database user after the Researcher workspace migration.
-- All fixture data is rolled back by the nested exception.
do $test$
declare
 r uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); rid uuid; eid uuid; admin_uid uuid;
 obj text:='rollback-object-'||gen_random_uuid()::text;
 req text:='rollback-request-'||gen_random_uuid()::text;
 requested text:='rollback-requested-'||gen_random_uuid()::text;
 rep text:='rollback-report-'||gen_random_uuid()::text; v timestamptz;
begin
 begin
  select auth_id into admin_uid from public.profiles where role='Administrator' and status='Active' and auth_id is not null limit 1;
  if admin_uid is null then raise exception 'An active administrator is required'; end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
   (r,'rollback-'||r||'@example.invalid',now(),jsonb_build_object('full_name','Researcher Test','username','r_'||substr(replace(r::text,'-',''),1,12))),
   (e,'rollback-'||e||'@example.invalid',now(),jsonb_build_object('full_name','Curator Test','username','c_'||substr(replace(e::text,'-',''),1,12)));
  update public.profiles set role='Curator' where auth_id=e;
  select id into rid from public.profiles where auth_id=r;
  select id into eid from public.profiles where auth_id=e;
  insert into public.objects(id,name,location) values(obj,'Private test','Private location');
  insert into public.requests(id,type,title,user_id,requested_by,status,object_data) values(req,'New accession record','Earlier request',rid,'Researcher Test','pending',jsonb_build_object('id',requested,'name','Requested object'));
  insert into public.reports(id,name,owner_auth_id) values(rep,'Earlier report',r);
  perform set_config('request.jwt.claim.sub',admin_uid::text,true); execute 'set local role authenticated';
  begin
   perform public.assign_object_holder(obj,rid); raise exception 'Researcher assignment unexpectedly allowed';
  exception when raise_exception then if sqlerrm not like 'Choose an active%' then raise; end if; end;
  perform public.assign_object_holder(obj,eid);
  begin
   update public.profiles set role='Researcher' where id=eid; raise exception 'Demotion unexpectedly allowed';
  exception when raise_exception then if sqlerrm not like 'Reassign this person%' then raise; end if; end;
  perform public.approve_object_request(req);
  if not exists(select 1 from public.objects where id=requested) or exists(select 1 from public.object_publications where object_id=requested and custodian_id is not null) then raise exception 'Researcher requester became holder'; end if;
  perform set_config('request.jwt.claim.sub',e::text,true);
  if not exists(select 1 from public.objects where id=obj) then raise exception 'Curator cannot see assigned object'; end if;
  select updated_at into v from public.object_publications where object_id=obj;
  perform public.set_object_publication(obj,v,true,'Research test public','Description','Not specified');
  perform set_config('request.jwt.claim.sub',r::text,true);
  if exists(select 1 from public.objects where id=obj) or exists(select 1 from public.object_publications where object_id=obj) or exists(select 1 from public.requests where id=req) or exists(select 1 from public.reports where id=rep) then raise exception 'Researcher can access private collection data'; end if;
  if not exists(select 1 from public.public_collection() where public_name='Research test public') then raise exception 'Public collection unavailable'; end if;
  begin
   insert into storage.objects(bucket_id,name,metadata) values('object-photos',r::text||'/test.jpg','{"mimetype":"image/jpeg"}'::jsonb); raise exception 'Researcher photo upload allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin_uid::text,true);
  perform public.assign_object_holder(obj,null);
  update public.profiles set role='Researcher' where id=eid;
  if not exists(select 1 from public.profiles where id=eid and role='Researcher') then raise exception 'Demotion after unassign failed'; end if;
  raise exception using errcode='P0009',message='rollback test fixtures';
 exception when sqlstate 'P0009' then null; end;
end $test$;
