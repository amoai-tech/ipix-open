-- Runs on the original talent foundation inside the smoke's rolled-back upgrade rehearsal.
do $$
declare
  s record;
  r uuid;
  q uuid;
  req uuid;
begin
  for s in select h.*, b.org_id from shoot.shoots h join public.brands b on b.id=h.brand_id loop
    r := gen_random_uuid(); q := gen_random_uuid(); req := gen_random_uuid();
    insert into talent.resources(org_id,id,kind,display_name,time_zone) values(s.org_id,r,'person','Upgrade QA','UTC');
    insert into talent.talent_profiles(org_id,resource_id) values(s.org_id,r);
    insert into talent.source_consents(org_id,resource_id,source_ref,scope) values(s.org_id,r,'qa','casting');
    insert into talent.availability_rules(org_id,resource_id,iso_weekday,local_start,local_end,source_ref,observed_at,fresh_until)
      values(s.org_id,r,1,'09:00','17:00','qa',now(),now()+interval '1 day');
    insert into talent.availability_exceptions(org_id,resource_id,starts_at,ends_at,source_ref,observed_at,fresh_until)
      values(s.org_id,r,now(),now()+interval '1 day','qa',now(),now()+interval '1 day');
    insert into talent.requirements(org_id,shoot_id,id,role_name,quantity) values(s.org_id,s.id,q,'Model',1);
    insert into talent.shortlist_entries(org_id,shoot_id,requirement_id,resource_id) values(s.org_id,s.id,q,r);
    insert into talent.requests(org_id,shoot_id,id) values(s.org_id,s.id,req);
    insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      values(s.org_id,s.id,req,1,s.approval_revision,s.approval_plan_hash,
        jsonb_build_array(jsonb_build_object('requirement_id',q,'resource_id',r,'quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00');
    insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state)
      values(s.org_id,s.id,req,1,q,r,1,1,'confirmed');
    insert into talent.events(org_id,shoot_id,request_id,revision,actor_id,event_type,command_key,payload)
      values(s.org_id,s.id,req,1,gen_random_uuid(),'decision','approve','{"decision":"approved"}');
  end loop;
  -- A shoot cancelled after booking must not block the upgrade.
  update shoot.shoot_plan_approvals set status='cancelled'
    where id=(select approval_id from shoot.shoots order by id limit 1);
end $$;
create temp table before_rows(tbl text, id oid, body jsonb) on commit drop;
do $$
declare c record;
begin
  for c in select relname, oid from pg_class where relnamespace='talent'::regnamespace and relkind='r' loop
    execute format('insert into before_rows select %L,%s,to_jsonb(x) from talent.%I x',c.relname,c.oid,c.relname);
  end loop;
  if (select count(distinct tbl) from before_rows) <> 11 then raise exception 'Upgrade fixture incomplete'; end if;
end $$;
create temp table before_constraints on commit drop as
  select oid, conindid from pg_constraint where conname in ('no_double_booking','one_active_revision','unique_allocation_unit');
