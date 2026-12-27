set local check_function_bodies = off;

create or replace function ipix_private.stage_brand_intelligence_draft (
  p_brand_id        uuid,
  p_workflow_run_id text,
  p_profile         jsonb,
  p_scores          jsonb,
  p_staged_by       uuid
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
  AS $function$
declare
  v_role text;
  v_hash text;
  v_revision integer;
  v_id uuid;
  v_existing public.brand_intake_drafts%rowtype;
  v_decision text;
begin
  if p_brand_id is null or p_staged_by is null or p_profile is null or p_scores is null
    or length(coalesce(p_workflow_run_id,'')) not between 1 and 256 or coalesce(p_workflow_run_id,'') !~ '[^[:space:]]'
    or length(p_workflow_run_id) > 256
  then return jsonb_build_object('ok',false,'code','INVALID_INPUT'); end if;
  if ipix_private.valid_brand_draft(p_profile,p_scores) is not true then
    return jsonb_build_object('ok',false,'code','INVALID_DRAFT');
  end if;
  v_role := ipix_private.shoot_actor_role(p_brand_id,p_staged_by);
  if coalesce(v_role,'') not in ('owner','editor') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  -- Lock run identity and the brand before allocating a revision.
  perform pg_advisory_xact_lock(hashtextextended('brand-intelligence:' || p_workflow_run_id,0));
  perform 1 from public.brands where id=p_brand_id for update;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  if exists (select 1 from public.brand_intake_drafts
      where workflow_run_id=p_workflow_run_id and brand_id<>p_brand_id) then
    return jsonb_build_object('ok',false,'code','REVISION_CONFLICT');
  end if;
  v_hash := encode(extensions.digest(jsonb_build_object('profile',p_profile,'scores',p_scores,'workflowRunId',p_workflow_run_id)::text,'sha256'),'hex');
  select * into v_existing from public.brand_intake_drafts where brand_id=p_brand_id and draft_hash=v_hash;
  if found then
    -- An idempotent retry is pending only if it is still the latest undecided draft.
    if exists (select 1 from public.brand_intake_drafts
        where brand_id=p_brand_id and revision>v_existing.revision) then
      return jsonb_build_object('ok',false,'code','STALE_DRAFT');
    end if;
    select decision into v_decision from public.brand_profile_approvals where draft_id=v_existing.id;
    if found then
      return jsonb_build_object('ok',false,'code','DECISION_FINALIZED','decision',v_decision);
    end if;
    return jsonb_build_object('ok',true,'code','ALREADY_STAGED','draftId',v_existing.id,'revision',v_existing.revision,'draftHash',v_hash);
  end if;
  select coalesce(max(revision),0)+1 into v_revision from public.brand_intake_drafts where brand_id=p_brand_id;
  insert into public.brand_intake_drafts(brand_id,revision,workflow_run_id,draft_hash,draft_profile,draft_scores,staged_by)
    values(p_brand_id,v_revision,p_workflow_run_id,v_hash,p_profile,p_scores,p_staged_by) returning id into v_id;
  update public.brands set intake_status='draft_ready' where id=p_brand_id;
  return jsonb_build_object('ok',true,'code','STAGED','draftId',v_id,'revision',v_revision,'draftHash',v_hash);
end;
$function$;
