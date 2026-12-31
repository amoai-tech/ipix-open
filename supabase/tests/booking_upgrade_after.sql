-- Every row, table and exclusion index must be the original one, reachable through its new group.
create temp table after_rows(tbl text, id oid, body jsonb) on commit drop;
do $$
declare c record;
begin
  for c in select relname, oid, relnamespace::regnamespace ns from pg_class
    where relnamespace in ('talent'::regnamespace,'booking'::regnamespace) and relkind='r' and relname<>'groups' loop
    execute format('insert into after_rows select %L,%s,case when j ? ''booking_group_id''
      then j - ''booking_group_id'' || jsonb_build_object(''shoot_id'',j->''booking_group_id'') else j end
      from (select to_jsonb(x) j from %s.%I x) y',c.relname,c.oid,c.ns,c.relname);
  end loop;
  if exists ((table before_rows except all table after_rows) union all (table after_rows except all table before_rows)) then
    raise exception 'Upgrade changed booking rows or table identity';
  end if;
  if (select count(*) from before_constraints b join pg_constraint k using (oid,conindid)) <> 3 then
    raise exception 'Upgrade rebuilt a booking constraint';
  end if;
  if (select array_agg(relname::text order by relname) from pg_class where relnamespace='talent'::regnamespace and relkind='r')
    is distinct from array['source_consents','talent_profiles'] then
    raise exception 'Unexpected talent tables after upgrade';
  end if;
  if exists (select from booking.groups g full join shoot.shoots s on s.id=g.shoot_id and g.id=s.id
      left join public.brands b on b.id=s.brand_id where g.id is null or s.id is null or g.org_id<>b.org_id) then
    raise exception 'Upgrade group mapping is wrong';
  end if;
  raise notice 'PASS: populated upgrade keeps rows, tables, constraints and shoot mapping';
end $$;
