-- Local guarded smoke only: retry exact finalized drafts as the trusted staging role.
begin;
select set_config('ipix.finalized_brand_qa', (
  select jsonb_agg(jsonb_build_object('brand_id',d.brand_id,'workflow_run_id',d.workflow_run_id,
    'profile',d.draft_profile,'scores',d.draft_scores,'actor',d.staged_by,'decision',a.decision))
  from public.brand_intake_drafts d join public.brand_profile_approvals a on a.draft_id=d.id
)::text,true) is not null;
set local role service_role;
do $$
declare
  items jsonb := current_setting('ipix.finalized_brand_qa')::jsonb;
  item jsonb;
  result jsonb;
begin
  if jsonb_array_length(items) is distinct from 2 then raise exception 'Expected two finalized drafts'; end if;
  for item in select value from jsonb_array_elements(items) loop
    result := public.stage_brand_intelligence_draft((item->>'brand_id')::uuid,item->>'workflow_run_id',
      item->'profile',item->'scores',(item->>'actor')::uuid);
    if result is distinct from jsonb_build_object('ok',false,'code','DECISION_FINALIZED','decision',item->>'decision') then
      raise exception 'Finalized stage replay incorrectly reported pending';
    end if;
  end loop;
end $$;
reset role;
rollback;
