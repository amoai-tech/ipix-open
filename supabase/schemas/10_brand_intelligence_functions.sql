-- Trusted stage is not human approval. Native actor transport is a separate gate.
create function ipix_private.stage_brand_intelligence_draft(
  p_brand_id uuid, p_workflow_run_id text, p_profile jsonb, p_scores jsonb, p_staged_by uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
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
$$;

-- Read one exact pending revision. Never combine a new payload with an old hash.
create function ipix_private.get_brand_draft_snapshot(p_brand_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_draft public.brand_intake_drafts%rowtype;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  if not exists (select 1 from public.brands b where b.id=p_brand_id
      and ipix_private.membership_role(b.org_id) is not null) then
    return jsonb_build_object('ok',false,'code','NOT_FOUND');
  end if;
  select * into v_draft from public.brand_intake_drafts where brand_id=p_brand_id order by revision desc limit 1;
  if not found or exists (select 1 from public.brand_profile_approvals where draft_id=v_draft.id) then
    return jsonb_build_object('ok',true,'draft',null,'hash',null,'revision',null);
  end if;
  return jsonb_build_object('ok',true,'draft',v_draft.draft_profile || jsonb_build_object('_draft_scores',v_draft.draft_scores,'_workflow_run_id',v_draft.workflow_run_id),
    'hash',v_draft.draft_hash,'revision',v_draft.revision);
end;
$$;

create function ipix_private.decide_brand_intelligence_draft(
  p_brand_id uuid,p_expected_draft_hash text,p_decision text
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_draft public.brand_intake_drafts%rowtype;
  v_final public.brand_profile_approvals%rowtype;
  v_approval uuid;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  -- Hold the session row so a concurrent revocation cannot commit between the check and the decision.
  perform 1 from auth.sessions s
    where s.user_id = v_actor
      and s.id = case
        when (auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then (auth.jwt()->>'session_id')::uuid
        else null
      end
      and (s.not_after is null or s.not_after > now())
    for share;
  if not found then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  -- Approving and rejecting are the person's own acts, never an app's token.
  if (auth.jwt()->>'client_id') is not null then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  if p_decision is null or p_decision not in ('approved','rejected')
    or coalesce(p_expected_draft_hash,'') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok',false,'code','INVALID_INPUT');
  end if;
  v_role := ipix_private.shoot_actor_role(p_brand_id,v_actor);
  if coalesce(v_role,'') not in ('owner','editor') then
    return jsonb_build_object('ok',false,'code','FORBIDDEN');
  end if;
  -- Same brand lock as staging: no later draft can supersede a decision mid-write.
  perform 1 from public.brands where id=p_brand_id for update;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  select * into v_draft from public.brand_intake_drafts
    where brand_id=p_brand_id and draft_hash=p_expected_draft_hash;
  if not found then return jsonb_build_object('ok',false,'code','STALE_DRAFT'); end if;
  select * into v_final from public.brand_profile_approvals where draft_id=v_draft.id;
  if found then
    if v_final.decision<>p_decision then
      return jsonb_build_object('ok',false,'code','DECISION_FINALIZED');
    end if;
    return jsonb_build_object('ok',true,'code','ALREADY_' || upper(p_decision),'approvalId',v_final.id,
      'revision',v_draft.revision,'draftHash',v_draft.draft_hash);
  end if;
  if exists (select 1 from public.brand_intake_drafts where brand_id=p_brand_id and revision>v_draft.revision) then
    return jsonb_build_object('ok',false,'code','STALE_DRAFT');
  end if;
  if ipix_private.valid_brand_draft(v_draft.draft_profile,v_draft.draft_scores) is not true then
    return jsonb_build_object('ok',false,'code','INVALID_DRAFT');
  end if;
  -- A human may reject an incomplete candidate. Approval requires every required claim.
  if p_decision = 'approved'
    and jsonb_array_length(coalesce(v_draft.draft_profile->'missingClaims','[]'::jsonb)) > 0 then
    return jsonb_build_object('ok',false,'code','INCOMPLETE_DRAFT');
  end if;
  insert into public.brand_profile_approvals(brand_id,draft_id,decision,decided_by)
    values(p_brand_id,v_draft.id,p_decision,v_actor) returning id into v_approval;
  if p_decision='approved' then
    update public.brands set ai_profile=v_draft.draft_profile, approved_profile_at=now(),
      approved_by=v_actor,approved_profile_version=v_draft.revision,approved_draft_hash=v_draft.draft_hash,
      intake_status='ready' where id=p_brand_id;
    delete from public.brand_scores where brand_id=p_brand_id;
    insert into public.brand_scores(brand_id,approval_id,score_type,score,score_version,source,details)
      select p_brand_id,v_approval,r->>'score_type',(r->>'score')::numeric,(r->>'score_version')::numeric::integer,r->>'source',r->'details'
      from jsonb_array_elements(v_draft.draft_scores) as s(r);
  else
    update public.brands set intake_status=(case when approved_profile_at is null then 'brand_created' else 'ready' end)::public.brand_intake_status
      where id=p_brand_id;
  end if;
  return jsonb_build_object('ok',true,'code',upper(p_decision),'approvalId',v_approval,
    'revision',v_draft.revision,'draftHash',v_draft.draft_hash);
end;
$$;

create function ipix_private.get_approved_brand_intelligence(p_brand_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_brand public.brands%rowtype;
  v_scores jsonb;
begin
  if ipix_private.has_current_shoot_session() is not true then
    return jsonb_build_object('ok',false,'code','UNAUTHENTICATED');
  end if;
  select * into v_brand from public.brands b where b.id=p_brand_id
    and ipix_private.membership_role(b.org_id) is not null;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  if v_brand.approved_profile_at is null then
    return jsonb_build_object('ok',true,'profile',null,'scores','[]'::jsonb,'revision',null,'hash',null);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('score_type',score_type,'score',score,
      'score_version',score_version,'source',source,'details',details) order by score_type),'[]'::jsonb)
    into v_scores from public.brand_scores where brand_id=p_brand_id;
  return jsonb_build_object('ok',true,'profile',v_brand.ai_profile,'scores',v_scores,
    'revision',v_brand.approved_profile_version,'hash',v_brand.approved_draft_hash);
end;
$$;

-- Preserve the narrow public approval/rejection contract, not the legacy crawler.
create function public.stage_brand_intelligence_draft(p_brand_id uuid,p_workflow_run_id text,p_profile jsonb,p_scores jsonb,p_staged_by uuid)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select ipix_private.stage_brand_intelligence_draft(p_brand_id,p_workflow_run_id,p_profile,p_scores,p_staged_by)
$$;
create function public.get_brand_draft_snapshot(p_brand_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_brand_draft_snapshot(p_brand_id)
$$;
create function public.approve_brand_intelligence_draft(p_brand_id uuid,p_expected_draft_hash text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select ipix_private.decide_brand_intelligence_draft(p_brand_id,p_expected_draft_hash,'approved')
$$;
create function public.reject_brand_intelligence_draft(p_brand_id uuid,p_expected_draft_hash text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select ipix_private.decide_brand_intelligence_draft(p_brand_id,p_expected_draft_hash,'rejected')
$$;
create function public.get_approved_brand_intelligence(p_brand_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_approved_brand_intelligence(p_brand_id)
$$;

comment on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) is 'Trusted server staging only. p_staged_by must be the verified actor; never accept it from a browser or model.';
comment on function ipix_private.decide_brand_intelligence_draft(uuid,text,text) is 'Human approval or rejection only. Approval requires a complete draft; rejection may close an incomplete candidate.';
revoke all on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid), public.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function ipix_private.get_brand_draft_snapshot(uuid),public.get_brand_draft_snapshot(uuid),ipix_private.decide_brand_intelligence_draft(uuid,text,text),public.approve_brand_intelligence_draft(uuid,text),public.reject_brand_intelligence_draft(uuid,text),ipix_private.get_approved_brand_intelligence(uuid),public.get_approved_brand_intelligence(uuid) from public,anon,authenticated,service_role;
grant execute on function ipix_private.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid),public.stage_brand_intelligence_draft(uuid,text,jsonb,jsonb,uuid) to service_role;
grant execute on function ipix_private.get_brand_draft_snapshot(uuid),public.get_brand_draft_snapshot(uuid),ipix_private.decide_brand_intelligence_draft(uuid,text,text),public.approve_brand_intelligence_draft(uuid,text),public.reject_brand_intelligence_draft(uuid,text),ipix_private.get_approved_brand_intelligence(uuid),public.get_approved_brand_intelligence(uuid) to authenticated;
