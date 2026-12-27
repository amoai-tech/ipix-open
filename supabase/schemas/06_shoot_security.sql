-- Private shoot relations are deny-by-default; no API role can directly read or write them.
-- All authorized access is through the narrowly scoped RPCs below.

grant usage on schema ipix_private to service_role;

alter table shoot.shoot_plan_approvals enable row level security;

revoke all on table shoot.shoot_plan_approvals from public, anon, authenticated, service_role;

alter table shoot.shoots enable row level security;

revoke all on table shoot.shoots from public, anon, authenticated, service_role;

alter table shoot.shoot_deliverables enable row level security;

revoke all on table shoot.shoot_deliverables from public, anon, authenticated, service_role;

alter table shoot.shot_type_references enable row level security;

revoke all on table shoot.shot_type_references from public, anon, authenticated, service_role;

alter table shoot.shot_list enable row level security;

revoke all on table shoot.shot_list from public, anon, authenticated, service_role;

alter table shoot.shot_deliverable_links enable row level security;

revoke all on table shoot.shot_deliverable_links from public, anon, authenticated, service_role;

revoke all on function ipix_private.protect_shoot_revision() from public,anon,authenticated,service_role;

revoke all on function ipix_private.protect_saved_shoot() from public,anon,authenticated,service_role;

revoke all on function ipix_private.validate_itemized_shoot_budget() from public,anon,authenticated,service_role;

revoke all on function ipix_private.protect_reference_key() from public,anon,authenticated,service_role;

create function public.stage_shoot_plan_revision(p_brand_id uuid, p_workflow_run_id text, p_plan jsonb, p_staged_by uuid, p_agent_thread_id text default null, p_expires_at timestamptz default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.stage_shoot_plan_revision(p_brand_id, p_workflow_run_id, p_plan, p_staged_by, p_agent_thread_id, p_expires_at)
$$;

revoke all on function ipix_private.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) from public,anon,authenticated,service_role;

revoke all on function public.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) from public,anon,authenticated,service_role;

grant execute on function ipix_private.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) to service_role;

grant execute on function public.stage_shoot_plan_revision(uuid,text,jsonb,uuid,text,timestamptz) to service_role;

create function public.submit_shoot_plan_proposal(p_brand_id uuid, p_request jsonb, p_plan jsonb, p_idempotency_key text) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.submit_shoot_plan_proposal(p_brand_id, p_request, p_plan, p_idempotency_key)
$$;

revoke all on function ipix_private.submit_shoot_plan_proposal(uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;

revoke all on function public.submit_shoot_plan_proposal(uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;

grant execute on function ipix_private.submit_shoot_plan_proposal(uuid,jsonb,jsonb,text) to authenticated;

grant execute on function public.submit_shoot_plan_proposal(uuid,jsonb,jsonb,text) to authenticated;

create function public.decide_shoot_plan_revision(p_approval_id uuid, p_revision integer, p_plan_hash text, p_decision text, p_idempotency_key text, p_note text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.decide_shoot_plan_revision(p_approval_id, p_revision, p_plan_hash, p_decision, p_idempotency_key, p_note)
$$;

revoke all on function ipix_private.decide_shoot_plan_revision(uuid,integer,text,text,text,text) from public,anon,authenticated,service_role;

revoke all on function public.decide_shoot_plan_revision(uuid,integer,text,text,text,text) from public,anon,authenticated,service_role;

grant execute on function ipix_private.decide_shoot_plan_revision(uuid,integer,text,text,text,text) to authenticated;

grant execute on function public.decide_shoot_plan_revision(uuid,integer,text,text,text,text) to authenticated;

create function public.get_shoot_plan_approval(p_approval_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_shoot_plan_approval(p_approval_id)
$$;

revoke all on function ipix_private.get_shoot_plan_approval(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_shoot_plan_approval(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_shoot_plan_approval(uuid) to authenticated;

grant execute on function public.get_shoot_plan_approval(uuid) to authenticated;

create function public.get_shoot_plan_approval_proof(p_approval_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_shoot_plan_approval_proof(p_approval_id)
$$;

revoke all on function ipix_private.get_shoot_plan_approval_proof(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_shoot_plan_approval_proof(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_shoot_plan_approval_proof(uuid) to service_role;

grant execute on function public.get_shoot_plan_approval_proof(uuid) to service_role;

create function public.save_approved_shoot(p_approval_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select ipix_private.save_approved_shoot(p_approval_id)
$$;

revoke all on function ipix_private.save_approved_shoot(uuid) from public,anon,authenticated,service_role;

revoke all on function public.save_approved_shoot(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.save_approved_shoot(uuid) to authenticated;

grant execute on function public.save_approved_shoot(uuid) to authenticated;

create function public.get_saved_shoot(p_shoot_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.get_saved_shoot(p_shoot_id)
$$;

revoke all on function ipix_private.get_saved_shoot(uuid) from public,anon,authenticated,service_role;

revoke all on function public.get_saved_shoot(uuid) from public,anon,authenticated,service_role;

grant execute on function ipix_private.get_saved_shoot(uuid) to authenticated;

grant execute on function public.get_saved_shoot(uuid) to authenticated;

create function public.list_shoot_references() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select ipix_private.list_shoot_references()
$$;

revoke all on function ipix_private.list_shoot_references() from public,anon,authenticated,service_role;

revoke all on function public.list_shoot_references() from public,anon,authenticated,service_role;

grant execute on function ipix_private.list_shoot_references() to authenticated;

grant execute on function public.list_shoot_references() to authenticated;
