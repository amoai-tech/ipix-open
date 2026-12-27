-- Disposable local DB only; assert actual ACLs and exercise trusted stage plus user decisions.
do $$
declare
  t text;
  r text;
  f text;
begin
  foreach t in array array['shoot_plan_approvals','shoots','shoot_deliverables','shot_type_references','shot_type_reference_media','shot_list','shot_deliverable_links'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='shoot' and c.relname=t and c.relrowsecurity) then
      raise exception 'Missing shoot RLS: %',t;
    end if;
    foreach r in array array['anon','authenticated','service_role'] loop
      if has_schema_privilege(r,'shoot','USAGE') or
        has_table_privilege(r,'shoot.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege(r,'shoot.'||t,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'Unexpected direct shoot privilege: % %',r,t;
      end if;
    end loop;
  end loop;
  foreach f in array array['stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz)','get_shoot_plan_approval_proof(uuid)'] loop
    if not has_function_privilege('service_role','public.'||f,'EXECUTE') or
      has_function_privilege('authenticated','public.'||f,'EXECUTE') or has_function_privilege('anon','public.'||f,'EXECUTE') then
      raise exception 'Invalid server ACL %',f;
    end if;
  end loop;
  foreach f in array array['decide_shoot_plan_revision(uuid,integer,text,text,text,text)','save_approved_shoot(uuid)','get_shoot_plan_approval(uuid)','get_saved_shoot(uuid)','list_shoot_references()','list_shoot_reference_media()','submit_shoot_plan_proposal(uuid,jsonb,jsonb,text)'] loop
    if not has_function_privilege('authenticated','public.'||f,'EXECUTE') or
      has_function_privilege('service_role','public.'||f,'EXECUTE') or has_function_privilege('anon','public.'||f,'EXECUTE') then
      raise exception 'Invalid operator ACL %',f;
    end if;
  end loop;
end $$;

begin;
-- IPI-1564: an approved itemized budget must be internally consistent and
-- within its ceiling at the durable save boundary. Each case is rolled back.
do $$
declare
  a uuid;
  ba uuid;
  sa uuid;
begin
  select id into strict a from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict ba from public.brands where user_id=a;
  select id into strict sa from auth.sessions where user_id=a order by created_at desc limit 1;
  if sa is null then raise exception 'Missing real Auth session for budget test'; end if;
  perform set_config('ipix.test_budget_a',a::text,true);
  perform set_config('ipix.test_budget_ba',ba::text,true);
  perform set_config('ipix.test_budget_claim',jsonb_build_object('sub',a,'session_id',sa,'is_anonymous',false)::text,true);
end $$;
set local role service_role;
do $$
declare
  a uuid := current_setting('ipix.test_budget_a')::uuid;
  ba uuid := current_setting('ipix.test_budget_ba')::uuid;
  valid_expenses jsonb;
  over_expenses jsonb;
  full_expenses jsonb;
  base_plan jsonb;
  cases jsonb;
  c jsonb;
  name text;
  staged jsonb;
begin
  valid_expenses := (select jsonb_agg(jsonb_build_object(
    'label','Expense '||n,'amountMinor',50000) order by n) from generate_series(1,10) n);
  over_expenses := valid_expenses || jsonb_build_array(
    jsonb_build_object('label','Additional cost','amountMinor',25000));
  full_expenses := (select jsonb_agg(jsonb_build_object(
    'label','Expense '||n,'amountMinor',100000000) order by n) from generate_series(1,99) n);
  base_plan := jsonb_build_object(
    'shootName',jsonb_build_object('status','confirmed','value','Budget validation synthetic'),
    'shootTypeResult',jsonb_build_object('shootType','ecommerce_pdp'),
    'channels',jsonb_build_array('shopify'),
    'deliverablesResult',jsonb_build_object('deliverables',jsonb_build_array(
      jsonb_build_object('channel','shopify','quantity',1,'format','4:5'))),
    'shotListResult',jsonb_build_object('shots',jsonb_build_array(
      jsonb_build_object('shotNumber',1,'description','Budget validation shot',
        'deliverableIds',jsonb_build_array('d-0')))));
  cases := jsonb_build_array(
    jsonb_build_object('name','valid','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',valid_expenses,'currency','USD','total',5000),
      'budgetCeiling',5000)),
    jsonb_build_object('name','mismatch','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',over_expenses,'currency','USD','total',5000),
      'budgetCeiling',6000)),
    jsonb_build_object('name','over_ceiling','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',over_expenses,'currency','USD','total',5250),
      'budgetCeiling',5000)),
    jsonb_build_object('name','model_assumption','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(jsonb_build_object('key','expenses',
          'value','Proposed itemized expenses; verify against operator inputs',
          'source','model','assumed',true)),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',valid_expenses,'currency','USD','total',5000),
      'budgetCeiling',5000)),
    jsonb_build_object('name','fractional','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',jsonb_build_array(jsonb_build_object('label','Fraction','amountMinor',150.5)),
        'currency','USD','total',1.505),
      'budgetCeiling',2)),
    jsonb_build_object('name','estimate_over_ceiling','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'currency','USD','total',5500),
      'budgetCeiling',5000)),
    jsonb_build_object('name','under_ceiling','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',jsonb_build_array(
          jsonb_build_object('label','All costs','amountMinor',480000)),
        'currency','USD','total',4800),
      'budgetCeiling',5000)),
    jsonb_build_object('name','unfinished_over_ceiling','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','needs_input','missingInputs',jsonb_build_array('crewCount'),
        'currency','USD','total',5500),
      'budgetCeiling',5000)),
    jsonb_build_object('name','unfinished_no_total','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','needs_input','missingInputs',jsonb_build_array('crewCount')),
      'budgetCeiling',5000)),
    jsonb_build_object('name','unsourced_expenses','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expenses',valid_expenses,'currency','USD','total',5000),
      'budgetCeiling',5000)),
    jsonb_build_object('name','largest_total','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',full_expenses || jsonb_build_array(
          jsonb_build_object('label','Last','amountMinor',99999999)),
        'currency','USD','total',99999999.99))),
    jsonb_build_object('name','above_largest_total','plan',base_plan || jsonb_build_object(
      'budgetResult',jsonb_build_object('status','ok','missingInputs',jsonb_build_array(),
        'assumptions',jsonb_build_array(),'warnings',jsonb_build_array(),
        'expensesSource','operator','expenses',full_expenses || jsonb_build_array(
          jsonb_build_object('label','Last','amountMinor',100000000)),
        'currency','USD','total',100000000)))
  );
  for c in select value from jsonb_array_elements(cases) loop
    name := c->>'name';
    staged := public.stage_shoot_plan_revision(ba,'budget-'||name,c->'plan',a);
    if staged->>'ok' is distinct from 'true' then
      raise exception 'Budget stage failed for %: %',name,staged;
    end if;
    perform set_config('ipix.test_budget_'||name,staged::text,true);
  end loop;
end $$;
reset role;
set local role authenticated;
do $$
declare
  names text[] := array['valid','mismatch','over_ceiling','model_assumption','fractional','estimate_over_ceiling',
    'under_ceiling','unfinished_over_ceiling','unfinished_no_total','unsourced_expenses','largest_total','above_largest_total'];
  name text;
  staged jsonb;
  aid uuid;
  rev integer;
  hash text;
  result jsonb;
begin
  perform set_config('request.jwt.claims',current_setting('ipix.test_budget_claim'),true);
  foreach name in array names loop
    staged := current_setting('ipix.test_budget_'||name)::jsonb;
    aid := (staged->>'approvalId')::uuid;
    rev := (staged->>'revision')::integer;
    hash := staged->>'planHash';
    result := public.decide_shoot_plan_revision(aid,rev,hash,'approved','budget-'||name);
    if result->>'ok' is distinct from 'true' then
      raise exception 'Budget decision failed for %: %',name,result;
    end if;
    result := public.save_approved_shoot(aid);
    if name in ('valid','under_ceiling','largest_total') then
      if result->>'ok' is distinct from 'true' then
        raise exception 'Valid itemized budget rejected for %: %',name,result;
      end if;
      perform set_config('ipix.test_budget_saved_'||name,result->>'shootId',true);
    elsif result->>'code' is distinct from 'INVALID_PLAN' or result ? 'shootId' then
      raise exception 'Invalid itemized budget accepted for %: %',name,result;
    end if;
  end loop;
end $$;
reset role;
do $$
declare
  saved uuid := current_setting('ipix.test_budget_saved_valid')::uuid;
begin
  if (select count(*) from shoot.shoots) <> 3::bigint
     or (select count(*) from shoot.shot_list) <> 3::bigint
     or (select count(*) from shoot.shoot_deliverables) <> 3::bigint
     or (select count(*) from shoot.shot_deliverable_links) <> 3::bigint then
    raise exception 'Invalid itemized budgets left durable rows or valid rows are incomplete';
  end if;
  if (select estimated_budget from shoot.shoots where id=saved) is distinct from 5000.00
     or (select jsonb_array_length(budget_breakdown->'expenses') from shoot.shoots where id=saved) <> 10 then
    raise exception 'Valid itemized budget readback mismatch';
  end if;
  if (select estimated_budget from shoot.shoots
      where id=current_setting('ipix.test_budget_saved_largest_total')::uuid) is distinct from 99999999.99 then
    raise exception 'Largest itemized budget readback mismatch';
  end if;
  if not exists (select 1 from pg_trigger
      where tgname='shoots_itemized_budget_check'
        and tgrelid='shoot.shoots'::regclass and tgenabled='O') then
    raise exception 'Missing itemized budget trigger';
  end if;
  if has_function_privilege('anon','ipix_private.validate_itemized_shoot_budget()','EXECUTE')
    or has_function_privilege('authenticated','ipix_private.validate_itemized_shoot_budget()','EXECUTE')
    or has_function_privilege('service_role','ipix_private.validate_itemized_shoot_budget()','EXECUTE') then
    raise exception 'Unexpected itemized budget helper grant';
  end if;
end $$;
rollback;

begin;
-- Select previously proven local Auth fixtures, not production accounts.
do $$
declare
  a uuid;
  b uuid;
  ba uuid;
  bb uuid;
  sa uuid;
  sb uuid;
  plan jsonb;
begin
  select id into strict a from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict b from auth.users where email='ipi1516-owner-b@example.com';
  select id into strict ba from public.brands where user_id=a;
  select id into strict bb from public.brands where user_id=b;
  select id into sa from auth.sessions where user_id=a order by created_at desc limit 1;
  select id into sb from auth.sessions where user_id=b order by created_at desc limit 1;
  if sa is null or sb is null then raise exception 'Missing real Auth sessions'; end if;
  plan := jsonb_build_object(
    'shootName',jsonb_build_object('status','confirmed','value','Synthetic six-look collection'),
    'shootTypeResult',jsonb_build_object('shootType','ecommerce_pdp'),
    'channels',jsonb_build_array('shopify'),
    'budgetResult',jsonb_build_object('status','ok','total',2500,'currency','USD'),
    'deliverablesResult',jsonb_build_object('deliverables',jsonb_build_array(
      jsonb_build_object('channel','shopify','quantity',24,'format','4:5'))),
    'shotListResult',jsonb_build_object('shots',(select jsonb_agg(
      jsonb_build_object('shotNumber',n,'description','Synthetic shot '||n,'deliverableIds',jsonb_build_array('d-0')) order by n)
      from generate_series(1,24) n)));
  perform set_config('ipix.test_a',a::text,true);
  perform set_config('ipix.test_b',b::text,true);
  perform set_config('ipix.test_ba',ba::text,true);
  perform set_config('ipix.test_bb',bb::text,true);
  perform set_config('ipix.test_claim_a',jsonb_build_object('sub',a,'session_id',sa,'is_anonymous',false)::text,true);
  perform set_config('ipix.test_claim_b',jsonb_build_object('sub',b,'session_id',sb,'is_anonymous',false)::text,true);
  perform set_config('ipix.test_plan',plan::text,true);
end $$;
set local role service_role;
do $$
declare
  a uuid := current_setting('ipix.test_a')::uuid;
  b uuid := current_setting('ipix.test_b')::uuid;
  ba uuid := current_setting('ipix.test_ba')::uuid;
  bb uuid := current_setting('ipix.test_bb')::uuid;
  plan jsonb := current_setting('ipix.test_plan')::jsonb;
  staged jsonb;
  proof jsonb;
begin
  if public.stage_shoot_plan_revision(ba,'local-run',plan,b)->>'code' is distinct from 'FORBIDDEN' then
    raise exception 'Foreign stage accepted';
  end if;
  staged := public.stage_shoot_plan_revision(ba,'local-run',plan,a);
  if staged->>'ok' is distinct from 'true' then raise exception 'Stage failed: %',staged->>'code'; end if;
  if public.stage_shoot_plan_revision(bb,'local-run',plan,b)->>'code' is distinct from 'REVISION_CONFLICT' then
    raise exception 'Cross-brand run reuse accepted';
  end if;
  proof := public.get_shoot_plan_approval_proof((staged->>'approvalId')::uuid);
  if proof->>'hashMatches' is distinct from 'true' or proof ? 'plan' or proof ? 'decidedBy' then
    raise exception 'Invalid bounded proof';
  end if;
  perform set_config('ipix.test_approval',staged::text,true);
end $$;
reset role;
set local role authenticated;
do $$
declare
  staged jsonb := current_setting('ipix.test_approval')::jsonb;
  aid uuid := (staged->>'approvalId')::uuid;
  rev integer := (staged->>'revision')::integer;
  hash text := staged->>'planHash';
  saved jsonb;
  detail jsonb;
begin
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_b'),true);
  if public.get_shoot_plan_approval(aid)->>'code' is distinct from 'FORBIDDEN'
     or public.decide_shoot_plan_revision(aid,rev,hash,'approved','foreign')->>'code' is distinct from 'FORBIDDEN' then
    raise exception 'Foreign decision/read accepted';
  end if;
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_a'),true);
  if public.save_approved_shoot(aid)->>'code' is distinct from 'NOT_APPROVED' then raise exception 'Unapproved save accepted'; end if;
  if public.decide_shoot_plan_revision(aid,rev,'wrong','approved','local')->>'code' is distinct from 'STALE_REVISION' then raise exception 'Wrong hash accepted'; end if;
  if public.decide_shoot_plan_revision(aid,rev,hash,'approved','local')->>'ok' is distinct from 'true' then raise exception 'Decision failed'; end if;
  saved := public.save_approved_shoot(aid);
  if saved->>'ok' is distinct from 'true' then raise exception 'Save failed: %',saved->>'code'; end if;
  if public.save_approved_shoot(aid)->>'shootId' is distinct from saved->>'shootId' then raise exception 'Replay mismatch'; end if;
  detail := public.get_saved_shoot((saved->>'shootId')::uuid);
  if jsonb_array_length(detail->'shots') is distinct from 24
     or jsonb_array_length(detail->'links') is distinct from 24
     or detail #>> '{shoot,estimated_budget}' is distinct from '2500.00' then
    raise exception 'Readback mismatch';
  end if;
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_b'),true);
  if public.get_saved_shoot((saved->>'shootId')::uuid)->>'code' is distinct from 'NOT_FOUND' then raise exception 'Foreign shoot visible'; end if;
  perform set_config('ipix.test_saved',saved::text,true);
end $$;
reset role;
-- IPI-1551: another editor of the same organization must not replay someone else's save.
insert into auth.users (id,email) values ('15510000-0000-4000-8000-000000000001','ipi1551-editor@example.com');
insert into auth.sessions (id,user_id,created_at,updated_at) values ('15510000-0000-4000-8000-000000000002','15510000-0000-4000-8000-000000000001',now(),now());
insert into public.org_members (org_id,user_id,role)
select org_id, '15510000-0000-4000-8000-000000000001', 'editor' from public.brands where id=current_setting('ipix.test_ba')::uuid;
set local role authenticated;
do $$
declare
  aid uuid := (current_setting('ipix.test_approval')::jsonb->>'approvalId')::uuid;
  r jsonb;
begin
  perform set_config('request.jwt.claims','{"sub":"15510000-0000-4000-8000-000000000001","session_id":"15510000-0000-4000-8000-000000000002","is_anonymous":false}',true);
  r := public.save_approved_shoot(aid);
  if r->>'code' is distinct from 'FORBIDDEN' or r ? 'shootId' then raise exception 'Another actor replayed the save: %',r; end if;
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_a'),true);
  if public.save_approved_shoot(aid)->>'shootId' is distinct from current_setting('ipix.test_saved')::jsonb->>'shootId' then
    raise exception 'Original actor lost replay';
  end if;
end $$;
reset role;
-- IPI-1551: an unknown saver (for example a deleted account) fails closed, even for the original actor.
update shoot.shoots set created_by=null where id=(current_setting('ipix.test_saved')::jsonb->>'shootId')::uuid;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_a'),true);
  if public.save_approved_shoot((current_setting('ipix.test_approval')::jsonb->>'approvalId')::uuid)->>'code' is distinct from 'FORBIDDEN' then
    raise exception 'Replay allowed with unknown saver';
  end if;
end $$;
reset role;
update shoot.shoots set created_by=current_setting('ipix.test_a')::uuid where id=(current_setting('ipix.test_saved')::jsonb->>'shootId')::uuid;
delete from auth.users where id='15510000-0000-4000-8000-000000000001';
set local role service_role;
do $$
declare
  newer jsonb;
begin
  newer := public.stage_shoot_plan_revision(current_setting('ipix.test_ba')::uuid,
    'local-run',current_setting('ipix.test_plan')::jsonb,current_setting('ipix.test_a')::uuid);
  if newer->>'revision' is distinct from '2' then raise exception 'New revision failed'; end if;
  perform set_config('ipix.test_newer',newer::text,true);
end $$;
reset role;
set local role authenticated;
do $$
declare
  staged jsonb := current_setting('ipix.test_approval')::jsonb;
  newer jsonb := current_setting('ipix.test_newer')::jsonb;
  aid uuid := (newer->>'approvalId')::uuid;
begin
  perform set_config('request.jwt.claims',current_setting('ipix.test_claim_a'),true);
  if public.save_approved_shoot((staged->>'approvalId')::uuid)->>'shootId'
    is distinct from current_setting('ipix.test_saved')::jsonb->>'shootId' then raise exception 'Replay after newer revision failed'; end if;
  if public.decide_shoot_plan_revision(aid,2,newer->>'planHash','rejected','local-reject')->>'ok' is distinct from 'true' then raise exception 'Reject failed'; end if;
  if public.save_approved_shoot(aid)->>'code' is distinct from 'NOT_APPROVED' then raise exception 'Rejected save accepted'; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from shoot.shoots) is distinct from 1::bigint or (select count(*) from shoot.shot_list) is distinct from 24::bigint then
    raise exception 'Unexpected durable row counts';
  end if;
end $$;
rollback;

begin;
-- HTTP fixtures are tested in the next phase; independently prove the same-shoot
-- and same-brand FK constraints at the database boundary using disposable rows.
do $$
declare
  a uuid;
  b uuid;
  ba uuid;
  bb uuid;
  pa uuid;
  pb uuid;
  sa uuid;
  sb uuid;
  shot_a uuid;
  deliverable_b uuid;
begin
  select id into strict a from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict b from auth.users where email='ipi1516-owner-b@example.com';
  select id into strict ba from public.brands where user_id=a;
  select id into strict bb from public.brands where user_id=b;
  insert into shoot.shoot_plan_approvals(brand_id,workflow_run_id,revision,plan,plan_hash)
    values(ba,'fk-a',1,'{}','synthetic-a') returning id into pa;
  insert into shoot.shoot_plan_approvals(brand_id,workflow_run_id,revision,plan,plan_hash)
    values(bb,'fk-b',1,'{}','synthetic-b') returning id into pb;
  insert into shoot.shoots(brand_id,name,type,approval_id,approval_revision,approval_plan_hash,approved_plan,planned_shoot_type)
    values(ba,'A','studio_ecommerce',pa,1,'synthetic-a','{}','ecommerce_pdp') returning id into sa;
  insert into shoot.shoots(brand_id,name,type,approval_id,approval_revision,approval_plan_hash,approved_plan,planned_shoot_type)
    values(bb,'B','studio_ecommerce',pb,1,'synthetic-b','{}','ecommerce_pdp') returning id into sb;
  insert into shoot.shot_list(shoot_id,description) values(sa,'Synthetic shot') returning id into shot_a;
  insert into shoot.shoot_deliverables(shoot_id,channel,quantity) values(sb,'shopify',1) returning id into deliverable_b;
  begin
    insert into shoot.shot_deliverable_links(shot_id,deliverable_id,shoot_id) values(shot_a,deliverable_b,sa);
    raise exception 'Cross-shoot link accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    update shoot.shoots set brand_id=bb where id=sa;
    raise exception 'Saved brand reassignment accepted';
  exception when check_violation then null;
  end;
  begin
    update shoot.shoot_plan_approvals set plan='{"changed":true}' where id=pa;
    raise exception 'Staged plan mutation accepted';
  exception when check_violation then null;
  end;
  -- A brand mismatch must also fail for an approval not yet used by a shoot.
  insert into shoot.shoot_plan_approvals(brand_id,workflow_run_id,revision,plan,plan_hash)
    values(ba,'fk-unused',1,'{}','synthetic-unused') returning id into pa;
  begin
    insert into shoot.shoots(brand_id,name,type,approval_id,approval_revision,approval_plan_hash,approved_plan,planned_shoot_type)
      values(bb,'Foreign','studio_ecommerce',pa,1,'synthetic-unused','{}','ecommerce_pdp');
    raise exception 'Cross-brand approval accepted';
  exception when foreign_key_violation then null;
  end;
end $$;
rollback;


-- Index shape and private helper ACL are part of the approved boundary.
do $$
begin
  if not exists (
    select 1 from pg_index i
    join pg_class c on c.oid=i.indrelid
    join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attnum=i.indkey[0]
    where n.nspname='shoot' and c.relname='shot_deliverable_links'
      and a.attname='shoot_id' and i.indisvalid and i.indisready
      and i.indpred is null
  ) then raise exception 'Missing shoot link readback index'; end if;
  if has_function_privilege('anon','ipix_private.has_current_shoot_session()','EXECUTE')
    or has_function_privilege('authenticated','ipix_private.has_current_shoot_session()','EXECUTE')
    or has_function_privilege('service_role','ipix_private.has_current_shoot_session()','EXECUTE') then
    raise exception 'Unexpected session helper grant';
  end if;
end $$;


-- Declarative quality migration preserves the private table and approval boundaries.
do $$
begin
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where c.relkind='r' and n.nspname in ('public','shoot')
      and obj_description(c.oid,'pg_class') is not null) <> 11 then
    raise exception 'Missing business table comments';
  end if;
  -- The existing constraint indexes supply the selective leading columns.
  if not exists (select 1 from pg_index i
      where i.indexrelid=to_regclass('shoot.shoots_approval_id_key')
      and i.indrelid='shoot.shoots'::regclass and i.indisvalid and i.indisready
      and i.indisunique and i.indpred is null
      and pg_get_indexdef(i.indexrelid) like '%(approval_id)') then
    raise exception 'Missing unique approval lookup index';
  end if;
  if not exists (select 1 from pg_index i
      where i.indexrelid=to_regclass('shoot.shot_deliverable_links_pkey')
      and i.indrelid='shoot.shot_deliverable_links'::regclass
      and i.indisvalid and i.indisready and i.indisprimary
      and pg_get_indexdef(i.indexrelid) like '%(shot_id, deliverable_id)') then
    raise exception 'Missing shot-leading primary key index';
  end if;
  if to_regclass('shoot.shoots_approval_brand_idx') is not null
    or to_regclass('shoot.links_shot_same_shoot_idx') is not null then
    raise exception 'Redundant FK index added';
  end if;
  if (select count(*) from pg_policy
      where polrelid='public.org_members'::regclass and polpermissive and polcmd='d') <> 1 then
    raise exception 'Unexpected permissive membership delete policy count';
  end if;
end $$;

-- A shared reference link can only refer to an existing reference and an
-- authenticated image. These rollback-only checks never contact Cloudinary.
do $$
declare
  r uuid;
begin
  select reference_id into strict r from shoot.shot_type_reference_media limit 1;
  begin
    update shoot.shot_type_reference_media set delivery_type='upload' where reference_id=r;
    raise exception 'Public delivery accepted';
  exception when check_violation then null;
  end;
  begin
    update shoot.shot_type_reference_media set reference_id=gen_random_uuid() where reference_id=r;
    raise exception 'Missing reference accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    update shoot.shot_type_reference_media set version=0 where reference_id=r;
    raise exception 'Invalid media version accepted';
  exception when check_violation then null;
  end;
  if has_function_privilege('anon','ipix_private.list_shoot_reference_media()','EXECUTE')
    or has_function_privilege('service_role','ipix_private.list_shoot_reference_media()','EXECUTE')
    or not has_function_privilege('authenticated','ipix_private.list_shoot_reference_media()','EXECUTE') then
    raise exception 'Unexpected private reference media helper grant';
  end if;
end $$;
