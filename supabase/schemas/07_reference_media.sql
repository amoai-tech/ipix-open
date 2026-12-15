-- Shared curated reference library only. No customer assets or signed URLs.
create table shoot.shot_type_reference_media (
  reference_id uuid primary key references shoot.shot_type_references(id) on delete restrict,
  cloudinary_asset_id text not null unique check (cloudinary_asset_id ~ '^[0-9a-f]{32}$'),
  public_id text not null unique check (length(public_id) between 1 and 255 and public_id !~ '[[:cntrl:]]'),
  version bigint not null check (version > 0),
  format text not null check (format in ('jpg', 'jpeg', 'png', 'webp', 'avif')),
  resource_type text not null default 'image' check (resource_type = 'image'),
  delivery_type text not null default 'authenticated' check (delivery_type = 'authenticated'),
  provenance_source text not null check (length(btrim(provenance_source)) > 0),
  source_approved_at timestamptz not null,
  imported_at timestamptz not null default now()
);

comment on table shoot.shot_type_reference_media is 'Curated shared photography reference image metadata; Cloudinary owns authenticated media bytes. Legacy approval timestamp is provenance, not a new customer approval.';

alter table shoot.shot_type_reference_media enable row level security;
revoke all on table shoot.shot_type_reference_media from public, anon, authenticated, service_role;

-- Add a separate read contract; preserve the text-only reference RPC unchanged.
-- Locators are metadata, never permission to deliver. No signature or URL is returned.
create function ipix_private.list_shoot_reference_media()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select ipix_private.has_current_shoot_session()) is true
    and exists (select 1 from public.org_members m where m.user_id=auth.uid())
    then coalesce((select jsonb_agg(to_jsonb(r) order by r.reference_key)
      from (
        select m.reference_id, s.reference_key, m.cloudinary_asset_id, m.public_id,
          m.version, m.format, m.resource_type, m.delivery_type
        from shoot.shot_type_reference_media m
        join shoot.shot_type_references s on s.id=m.reference_id
        order by s.reference_key limit 500
      ) r),'[]'::jsonb)
    else '[]'::jsonb end
$$;

create function public.list_shoot_reference_media()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select ipix_private.list_shoot_reference_media()
$$;

revoke all on function ipix_private.list_shoot_reference_media() from public,anon,authenticated,service_role;
revoke all on function public.list_shoot_reference_media() from public,anon,authenticated,service_role;
grant execute on function ipix_private.list_shoot_reference_media() to authenticated;
grant execute on function public.list_shoot_reference_media() to authenticated;
