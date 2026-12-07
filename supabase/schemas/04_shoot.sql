-- IPI-1517: six private shoot tables adapted from the pinned catalog.
-- No legacy rows, media, product or asset dependencies.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create schema shoot;
revoke all on schema shoot from public, anon, authenticated, service_role;
create extension if not exists pgcrypto with schema extensions;

create type shoot.channel as enum ('instagram_feed', 'instagram_story', 'instagram_reel', 'tiktok', 'pinterest', 'amazon', 'shopify', 'facebook', 'youtube', 'website');

create type shoot.shoot_status as enum ('planning', 'active', 'post_production', 'complete', 'archived');

create type shoot.shoot_type as enum ('lifestyle_beach', 'lifestyle_city', 'lifestyle_interior', 'studio_white', 'studio_ecommerce', 'editorial_vogue', 'editorial_campaign', 'video_motion');

create type shoot.shot_status as enum ('pending', 'captured', 'approved');

create table shoot.shoot_plan_approvals (
  id uuid default gen_random_uuid() not null,
  brand_id uuid not null,
  workflow_run_id text not null,
  agent_thread_id text,
  revision integer not null,
  plan jsonb not null,
  plan_hash text not null,
  status text default 'pending'::text not null,
  staged_by uuid,
  decided_by uuid,
  decided_at timestamp with time zone,
  decision_note text,
  idempotency_key text,
  request_hash text,
  result_payload jsonb,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  constraint shoot_plan_approvals_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE CASCADE,
  constraint shoot_plan_approvals_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoot_plan_approvals_pkey PRIMARY KEY (id),
  constraint shoot_plan_approvals_plan_hash_check CHECK ((plan_hash <> ''::text)),
  constraint shoot_plan_approvals_revision_check CHECK ((revision > 0)),
  constraint shoot_plan_approvals_staged_by_fkey FOREIGN KEY (staged_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoot_plan_approvals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'changes_requested'::text, 'cancelled'::text]))),
  constraint shoot_plan_approvals_workflow_run_id_revision_key UNIQUE (workflow_run_id, revision),
  constraint approval_brand_identity unique (id,brand_id),
  constraint approval_plan_object check (jsonb_typeof(plan) = 'object')
);

create table shoot.shot_type_references (
  id uuid default gen_random_uuid() not null,
  category text not null,
  subcategory text not null,
  angle text not null,
  description text not null,
  channel_fit text[] not null,
  model_type text,
  background text,
  tags text[] default '{}'::text[],
  created_at timestamp with time zone default now(),
  reference_key text not null,
  constraint shot_type_references_pkey PRIMARY KEY (id),
  constraint shot_type_references_reference_key_format CHECK ((reference_key ~ '^[a-z0-9_]+$'::text)),
  constraint shot_type_references_reference_key_key UNIQUE (reference_key)
);

create table shoot.shoots (
  id uuid default gen_random_uuid() not null,
  brand_id uuid not null,
  name text not null,
  type shoot.shoot_type not null,
  status shoot.shoot_status default 'planning'::shoot.shoot_status not null,
  start_date date,
  end_date date,
  location text,
  brief text,
  mood_board_urls text[],
  target_channels shoot.channel[],
  dna_score integer,
  estimated_budget numeric(10,2),
  actual_cost numeric(10,2),
  currency text default 'USD'::text not null,
  budget_breakdown jsonb,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  approval_id uuid,
  approval_revision integer,
  approval_plan_hash text,
  approved_plan jsonb,
  planned_shoot_type text,
  constraint shoots_approval_id_fkey FOREIGN KEY (approval_id) REFERENCES shoot.shoot_plan_approvals(id) ON DELETE RESTRICT,
  constraint shoots_approval_id_key UNIQUE (approval_id),
  constraint shoots_approval_provenance_complete CHECK ((((approval_id IS NULL) AND (approval_revision IS NULL) AND (approval_plan_hash IS NULL) AND (approved_plan IS NULL) AND (planned_shoot_type IS NULL)) OR ((approval_id IS NOT NULL) AND (approval_revision IS NOT NULL) AND (approval_plan_hash IS NOT NULL) AND (approved_plan IS NOT NULL) AND (planned_shoot_type IS NOT NULL)))),
  constraint shoots_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE CASCADE,
  constraint shoots_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint shoots_dna_score_check CHECK (((dna_score >= 0) AND (dna_score <= 100))),
  constraint shoots_pkey PRIMARY KEY (id),
  constraint shoots_approval_brand_fkey foreign key (approval_id,brand_id) references shoot.shoot_plan_approvals(id,brand_id) on delete restrict,
  constraint shoots_approved_only check (approval_id is not null),
  constraint shoots_date_order check (start_date is null or end_date is null or start_date <= end_date)
);

create table shoot.shoot_deliverables (
  id uuid default gen_random_uuid() not null,
  shoot_id uuid not null,
  channel shoot.channel not null,
  format text,
  quantity integer not null,
  aspect_ratio text,
  status text default 'planned'::text not null,
  origin text default 'ai_approved'::text not null,
  created_at timestamp with time zone default now() not null,
  constraint shoot_deliverables_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai_approved'::text]))),
  constraint shoot_deliverables_pkey PRIMARY KEY (id),
  constraint shoot_deliverables_quantity_check CHECK ((quantity > 0)),
  constraint shoot_deliverables_shoot_id_fkey FOREIGN KEY (shoot_id) REFERENCES shoot.shoots(id) ON DELETE CASCADE,
  constraint shoot_deliverables_status_check CHECK ((status = ANY (ARRAY['planned'::text, 'covered'::text, 'delivered'::text]))),
  constraint shoot_deliverables_shoot_identity unique (id,shoot_id)
);

create table shoot.shot_list (
  id uuid default gen_random_uuid() not null,
  shoot_id uuid not null,
  description text not null,
  channel shoot.channel,
  aspect_ratio text,
  style_notes text,
  priority text default 'medium'::text,
  status shoot.shot_status default 'pending'::shoot.shot_status not null,
  "order" integer default 0 not null,
  origin text default 'manual'::text not null,
  created_at timestamp with time zone default now() not null,
  angle text,
  lighting text,
  reference_id uuid,
  constraint shot_list_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai_approved'::text]))),
  constraint shot_list_pkey PRIMARY KEY (id),
  constraint shot_list_reference_id_fkey FOREIGN KEY (reference_id) REFERENCES shoot.shot_type_references(id) ON DELETE RESTRICT,
  constraint shot_list_shoot_id_fkey FOREIGN KEY (shoot_id) REFERENCES shoot.shoots(id) ON DELETE CASCADE,
  constraint shot_list_shoot_identity unique (id,shoot_id)
);

create table shoot.shot_deliverable_links (
  shot_id uuid not null,
  deliverable_id uuid not null,
  shoot_id uuid not null,
  constraint shot_deliverable_links_pkey PRIMARY KEY (shot_id, deliverable_id),
  constraint links_shot_same_shoot foreign key (shot_id,shoot_id) references shoot.shot_list(id,shoot_id) on delete cascade,
  constraint links_deliverable_same_shoot foreign key (deliverable_id,shoot_id) references shoot.shoot_deliverables(id,shoot_id) on delete cascade
);

create index approvals_brand_idx on shoot.shoot_plan_approvals(brand_id);

create index approvals_staged_idx on shoot.shoot_plan_approvals(staged_by);

create index approvals_decided_idx on shoot.shoot_plan_approvals(decided_by);

create index shoots_brand_idx on shoot.shoots(brand_id);

create index shoots_creator_idx on shoot.shoots(created_by);

create index deliverables_shoot_idx on shoot.shoot_deliverables(shoot_id);

create index shots_shoot_idx on shoot.shot_list(shoot_id);

create index shots_reference_idx on shoot.shot_list(reference_id);

create index links_deliverable_idx on shoot.shot_deliverable_links(deliverable_id,shoot_id);

-- Readback filters links by shoot, not by either child foreign key.
create index links_shoot_idx on shoot.shot_deliverable_links(shoot_id);


-- Cover the complete composite foreign keys, without replacing existing readback indexes.
create index shoots_approval_brand_idx on shoot.shoots (approval_id, brand_id);
create index links_shot_same_shoot_idx on shoot.shot_deliverable_links (shot_id, shoot_id);

comment on table shoot.shoot_plan_approvals is 'Immutable photoshoot plan revisions with exact human approval and replay evidence.';
comment on table shoot.shoots is 'Canonical saved photoshoots associated with an approved plan and brand.';
comment on table shoot.shoot_deliverables is 'Required photoshoot media formats, quantities and destination channels.';
comment on table shoot.shot_type_references is 'Text-only photography reference catalog for the approved Planner reader.';
comment on table shoot.shot_list is 'Individual planned shots with creative directions and optional reference identifiers.';
comment on table shoot.shot_deliverable_links is 'Same-shoot links associating individual shots with their required deliverables.';
