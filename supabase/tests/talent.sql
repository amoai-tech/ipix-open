-- Disposable local database regression; run after the saved shoot HTTP fixtures.
begin;
do $$
declare
  s shoot.shoots%rowtype;
  o uuid;
  req uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  q2 uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  a jsonb;
begin
  select * into strict s from shoot.shoots order by id limit 1;
  select org_id into strict o from public.brands where id=s.brand_id;
  insert into talent.resources(org_id,id,kind,display_name,capacity,time_zone) values
    (o,r,'equipment','QA camera pool',3,'UTC'),(o,r2,'equipment','QA spare pool',3,'UTC');
  insert into talent.requirements(org_id,shoot_id,id,role_name,quantity) values
    (o,s.id,q,'Camera',2),(o,s.id,q2,'Backup',2);
  insert into talent.requests(org_id,shoot_id,id) values(o,s.id,req);
  a := jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r,'quantity',2));
  insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    values(o,s.id,req,1,s.approval_revision,s.approval_plan_hash,a,'2030-01-01 10:00+00','2030-01-01 12:00+00');
  begin
    insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(o,s.id,req,2,s.approval_revision,s.approval_plan_hash,a || jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r2,'quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00');
    raise exception 'Aggregate requirement overflow accepted';
  exception when check_violation then null;
  end;
  begin
    insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(o,s.id,req,2,s.approval_revision,s.approval_plan_hash,a || jsonb_build_array(jsonb_build_object('requirement_id',q2,'resource_id',r,'quantity',2)),'2030-01-01 10:00+00','2030-01-01 12:00+00');
    raise exception 'Aggregate resource overflow accepted';
  exception when check_violation then null;
  end;
  insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
    values(o,s.id,req,1,q,r,1,1,'confirmed'),(o,s.id,req,1,q,r,2,2,'confirmed');
  begin
    insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,s.id,req,1,q,r,3,3,'confirmed');
    raise exception 'Approved quantity overflow accepted';
  exception when check_violation then null;
  end;
  begin
    insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,s.id,req,1,q,r,3,2,'confirmed');
    raise exception 'Duplicate allocation slot accepted';
  exception when unique_violation then null;
  end;
  update talent.requirements set quantity=3 where id=q;
  begin
    update talent.requirements set quantity=1 where id=q;
    raise exception 'Quantity decrease accepted';
  exception when check_violation then null;
  end;
  insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    values(o,s.id,req,2,s.approval_revision,s.approval_plan_hash,a,'2030-01-01 10:00+00','2030-01-01 12:00+00');
  begin
    insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,s.id,req,2,q,r,3,1,'confirmed');
    raise exception 'Concurrent active revision accepted';
  exception when exclusion_violation then null;
  end;
  begin
    update talent.reservations set unit_no=3 where request_id=req and unit_no=1;
    raise exception 'Identity change accepted';
  exception when check_violation then null;
  end;
  update talent.reservations set state='released' where request_id=req;
  begin
    update talent.reservations set state='confirmed' where request_id=req;
    raise exception 'Reactivation accepted';
  exception when check_violation then null;
  end;
  insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
    values(o,s.id,req,2,q,r,3,1,'confirmed');
  update shoot.shoot_plan_approvals set status='cancelled' where id=s.approval_id;
  begin
    insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,s.id,req,2,q,r,2,2,'confirmed');
    raise exception 'Cancelled shoot approval accepted';
  exception when check_violation then null;
  end;
  update talent.reservations set state='released' where request_id=req and revision=2;
  raise notice 'PASS: stale approval denied; release still allowed';
  raise notice 'PASS: quantity floor, identity, terminal states and revision replacement';
  raise notice 'PASS: aggregate requirements, resource capacity, approved quantity and unique allocation slots';
end $$;
rollback;

-- Verify extension installation is repeatable and private ACLs are effective.
begin;
create extension if not exists btree_gist with schema extensions;
do $$
declare role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_schema_privilege(role_name,'talent','USAGE,CREATE')
      or exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='talent' and c.relkind='r'
        and has_table_privilege(role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
      or exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='talent' and has_function_privilege(role_name,p.oid,'EXECUTE')) then
      raise exception 'Unexpected booking privileges: %',role_name;
    end if;
  end loop;
  raise notice 'PASS: repeat extension installation and effective booking ACLs';
end $$;
rollback;
