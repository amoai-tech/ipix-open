-- A trusted server stage fixture for real HTTP human decision/save tests.
-- Only the guarded disposable DB runner invokes this file.
begin;
do $$
declare
  actor uuid;
  brand uuid;
  plan jsonb;
begin
  select id into strict actor from auth.users where email='ipi1516-owner-a@example.com';
  select id into strict brand from public.brands where user_id=actor;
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
  perform set_config('ipix.test_actor',actor::text,true);
  perform set_config('ipix.test_brand',brand::text,true);
  perform set_config('ipix.test_plan',plan::text,true);
end $$;
set local role service_role;
do $$
declare
  actor uuid := current_setting('ipix.test_actor')::uuid;
  brand uuid := current_setting('ipix.test_brand')::uuid;
  plan jsonb := current_setting('ipix.test_plan')::jsonb;
begin
  if public.stage_shoot_plan_revision(brand,'http-approve',plan,actor)->>'ok' is distinct from 'true'
    or public.stage_shoot_plan_revision(brand,'http-reject',plan,actor)->>'ok' is distinct from 'true'
    or public.stage_shoot_plan_revision(brand,'http-invalid',
      jsonb_set(plan,'{shotListResult,shots,0,deliverableIds}', '["d-99"]'::jsonb),actor)->>'ok' is distinct from 'true' then
    raise exception 'HTTP stage fixture failed';
  end if;
end $$;
commit;
