-- Run only inside the guarded disposable smoke; transaction opened by renderer.
do $$
declare
  item jsonb;
  a uuid;
  b uuid;
  ba uuid;
  bb uuid;
  rows jsonb;
  profile jsonb;
  invalid jsonb;
  r text;
  t text;
begin
  select id into strict a from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict b from auth.users where email='ipi1516-owner-b@example.com';
  select id into strict ba from public.brands where user_id=a;
  select id into strict bb from public.brands where user_id=b;
  perform set_config('ipix.brand_a',ba::text,true);
  perform set_config('ipix.brand_b',bb::text,true);
  perform set_config('ipix.actor_a',a::text,true);
  perform set_config('ipix.actor_b',b::text,true);
  foreach t in array array['brand_intake_drafts','brand_profile_approvals','brand_scores'] loop
    if not (select relrowsecurity from pg_class where oid=('public.' || t)::regclass) then
      raise exception 'RLS not enabled: %',t;
    end if;
    foreach r in array array['anon','authenticated','service_role'] loop
      if has_table_privilege(r,'public.' || t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege(r,'public.' || t,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'Direct table grants: % %',r,t;
      end if;
    end loop;
  end loop;
  foreach r in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(r,'public.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid)','EXECUTE') is distinct from (r='service_role')
      or has_function_privilege(r,'ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid)','EXECUTE') is distinct from (r='service_role')
      or has_function_privilege(r,'public.approve_brand_intelligence_draft(uuid,text)','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'public.reject_brand_intelligence_draft(uuid,text)','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'public.get_brand_draft_snapshot(uuid)','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'public.get_approved_brand_intelligence(uuid)','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'ipix_private.decide_brand_intelligence_draft(uuid,text,text)','EXECUTE') is distinct from (r='authenticated')
      or has_function_privilege(r,'ipix_private.valid_brand_draft(jsonb,jsonb)','EXECUTE')
      or has_function_privilege(r,'ipix_private.valid_brand_evidence(jsonb)','EXECUTE') then
      raise exception 'Unexpected function grants: %',r;
    end if;
  end loop;
  for item in select value from jsonb_array_elements(current_setting('ipix.brand_qa')::jsonb->'fixtures') loop
    profile := item->'profile';
    rows := item->'score_rows';
    if ipix_private.valid_brand_draft(profile,rows) is not true then raise exception 'Valid fixture rejected'; end if;
    -- Every invalid fixture must fail independently.
    foreach invalid in array array[
      rows || jsonb_build_array(rows->0),
      jsonb_set(rows,'{0,score}','101'::jsonb),
      jsonb_set(rows,'{0,score}','-1'::jsonb),
      jsonb_set(rows,'{0,score_version}','1.5'::jsonb),
      jsonb_set(rows,'{0,score_type}','"unknown"'::jsonb),
      jsonb_set(rows,'{0,source}','"unknown"'::jsonb),
      rows-0,rows-4,
      jsonb_set(rows,'{0,details,evidence}','[]'::jsonb),
      jsonb_set(rows,'{0,score}','0'::jsonb),
      'null'::jsonb,'{}'::jsonb] loop
      if ipix_private.valid_brand_draft(profile,invalid) is distinct from false then raise exception 'Invalid scores accepted'; end if;
    end loop;
    foreach invalid in array array[
      jsonb_set(profile,'{scores,visual}','101'::jsonb),
      jsonb_set(profile,'{scores,unknown_score}','9999'::jsonb),
      jsonb_set(profile,'{scores,foo}','"bar"'::jsonb),
      jsonb_set(profile,'{sourceUrl}','"javascript:alert(1)"'::jsonb),
      jsonb_set(profile,'{tagline,evidence}','[]'::jsonb),
      profile-'category',
      profile || '{"_workflow_run_id":"forged"}'::jsonb,
      'null'::jsonb] loop
      if ipix_private.valid_brand_draft(invalid,rows) is distinct from false then raise exception 'Invalid profile accepted'; end if;
    end loop;
  end loop;
end $$;
-- Same-run X -> Y -> X replay: rollback the test-only revisions before normal QA.
savepoint same_run_replay;
set local role service_role;
do $$
declare
  items jsonb := current_setting('ipix.brand_qa')::jsonb->'fixtures';
  brand uuid := current_setting('ipix.brand_a')::uuid;
  actor uuid := current_setting('ipix.actor_a')::uuid;
  x jsonb := items->0;
  y jsonb := items->2;
  result jsonb;
begin
  result := public.stage_brand_intelligence_draft(brand,'brand-qa-same-run',
    jsonb_set(x->'profile','{scores,unknown_score}','9999'::jsonb),x->'score_rows',actor);
  if result->>'code' is distinct from 'INVALID_DRAFT' then
    raise exception 'Unknown score accepted by stage RPC';
  end if;
  result := public.stage_brand_intelligence_draft(brand,'brand-qa-same-run',x->'profile',x->'score_rows',actor);
  if result->>'code' is distinct from 'STAGED' then raise exception 'Same-run X stage failed'; end if;
  result := public.stage_brand_intelligence_draft(brand,'brand-qa-same-run',y->'profile',y->'score_rows',actor);
  if result->>'code' is distinct from 'STAGED' or result->>'revision' is distinct from '2' then
    raise exception 'Same-run Y stage failed';
  end if;
  result := public.stage_brand_intelligence_draft(brand,'brand-qa-same-run',x->'profile',x->'score_rows',actor);
  if result is distinct from '{"ok":false,"code":"STALE_DRAFT"}'::jsonb then
    raise exception 'Superseded same-run replay incorrectly accepted';
  end if;
end $$;
rollback to savepoint same_run_replay;
release savepoint same_run_replay;
set local role service_role;
do $$
declare
  item jsonb;
  actor uuid;
  brand uuid;
  result jsonb;
  replay jsonb;
  run_id text;
  a uuid := current_setting('ipix.actor_a')::uuid;
  b uuid := current_setting('ipix.actor_b')::uuid;
  ba uuid := current_setting('ipix.brand_a')::uuid;
  bb uuid := current_setting('ipix.brand_b')::uuid;
begin
  for item in select value from jsonb_array_elements(current_setting('ipix.brand_qa')::jsonb->'fixtures') loop
    actor := case when item->>'fixture_key' in ('fashion','jewelry') then a else b end;
    brand := case when actor=a then ba else bb end;
    run_id := 'brand-qa-' || (item->>'fixture_key');
    if public.stage_brand_intelligence_draft(brand,run_id,item->'profile',item->'score_rows',
      case when actor=a then b else a end)->>'code' is distinct from 'FORBIDDEN' then
      raise exception 'Foreign actor staged a draft';
    end if;
    if public.stage_brand_intelligence_draft(brand,run_id,item->'profile','[]'::jsonb,actor)->>'code' is distinct from 'INVALID_DRAFT' then
      raise exception 'Invalid artifact staged';
    end if;
    result := public.stage_brand_intelligence_draft(brand,run_id,item->'profile',item->'score_rows',actor);
    replay := public.stage_brand_intelligence_draft(brand,run_id,item->'profile',item->'score_rows',actor);
    if result->>'code' is distinct from 'STAGED' or replay->>'code' is distinct from 'ALREADY_STAGED'
      or result->>'draftId' is distinct from replay->>'draftId' then
      raise exception 'Stage/replay contract failed';
    end if;
    if public.stage_brand_intelligence_draft(case when actor=a then bb else ba end,run_id,item->'profile',item->'score_rows',
      case when actor=a then b else a end)->>'code' is distinct from 'REVISION_CONFLICT' then
      raise exception 'Run reused by another brand';
    end if;
  end loop;
  for item in select value from jsonb_array_elements(current_setting('ipix.brand_qa')::jsonb->'fixtures')
      where value->>'fixture_key' in ('fashion','beauty') loop
    actor := case when item->>'fixture_key'='fashion' then a else b end;
    brand := case when actor=a then ba else bb end;
    replay := public.stage_brand_intelligence_draft(brand,'brand-qa-' || (item->>'fixture_key'),
      item->'profile',item->'score_rows',actor);
    if replay is distinct from '{"ok":false,"code":"STALE_DRAFT"}'::jsonb then
      raise exception 'Superseded cross-run replay incorrectly accepted';
    end if;
  end loop;
end $$;
reset role;
commit;
