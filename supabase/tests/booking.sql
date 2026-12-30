-- Disposable local database regression; run after the saved shoot HTTP fixtures.
begin;
do $$
declare
  s shoot.shoots%rowtype;
  o uuid;
  other uuid;
  g uuid := gen_random_uuid();
  solo uuid := gen_random_uuid();
  solo_req uuid := gen_random_uuid();
  solo_q uuid := gen_random_uuid();
  req uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  q2 uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  a jsonb;
begin
  select * into strict s from shoot.shoots order by id limit 1;
  select org_id into strict o from public.brands where id=s.brand_id;
  select id into strict other from public.organizations where id<>o order by id limit 1;
  begin
    insert into booking.groups(org_id,shoot_id) values(other,s.id);
    raise exception 'Another tenant''s shoot accepted';
  exception when check_violation then null;
  end;
  insert into booking.groups(org_id,id,shoot_id) values(o,g,s.id);
  insert into booking.groups(org_id,id) values(o,solo);
  begin
    insert into booking.groups(org_id,shoot_id) values(o,s.id);
    raise exception 'Second group for one shoot accepted';
  exception when unique_violation then null;
  end;
  begin
    update booking.groups set shoot_id=null where id=g;
    raise exception 'Shoot link removed';
  exception when check_violation then null;
  end;
  begin
    insert into booking.requirements(org_id,booking_group_id,role_name,quantity) values(other,solo,'Camera',1);
    raise exception 'Another tenant''s group accepted';
  exception when foreign_key_violation then null;
  end;
  insert into booking.resources(org_id,id,kind,display_name,capacity,time_zone) values
    (o,r,'equipment','QA camera pool',3,'UTC'),(o,r2,'equipment','QA spare pool',3,'UTC');
  insert into booking.requirements(org_id,booking_group_id,id,role_name,quantity) values
    (o,g,q,'Camera',2),(o,g,q2,'Backup',2);
  insert into booking.requests(org_id,booking_group_id,id) values(o,g,req);
  a := jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r,'quantity',2));
  insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    values(o,g,req,1,s.approval_revision,s.approval_plan_hash,a,'2030-01-01 10:00+00','2030-01-01 12:00+00');
  begin
    insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(o,g,req,2,s.approval_revision,s.approval_plan_hash,a || jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r2,'quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00');
    raise exception 'Aggregate requirement overflow accepted';
  exception when check_violation then null;
  end;
  begin
    insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(o,g,req,2,s.approval_revision,s.approval_plan_hash,a || jsonb_build_array(jsonb_build_object('requirement_id',q2,'resource_id',r,'quantity',2)),'2030-01-01 10:00+00','2030-01-01 12:00+00');
    raise exception 'Aggregate resource overflow accepted';
  exception when check_violation then null;
  end;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,1,q,r,1,1,'confirmed');
    raise exception 'Shoot reservation without a booking decision accepted';
  exception when check_violation then null;
  end;
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values(o,g,req,1,gen_random_uuid(),'decision','approve-1','{"decision":"approved"}');
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,1,q,r,4,1,'confirmed');
    raise exception 'Unit above capacity accepted';
  exception when check_violation then null;
  end;
  insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
    values(o,g,req,1,q,r,1,1,'confirmed'),(o,g,req,1,q,r,2,2,'confirmed');
  -- Room for a third, so only the revision's approved allocation of two can refuse it.
  update booking.requirements set quantity=3 where id=q;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,1,q,r,3,3,'confirmed');
    raise exception 'Approved quantity overflow accepted';
  exception when check_violation then null;
  end;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,1,q,r,3,2,'confirmed');
    raise exception 'Duplicate allocation slot accepted';
  exception when unique_violation then null;
  end;
  begin
    update booking.requirements set quantity=1 where id=q;
    raise exception 'Quantity decrease accepted';
  exception when check_violation then null;
  end;
  insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    values(o,g,req,2,s.approval_revision,s.approval_plan_hash,a,'2030-01-01 10:00+00','2030-01-01 12:00+00');
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values(o,g,req,2,gen_random_uuid(),'decision','approve-2','{"decision":"approved"}');
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,2,q,r,3,1,'confirmed');
    raise exception 'Concurrent active revision accepted';
  exception when exclusion_violation then null;
  end;
  begin
    update booking.reservations set unit_no=3 where request_id=req and unit_no=1;
    raise exception 'Identity change accepted';
  exception when check_violation then null;
  end;
  begin
    update booking.resources set capacity=2 where id=r;
    raise exception 'Capacity decrease accepted';
  exception when check_violation then null;
  end;
  begin
    update booking.request_revisions set ends_at='2030-01-01 14:00+00' where request_id=req and revision=1;
    raise exception 'Approved revision changed';
  exception when check_violation then null;
  end;
  begin
    update booking.events set payload='{"decision":"rejected"}' where request_id=req and revision=1;
    raise exception 'Recorded decision changed';
  exception when check_violation then null;
  end;
  begin
    delete from booking.reservations where request_id=req;
    raise exception 'Reservation history deleted';
  exception when check_violation then null;
  end;
  update booking.reservations set state='released' where request_id=req;
  begin
    update booking.reservations set state='confirmed' where request_id=req;
    raise exception 'Reactivation accepted';
  exception when check_violation then null;
  end;
  insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
    values(o,g,req,2,q,r,3,1,'confirmed');
  -- A standalone group has no shoot version and still needs its own decision.
  insert into booking.requirements(org_id,booking_group_id,id,role_name,quantity) values(o,solo,solo_q,'Studio light',2);
  insert into booking.requests(org_id,booking_group_id,id) values(o,solo,solo_req);
  a := jsonb_build_array(jsonb_build_object('requirement_id',solo_q,'resource_id',r,'quantity',1));
  begin
    insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(o,solo,solo_req,1,s.approval_revision,s.approval_plan_hash,a,'2030-01-01 11:00+00','2030-01-01 13:00+00');
    raise exception 'Shoot version accepted without a shoot';
  exception when check_violation then null;
  end;
  begin
    insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,allocations,starts_at,ends_at)
      values(o,g,req,3,jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r,'quantity',1)),'2030-01-01 11:00+00','2030-01-01 13:00+00');
    raise exception 'Linked revision without a shoot version accepted';
  exception when check_violation then null;
  end;
  insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,allocations,starts_at,ends_at) values
    (o,solo,solo_req,1,a,'2030-01-01 11:00+00','2030-01-01 13:00+00'),
    (o,solo,solo_req,2,a,'2030-01-01 11:00+00','2030-01-01 13:00+00');
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
      values(o,solo,solo_req,1,solo_q,r,1,1,'held','2029-01-01 00:00+00');
    raise exception 'Standalone reservation without a decision accepted';
  exception when check_violation then null;
  end;
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values(o,solo,solo_req,1,gen_random_uuid(),'decision','approve-1','{"decision":"approved"}');
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values(o,solo,solo_req,2,gen_random_uuid(),'decision','approve-2','{"decision":"approved"}');
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values(o,solo,solo_req,2,gen_random_uuid(),'decision','reject-2','{"decision":"rejected"}');
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,solo,solo_req,2,solo_q,r,1,1,'confirmed');
    raise exception 'Rejected revision reserved';
  exception when check_violation then null;
  end;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,solo,solo_req,1,solo_q,r,3,1,'confirmed');
    raise exception 'Overlap with a shoot booking accepted';
  exception when exclusion_violation then null;
  end;
  insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
    values(o,solo,solo_req,1,solo_q,r,1,1,'held','2020-01-01 00:00+00');
  begin
    update booking.reservations set state='confirmed' where request_id=solo_req;
    raise exception 'Expired hold confirmed';
  exception when check_violation then null;
  end;
  update booking.reservations set state='expired' where request_id=solo_req;
  -- Unit 3 is taken from 10:00 to 12:00: a buffer reaching into that is refused, back to back is not.
  insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,allocations,starts_at,ends_at,buffer_before_minutes) values
    (o,solo,solo_req,3,a,'2030-01-01 12:00+00','2030-01-01 13:00+00',30),
    (o,solo,solo_req,4,a,'2030-01-01 12:00+00','2030-01-01 13:00+00',0);
  insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    select o,solo,solo_req,n,gen_random_uuid(),'decision','approve','{"decision":"approved"}' from generate_series(3,4) n;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,solo,solo_req,3,solo_q,r,3,1,'confirmed');
    raise exception 'Buffer overlap accepted';
  exception when exclusion_violation then null;
  end;
  insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
    values(o,solo,solo_req,4,solo_q,r,3,1,'held','2099-01-01 00:00+00');
  begin
    update booking.reservations set state='expired' where request_id=solo_req and revision=4;
    raise exception 'Live hold expired early';
  exception when check_violation then null;
  end;
  update booking.reservations set state='released' where request_id=solo_req and revision=4;
  raise notice 'PASS: standalone group, booking decision, cross-group overlap and expired hold';
  raise notice 'PASS: buffers, back-to-back slots, permanent history and live holds';
  update shoot.shoot_plan_approvals set status='cancelled' where id=s.approval_id;
  begin
    insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(o,g,req,2,q,r,2,2,'confirmed');
    raise exception 'Cancelled shoot approval accepted';
  exception when check_violation then null;
  end;
  update booking.reservations set state='released' where request_id=req and revision=2;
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
    if has_schema_privilege(role_name,'booking','USAGE,CREATE') or has_schema_privilege(role_name,'talent','USAGE,CREATE')
      or exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('booking','talent') and c.relkind='r'
        and (not c.relrowsecurity or has_table_privilege(role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
      or exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('booking','talent') and has_function_privilege(role_name,p.oid,'EXECUTE')) then
      raise exception 'Unexpected booking privileges: %',role_name;
    end if;
  end loop;
  raise notice 'PASS: repeat extension installation and effective booking ACLs';
end $$;
rollback;
