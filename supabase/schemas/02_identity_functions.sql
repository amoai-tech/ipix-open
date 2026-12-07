-- Caller-bound helpers in an unexposed schema. No client-supplied actor ID.
create function ipix_private.is_permanent_user()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.jwt()->'is_anonymous') = 'false'::jsonb
    and exists (select 1 from auth.users u
      where u.id = (select auth.uid()) and u.is_anonymous is false
        and u.email is not null and u.email <> '')
$$;
revoke all on function ipix_private.is_permanent_user() from public, anon, authenticated, service_role;
grant execute on function ipix_private.is_permanent_user() to authenticated;

-- Privileged triggers have no client EXECUTE.
create function ipix_private.membership_role(target_org uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role from public.org_members m
  where m.org_id = target_org and m.user_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = m.user_id)
    and (select ipix_private.is_permanent_user()) is true
$$;
revoke all on function ipix_private.membership_role(uuid) from public, anon, authenticated, service_role;
grant execute on function ipix_private.membership_role(uuid) to authenticated;

create function ipix_private.bootstrap_profile()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Email-based profiles; never derive authority from editable user metadata.
  if new.email is null or new.email = '' then
    -- An established business identity requires an email. Do not delete user
    -- data or leave a stale profile when Auth attempts to remove the email.
    if exists (select 1 from public.profiles p where p.id = new.id) then
      raise exception 'Business identity requires an email' using errcode = '23514';
    end if;
    return new;
  end if;
  insert into public.profiles(id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email
    where profiles.email is distinct from excluded.email;
  return new;
end;
$$;
revoke all on function ipix_private.bootstrap_profile() from public, anon, authenticated, service_role;
create trigger ipix_auth_profile after insert or update of email on auth.users
for each row execute function ipix_private.bootstrap_profile();

create function ipix_private.bootstrap_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.org_members(org_id,user_id,role)
  values(new.id,new.owner_id,'owner');
  return new;
end;
$$;
revoke all on function ipix_private.bootstrap_owner() from public, anon, authenticated, service_role;
create trigger organizations_auto_add_owner after insert on public.organizations
for each row execute function ipix_private.bootstrap_owner();

create function ipix_private.touch_updated_at()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function ipix_private.touch_updated_at() from public, anon, authenticated, service_role;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function ipix_private.touch_updated_at();
create trigger organizations_set_updated_at before update on public.organizations
for each row execute function ipix_private.touch_updated_at();
create trigger brands_set_updated_at before update on public.brands
for each row execute function ipix_private.touch_updated_at();

create function ipix_private.protect_brand_identity()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.org_id is distinct from old.org_id
    or new.user_id is distinct from old.user_id then
    raise exception 'Brand identity is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function ipix_private.protect_brand_identity() from public, anon, authenticated, service_role;
create trigger block_brand_org_change before update on public.brands
for each row execute function ipix_private.protect_brand_identity();
