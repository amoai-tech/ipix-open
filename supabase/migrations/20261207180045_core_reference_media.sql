set local check_function_bodies = off;

create table "shoot"."shot_type_reference_media" (
  "reference_id"        uuid                     not null,
  "cloudinary_asset_id" text                     not null,
  "public_id"           text                     not null,
  "version"             bigint                   not null,
  "format"              text                     not null,
  "resource_type"       text                     not null default 'image'::text,
  "delivery_type"       text
    not null default 'authenticated'::text,
  "provenance_source"   text                     not null,
  "source_approved_at"  timestamp with time zone not null,
  "imported_at"         timestamp with time zone not null default now(),
  constraint "shot_type_reference_media_cloudinary_asset_id_check"
    check ((cloudinary_asset_id ~ '^[0-9a-f]{32}$'::text)),
  constraint "shot_type_reference_media_cloudinary_asset_id_key" unique
    (cloudinary_asset_id),
  constraint "shot_type_reference_media_delivery_type_check"
    check ((delivery_type = 'authenticated'::text)),
  constraint "shot_type_reference_media_format_check"
    check
    ((format = ANY (ARRAY['jpg'::text, 'jpeg'::text, 'png'::text, 'webp'::text,
    'avif'::text]))),
  constraint "shot_type_reference_media_pkey" primary key (reference_id),
  constraint "shot_type_reference_media_provenance_source_check"
    check ((length(btrim(provenance_source)) > 0)),
  constraint "shot_type_reference_media_public_id_check"
    check
    ((((length(public_id) >= 1) AND (length(public_id) <= 255)) AND (public_id
    !~ '[[:cntrl:]]'::text))),
  constraint "shot_type_reference_media_public_id_key" unique (public_id),
  constraint "shot_type_reference_media_resource_type_check"
    check ((resource_type = 'image'::text)),
  constraint "shot_type_reference_media_version_check" check ((version > 0))
);

alter table "shoot"."shot_type_reference_media"
  enable row level security;

-- pg-delta omits no-op revokes on a restrictive shadow database. Preserve
-- explicit deny-by-default ACLs even when deployment defaults differ.
revoke all on table shoot.shot_type_reference_media from public, anon, authenticated, service_role;

create or replace function ipix_private.list_shoot_reference_media()
  returns jsonb
  language sql
  stable
  security definer
  set search_path to ''
  AS $function$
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
$function$;

create or replace function public.list_shoot_reference_media()
  returns jsonb
  language sql
  stable
  set search_path to ''
  AS $function$
  select ipix_private.list_shoot_reference_media()
$function$;

revoke all
  on function "public"."list_shoot_reference_media"()
  from public, anon, authenticated, service_role;

alter table "shoot"."shot_type_reference_media"
  add constraint "shot_type_reference_media_reference_id_fkey"
    foreign key (reference_id) references shoot.shot_type_references(id)
    on delete restrict;

comment on table "shoot"."shot_type_reference_media" is
  'Curated shared photography reference image metadata; Cloudinary owns authenticated media bytes. Legacy approval timestamp is provenance, not a new customer approval.';

revoke all on function ipix_private.list_shoot_reference_media() from public, anon, authenticated, service_role;

grant execute
  on function "ipix_private"."list_shoot_reference_media"()
  to "authenticated";

grant execute
  on function "public"."list_shoot_reference_media"()
  to "authenticated";

revoke all on function "public"."list_shoot_reference_media"() from "postgres";

grant execute on function "public"."list_shoot_reference_media"() to "postgres";
