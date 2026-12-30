-- Disposable local database regression for the booking commands; run after booking.sql. Rolls back.
begin;
do $$
declare
  a uuid;
  sa uuid;
  o uuid;
  colleague uuid := gen_random_uuid();
  sc uuid := gen_random_uuid();
  shoot uuid;
  studio uuid := gen_random_uuid();
  allday uuid := gen_random_uuid();
  model uuid := gen_random_uuid();
  zone text := 'America/New_York';
  day date := current_date + 40;
  s timestamptz := (day + time '10:00') at time zone zone;
  e timestamptz := (day + time '12:00') at time zone zone;
  quote timestamptz := now() + interval '10 days';
  person jsonb;
  other jsonb;
  app jsonb;
  one jsonb;
  two jsonb;
  linked jsonb;
  j jsonb;
  hours jsonb;
  n integer;
begin
  -- The proof below is only as good as this list: these three functions are the only writers.
  select count(*) into n from pg_proc p where p.prosrc ~* 'insert\s+into\s+booking\.(events|reservations)';
  assert n = 3, 'Unexpected writer of booking events or reservations';
  foreach zone in array array['anon','service_role'] loop
    assert not exists (select from pg_proc p where p.proname in
      ('submit_booking_request','decide_booking_request','record_booking_response','get_booking_request','begin_booking_command',
       'booking_writer','save_booking_space','block_booking_space','unblock_booking_space','list_booking_spaces','find_booking_spaces','list_pending_booking_requests')
      and has_function_privilege(zone, p.oid, 'EXECUTE')), zone || ' can call a booking function';
  end loop;
  assert not has_function_privilege('authenticated', 'ipix_private.begin_booking_command(text,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'ipix_private.booking_writer()', 'EXECUTE'), 'helper exposed';
  zone := 'America/New_York';

  select id into strict a from auth.users where email = 'ipi1516-owner-b@example.com';
  select id into strict sa from auth.sessions where user_id = a order by created_at desc limit 1;
  select org_id into strict o from public.org_members where user_id = a;
  select x.id into strict shoot from shoot.shoots x join public.brands b on b.id = x.brand_id where b.org_id = o;
  insert into auth.users(id,aud,role,email,is_anonymous)
  values (colleague,'authenticated','authenticated','booking-colleague@example.com',false);
  insert into auth.sessions(id,user_id,created_at,updated_at) values (sc,colleague,now(),now());
  insert into public.org_members(org_id,user_id,role) values (o,colleague,'viewer');
  person := jsonb_build_object('sub',a,'session_id',sa,'is_anonymous',false);
  other := jsonb_build_object('sub',colleague,'session_id',sc,'is_anonymous',false);
  app := person || jsonb_build_object('client_id',gen_random_uuid());

  insert into booking.resources(org_id,id,kind,display_name,time_zone) values
    (o,studio,'space','QA studio',zone),(o,allday,'space','QA open studio',zone),(o,model,'person','QA model',zone);
  assert not booking.is_available(o,studio,tstzrange(s,e)), 'Unknown treated as free';
  insert into booking.availability_rules(org_id,resource_id,iso_weekday,local_start,local_end,availability,source_ref,trusted,observed_at,fresh_until)
  select o,studio,d,time '09:00',time '18:00','available','qa',false,now()-interval '1 day',now()+interval '1 day' from generate_series(1,7) d
  union all select o,allday,d,time '00:00',time '24:00','available','qa',true,now()-interval '1 day',now()+interval '1 day' from generate_series(1,7) d;
  assert not booking.is_available(o,studio,tstzrange(s,e)), 'Untrusted treated as free';
  update booking.availability_rules set trusted = true, fresh_until = now() - interval '1 hour' where resource_id = studio;
  assert not booking.is_available(o,studio,tstzrange(s,e)), 'Stale treated as free';
  update booking.availability_rules set fresh_until = now() + interval '1 day' where resource_id = studio;
  assert booking.is_available(o,studio,tstzrange(s,e)), 'Opening hours refused';
  assert booking.is_available(o,studio,tstzrange(s - interval '1 hour',s + interval '8 hours')), 'Exact opening hours refused';
  assert not booking.is_available(o,studio,tstzrange(s - interval '61 minutes',e)), 'Before opening accepted';
  assert not booking.is_available(o,studio,tstzrange(s,s + interval '24 hours')), 'Overnight accepted';
  assert booking.is_available(o,allday,tstzrange(s,s + interval '3 days')), 'Days do not join up';
  -- Dated exceptions: extra hours open, and a blocked span wins even when it is stale and untrusted.
  insert into booking.availability_exceptions(org_id,resource_id,starts_at,ends_at,availability,source_ref,trusted,observed_at,fresh_until) values
    (o,studio,s + interval '8 hours',s + interval '10 hours','available','qa',true,now()-interval '1 day',now()+interval '1 day'),
    (o,studio,s + interval '3 hours',s + interval '4 hours','unknown','qa',false,now()-interval '2 days',now()-interval '1 day');
  assert booking.is_available(o,studio,tstzrange(s + interval '7 hours',s + interval '10 hours')), 'Extra hours refused';
  assert not booking.is_available(o,studio,tstzrange(s + interval '2 hours',s + interval '3 hours 1 minute')), 'Blocked span accepted';
  assert booking.is_available(o,studio,tstzrange(s,s + interval '3 hours')), 'Back to back refused';
  raise notice 'PASS: unknown, untrusted, stale, closed and blocked times are never free';

  -- New York, 7 Nov 2027: 01:00 to 02:00 happens twice (05:00Z and 06:00Z). 14 Mar 2027: 02:00 to 03:00 never happens.
  assert booking.is_available(o,allday,tstzrange('2027-11-07 04:00Z','2027-11-08 05:00Z')), 'A 25-hour day is not covered';
  assert booking.is_available(o,allday,tstzrange('2027-03-14 05:00Z','2027-03-15 04:00Z')), 'A 23-hour day is not covered';
  insert into booking.availability_rules(org_id,resource_id,iso_weekday,local_start,local_end,availability,source_ref,observed_at,fresh_until)
    values (o,allday,7,'01:15','01:30','busy','qa',now()-interval '1 day',now()+interval '1 day'),
           (o,allday,7,'02:30','04:00','busy','qa',now()-interval '1 day',now()+interval '1 day');
  assert not booking.is_available(o,allday,tstzrange('2027-11-07 05:15Z','2027-11-07 05:30Z')), 'First repeated hour not blocked';
  assert not booking.is_available(o,allday,tstzrange('2027-11-07 06:15Z','2027-11-07 06:30Z')), 'Second repeated hour not blocked';
  assert not booking.is_available(o,allday,tstzrange('2027-03-14 07:00Z','2027-03-14 07:30Z')), 'Time after a skipped hour not blocked';
  delete from booking.availability_rules where resource_id = allday and iso_weekday = 7;
  insert into booking.availability_rules(org_id,resource_id,iso_weekday,local_start,local_end,availability,source_ref,trusted,observed_at,fresh_until)
    values (o,allday,7,'00:00','01:30','available','qa',true,now()-interval '1 day',now()+interval '1 day'),
           (o,allday,7,'02:30','10:00','available','qa',true,now()-interval '1 day',now()+interval '1 day');
  assert booking.is_available(o,allday,tstzrange('2027-11-07 04:00Z','2027-11-07 05:30Z')), 'Before the repeated hour refused';
  assert not booking.is_available(o,allday,tstzrange('2027-11-07 05:30Z','2027-11-07 06:30Z')), 'Closing time stretched over the repeated hour';
  raise notice 'PASS: clock changes never open closed hours';

  -- An app's token reads and never submits, decides or answers. A viewer reads only.
  perform set_config('request.jwt.claims',app::text,true);
  assert public.submit_booking_request(studio,s,e,50000,'USD',quote,'k')->>'code' = 'FORBIDDEN', 'App submitted';
  assert public.decide_booking_request(studio,1,'h','approved','k')->>'code' = 'FORBIDDEN', 'App decided';
  assert public.record_booking_response(studio,1,'accepted','x','k')->>'code' = 'FORBIDDEN', 'App answered';
  assert public.get_booking_request(studio)->>'code' = 'NOT_FOUND', 'App cannot read';
  perform set_config('request.jwt.claims',other::text,true);
  assert public.submit_booking_request(studio,s,e,50000,'USD',quote,'k')->>'code' = 'FORBIDDEN', 'Viewer submitted';
  assert public.decide_booking_request(studio,1,'h','approved','k')->>'code' = 'FORBIDDEN', 'Viewer decided';
  assert public.record_booking_response(studio,1,'accepted','x','k')->>'code' = 'FORBIDDEN', 'Viewer answered';

  perform set_config('request.jwt.claims',person::text,true);
  assert public.submit_booking_request(studio,s,e,50000,'USD',quote,' ')->>'code' = 'INVALID_INPUT', 'Blank key accepted';
  assert public.submit_booking_request(studio,s,e,null,'USD',quote,'bad-1')->>'code' = 'INVALID_INPUT', 'No price accepted';
  assert public.submit_booking_request(studio,s,e,50000,'XXX',quote,'bad-2')->>'code' = 'INVALID_INPUT', 'Unknown currency accepted';
  assert public.submit_booking_request(studio,s,e,-1,'USD',quote,'bad-7')->>'code' = 'INVALID_INPUT', 'Negative price accepted';
  assert public.submit_booking_request(studio,s,e,50000,'USD','infinity','bad-8')->>'code' = 'INVALID_INPUT', 'Endless price accepted';
  assert public.submit_booking_request(studio,e,s,50000,'USD',quote,'bad-3')->>'code' = 'INVALID_INPUT', 'Reversed times accepted';
  assert public.submit_booking_request(studio,s,'infinity',50000,'USD',quote,'bad-4')->>'code' = 'INVALID_INPUT', 'Endless booking accepted';
  assert public.submit_booking_request(model,s,e,50000,'USD',quote,'bad-5')->>'code' = 'UNSUPPORTED_RESOURCE', 'Person booked without a consent check';
  assert public.submit_booking_request(studio,s,e,50000,'USD',quote,'bad-6',null,null,90)->>'code' = 'UNAVAILABLE', 'Buffer before opening accepted';
  assert not exists (select from booking.events v where v.command_key like 'bad-%'), 'Refused command recorded';

  one := public.submit_booking_request(studio,s,e,50000,'USD',quote,'one');
  assert one->>'status' = 'pending', one::text;
  assert public.submit_booking_request(studio,s,e,50000,'USD',quote,'one') = one || '{"replayed":true}', 'Repeat is not the same answer';
  assert public.submit_booking_request(studio,s,e,50001,'USD',quote,'one')->>'code' = 'IDEMPOTENCY_CONFLICT', 'Changed repeat accepted';
  two := public.submit_booking_request(studio,s + interval '1 hour',e,40000,'USD',quote,'two');
  -- Editing makes a new revision with a new hash; the earlier one can no longer be approved.
  j := public.submit_booking_request(studio,s,e,45000,'USD',quote,'one-b',(one->>'requestId')::uuid,p_expected_revision => 1);
  assert j->>'revision' = '2' and j->>'proposalHash' <> one->>'proposalHash', j::text;
  assert public.decide_booking_request((one->>'requestId')::uuid,1,one->>'proposalHash','approved','old')->>'code' = 'SUPERSEDED_REVISION', 'Old revision approved';
  assert public.submit_booking_request(studio,s,e,44000,'USD',quote,'late-edit',(one->>'requestId')::uuid,p_expected_revision => 1)->>'code' = 'SUPERSEDED_REVISION', 'Colleague''s edit overwritten';
  assert public.submit_booking_request(studio,s,e,44000,'USD',quote,'blind-edit',(one->>'requestId')::uuid)->>'code' = 'INVALID_INPUT', 'Edit without a base revision accepted';
  one := j;
  assert public.decide_booking_request((one->>'requestId')::uuid,2,two->>'proposalHash','approved','forged')->>'code' = 'STALE_REVISION', 'Wrong hash approved';
  -- The hash stays the same for a caller in another time zone.
  perform set_config('timezone','Asia/Tokyo',true);
  assert public.get_booking_request((one->>'requestId')::uuid)->>'proposalHash' = one->>'proposalHash', 'Hash depends on time zone';
  perform set_config('timezone','UTC',true);

  -- A colleague promoted to editor approves; the space is held in the same call.
  update public.org_members set role = 'editor' where user_id = colleague;
  perform set_config('request.jwt.claims',other::text,true);
  j := public.decide_booking_request((one->>'requestId')::uuid,2,one->>'proposalHash','approved','yes');
  assert j->>'status' = 'held' and (j->>'holdUntil')::timestamptz between now() + interval '47 hours' and now() + interval '49 hours', j::text;
  assert public.decide_booking_request((one->>'requestId')::uuid,2,one->>'proposalHash','approved','yes') = j || '{"replayed":true}', 'Approval repeat differs';
  assert public.decide_booking_request((one->>'requestId')::uuid,2,one->>'proposalHash','approved','again')->>'code' = 'ALREADY_DECIDED', 'Approved twice';
  update public.org_members set role = 'viewer' where user_id = colleague;
  assert public.decide_booking_request((one->>'requestId')::uuid,2,one->>'proposalHash','approved','yes')->>'code' = 'FORBIDDEN', 'Removed role still replays';
  assert public.get_booking_request((one->>'requestId')::uuid)->>'status' = 'held', 'Viewer cannot read';
  perform set_config('request.jwt.claims',app::text,true);
  assert public.get_booking_request((one->>'requestId')::uuid)->>'status' = 'held', 'App cannot read';
  perform set_config('request.jwt.claims',person::text,true);
  assert public.decide_booking_request((two->>'requestId')::uuid,1,two->>'proposalHash','approved','two-yes')->>'code' = 'UNAVAILABLE', 'Double booking approved';
  assert not exists (select from booking.events v where v.request_id = (two->>'requestId')::uuid and v.event_type = 'decision'), 'Refused approval recorded';
  assert public.submit_booking_request(studio,s,e,45000,'USD',quote,'one-c',(one->>'requestId')::uuid,p_expected_revision => 2)->>'code' = 'ACTIVE_RESERVATION', 'Held request edited';
  raise notice 'PASS: exact approval holds once; stale, forged, repeated, viewer and app approvals are refused';

  -- An expired hold cannot be accepted, and the next approval takes the space.
  alter table booking.reservations disable trigger bind_reservation;
  update booking.reservations set hold_until = now() - interval '1 second' where request_id = (one->>'requestId')::uuid;
  alter table booking.reservations enable trigger bind_reservation;
  assert public.get_booking_request((one->>'requestId')::uuid)->>'status' = 'expired', 'Expired hold shown as held';
  j := public.decide_booking_request((two->>'requestId')::uuid,1,two->>'proposalHash','approved','two-yes');
  assert j->>'status' = 'held', j::text;
  assert public.record_booking_response((one->>'requestId')::uuid,2,'accepted','email 1','late')->>'code' = 'NO_ACTIVE_HOLD', 'Expired hold accepted';
  assert public.record_booking_response((two->>'requestId')::uuid,1,'accepted',' ','no-proof')->>'code' = 'INVALID_INPUT', 'Answer without evidence accepted';
  j := public.record_booking_response((two->>'requestId')::uuid,1,'accepted','email 2','two-ok');
  assert j->>'status' = 'confirmed', j::text;
  assert public.record_booking_response((two->>'requestId')::uuid,1,'accepted','email 2','two-ok') = j || '{"replayed":true}', 'Answer repeat differs';
  -- Cancelling after confirmation frees the space in the same call.
  j := public.decide_booking_request((two->>'requestId')::uuid,1,two->>'proposalHash','rejected','two-cancel','Client moved the date');
  assert j->>'status' = 'rejected' and public.get_booking_request((two->>'requestId')::uuid)->>'status' = 'rejected', j::text;
  assert not exists (select from booking.reservations r where r.resource_id = studio and r.state in ('held','confirmed')), 'Cancelled booking still holds';
  assert public.decide_booking_request((two->>'requestId')::uuid,1,two->>'proposalHash','approved','two-back')->>'code' = 'ALREADY_DECIDED', 'Cancelled booking approved';
  -- A studio that says no frees the space too.
  one := public.submit_booking_request(studio,s,e,45000,'USD',quote,'one-d',(one->>'requestId')::uuid,p_expected_revision => 2);
  assert public.decide_booking_request((one->>'requestId')::uuid,3,one->>'proposalHash','approved','one-yes')->>'status' = 'held', 'New revision not held';
  assert public.record_booking_response((one->>'requestId')::uuid,3,'declined','call','one-no')->>'status' = 'released', 'Decline not released';
  raise notice 'PASS: expiry, studio answer, cancellation and decline';

  -- What changed between sending and approving: the calendar, the price, and the shoot's own approval.
  one := public.submit_booking_request(studio,s,e,45000,'USD',quote,'busy');
  insert into booking.availability_exceptions(org_id,resource_id,starts_at,ends_at,availability,source_ref,observed_at,fresh_until)
    values (o,studio,s,e,'busy','qa',now()-interval '1 day',now()+interval '1 day');
  assert public.decide_booking_request((one->>'requestId')::uuid,1,one->>'proposalHash','approved','busy-yes')->>'code' = 'UNAVAILABLE', 'Busy studio approved';
  delete from booking.availability_exceptions where resource_id = studio;
  one := public.submit_booking_request(studio,s,e,45000,'USD',clock_timestamp() + interval '300 milliseconds','price');
  assert one->>'status' = 'pending', one::text;
  perform pg_sleep(0.4);
  assert public.decide_booking_request((one->>'requestId')::uuid,1,one->>'proposalHash','approved','price-yes')->>'code' = 'PRICE_EXPIRED', 'Expired price approved';
  -- Accepting relies on the hold alone, so a hold must end with the price.
  one := public.submit_booking_request(studio,s,e,45000,'USD',now() + interval '1 hour','short');
  j := public.decide_booking_request((one->>'requestId')::uuid,1,one->>'proposalHash','approved','short-yes');
  assert (j->>'holdUntil')::timestamptz = now() + interval '1 hour', 'Hold outlasts the price: ' || j::text;
  assert public.record_booking_response((one->>'requestId')::uuid,1,'declined','call','short-no')->>'ok' = 'true', 'Decline refused';
  insert into booking.availability_exceptions(org_id,resource_id,starts_at,ends_at,availability,source_ref,trusted,observed_at,fresh_until)
    values (o,studio,now() - interval '1 hour',now() + interval '4 hours','available','qa',true,now()-interval '1 day',now()+interval '1 day');
  one := public.submit_booking_request(studio,clock_timestamp() + interval '300 milliseconds',now() + interval '2 hours',45000,'USD',quote,'soon');
  assert one->>'status' = 'pending', one::text;
  perform pg_sleep(0.4);
  assert public.decide_booking_request((one->>'requestId')::uuid,1,one->>'proposalHash','approved','soon-yes')->>'code' = 'START_PASSED', 'Started booking approved';
  assert public.submit_booking_request(studio,s,e,45000,'USD',quote,'their-shoot',null,(
    select x.id from shoot.shoots x join public.brands b on b.id = x.brand_id where b.org_id <> o limit 1))->>'code' = 'NOT_FOUND', 'Another company''s shoot accepted';
  assert public.submit_booking_request(studio,s,e,45000,'USD',quote,'no-shoot',null,gen_random_uuid())->>'code' = 'NOT_FOUND', 'Unknown shoot accepted';
  linked := public.submit_booking_request(studio,s,e,45000,'USD',quote,'shoot',null,shoot);
  assert public.get_booking_request((linked->>'requestId')::uuid)->>'shootId' = shoot::text, linked::text;
  j := public.submit_booking_request(studio,s,e,45000,'USD',quote,'shoot-2',null,shoot);
  assert (select count(*) from booking.groups g where g.shoot_id = shoot) = 1 and j->>'status' = 'pending', 'Shoot has two booking jobs';
  update shoot.shoot_plan_approvals p set status = 'cancelled' from shoot.shoots x where x.id = shoot and p.id = x.approval_id;
  assert public.decide_booking_request((linked->>'requestId')::uuid,1,linked->>'proposalHash','approved','shoot-yes')->>'code' = 'NOT_ALLOWED', 'Cancelled shoot booked';
  assert public.submit_booking_request(studio,s,e,45000,'USD',quote,'shoot-3',null,shoot)->>'code' = 'NOT_ALLOWED', 'Cancelled shoot blamed on the input';
  assert not exists (select from booking.events v where v.request_id = (linked->>'requestId')::uuid and v.event_type = 'decision'), 'Refused approval left a decision';
  raise notice 'PASS: a busy calendar, expired price or cancelled shoot stops the approval and records nothing';

  -- Studio management: a person with the right role writes, everyone in the company reads.
  hours := '[{"weekday":1,"opens":"09:00","closes":"18:00"},{"weekday":7,"opens":"10:00","closes":"24:00"}]';
  foreach j in array array[app,other] loop
    perform set_config('request.jwt.claims',j::text,true);
    assert public.save_booking_space('Mine',zone,hours)->>'code' = 'FORBIDDEN', 'App or viewer added a studio';
    assert public.save_booking_space('Mine',zone,hours,studio)->>'code' = 'FORBIDDEN', 'App or viewer changed a studio';
    assert public.block_booking_space(studio,s,e)->>'code' = 'FORBIDDEN', 'App or viewer blocked a studio';
    assert public.unblock_booking_space(studio,studio)->>'code' = 'FORBIDDEN', 'App or viewer unblocked a studio';
    assert jsonb_array_length(public.list_booking_spaces()->'spaces') >= 2, 'App or viewer cannot list studios';
  end loop;
  perform set_config('request.jwt.claims',person::text,true);
  foreach j in array array['null','{}','[{"weekday":8,"opens":"09:00","closes":"18:00"}]','[{"weekday":1,"opens":"18:00","closes":"09:00"}]',
      '[{"weekday":1,"opens":"now","closes":"18:00"}]','[{"weekday":1,"opens":"09:00","closes":"25:00"}]','[{"weekday":1,"opens":"09:00"}]']::jsonb[] loop
    assert public.save_booking_space('Bad hours',zone,j)->>'code' = 'INVALID_INPUT', 'Bad hours accepted: ' || j::text;
  end loop;
  assert public.save_booking_space(' ',zone,hours)->>'code' = 'INVALID_INPUT', 'Blank name accepted';
  assert public.save_booking_space('Bad zone','Mars/Base',hours)->>'code' = 'INVALID_INPUT', 'Unknown time zone accepted';
  assert public.save_booking_space('A model',zone,hours,model,1)->>'code' = 'NOT_FOUND', 'A person edited as a studio';
  assert not exists (select from booking.resources r where r.org_id = o and r.display_name in ('Bad hours','Bad zone')), 'Refused studio saved';

  one := public.save_booking_space(' North Studio ',zone,hours);
  assert one->>'ok' = 'true', one::text;
  two := public.save_booking_space('north studio',zone,hours);
  assert two->>'code' = 'NAME_TAKEN' and two->>'resourceId' = one->>'resourceId', 'Studio added twice';
  select x into strict j from jsonb_array_elements(public.list_booking_spaces()->'spaces') x where x->>'resourceId' = one->>'resourceId';
  assert j->>'name' = 'North Studio' and j->'hours' = hours and j->'blocked' = '[]' and j->'booked' = '[]', j::text;
  two := public.save_booking_space((select display_name from booking.resources where id = studio),zone,hours,(one->>'resourceId')::uuid,1);
  assert two->>'code' = 'NAME_TAKEN' and two->>'resourceId' is null, 'A colliding rename gave another studio''s id';
  -- An edit names the version it was made from.
  assert public.save_booking_space('North Studio',zone,hours,(one->>'resourceId')::uuid)->>'code' = 'INVALID_INPUT', 'Edit without a version accepted';
  two := public.save_booking_space('North Studio',zone,hours,(one->>'resourceId')::uuid,1);
  assert one->>'revision' = '1' and two->>'revision' = '2', two::text;
  two := public.save_booking_space('Old copy',zone,'[]',(one->>'resourceId')::uuid,1);
  assert two->>'code' = 'SUPERSEDED_REVISION' and two->>'currentRevision' = '2', 'Old copy overwrote a newer edit';
  -- A closure from somewhere else is listed, but only its source may remove it.
  insert into booking.availability_exceptions(org_id,resource_id,starts_at,ends_at,availability,source_ref,trusted,observed_at,fresh_until)
  values (o,(one->>'resourceId')::uuid,now(),now() + interval '1 hour','unknown','qa',true,now(),now() + interval '1 day');
  select x->'blocked'->0 into strict j from jsonb_array_elements(public.list_booking_spaces()->'spaces') x where x->>'resourceId' = one->>'resourceId';
  assert j->>'removable' = 'false', j::text;
  assert public.unblock_booking_space((one->>'resourceId')::uuid,(j->>'blockId')::uuid)->>'code' = 'NOT_FOUND', 'Removed a closure a person did not make';
  delete from booking.availability_exceptions where id = (j->>'blockId')::uuid;
  -- The hours saved here are the hours a booking is checked against.
  day := day + (8 - extract(isodow from day)::integer);
  s := (day + time '10:00') at time zone zone;
  e := (day + time '12:00') at time zone zone;
  linked := public.submit_booking_request((one->>'resourceId')::uuid,s,e,45000,'USD',quote,'north');
  assert linked->>'status' = 'pending', 'Monday inside the hours refused: ' || linked::text;
  assert public.submit_booking_request((one->>'resourceId')::uuid,s + interval '1 day',e + interval '1 day',45000,'USD',quote,'north-2')->>'code' = 'UNAVAILABLE', 'Tuesday without hours accepted';
  -- A closed date stops the approval; sending the block twice is one block; unblocking opens it again.
  two := public.block_booking_space((one->>'resourceId')::uuid,s,e);
  assert two->>'ok' = 'true' and public.block_booking_space((one->>'resourceId')::uuid,s,e) = two, 'Repeat made a second block';
  assert public.decide_booking_request((linked->>'requestId')::uuid,1,linked->>'proposalHash','approved','north-yes')->>'code' = 'UNAVAILABLE', 'Closed studio approved';
  assert public.unblock_booking_space(studio,(two->>'blockId')::uuid)->>'code' = 'NOT_FOUND', 'Unblocked through another studio';
  assert public.unblock_booking_space((one->>'resourceId')::uuid,(two->>'blockId')::uuid)->>'ok' = 'true', 'Unblock refused';
  assert public.decide_booking_request((linked->>'requestId')::uuid,1,linked->>'proposalHash','approved','north-yes')->>'status' = 'held', 'Open studio refused';
  -- A booking is never blocked over, and a block beside it is fine.
  assert public.block_booking_space((one->>'resourceId')::uuid,s + interval '1 hour',e + interval '1 hour')->>'code' = 'ACTIVE_RESERVATION', 'Blocked over a booking';
  assert public.block_booking_space((one->>'resourceId')::uuid,e,e + interval '1 hour')->>'ok' = 'true', 'Block beside a booking refused';
  assert public.block_booking_space((one->>'resourceId')::uuid,s,'infinity')->>'code' = 'INVALID_INPUT', 'Endless block accepted';
  select x into strict j from jsonb_array_elements(public.list_booking_spaces()->'spaces') x where x->>'resourceId' = one->>'resourceId';
  assert jsonb_array_length(j->'blocked') = 1 and j->'blocked'->0->>'removable' = 'true' and j->'booked'->0->>'status' = 'held', j::text;
  -- The list covers 90 days unless asked, and never more than 366.
  j := public.list_booking_spaces(e + interval '30 days',e + interval '31 days');
  assert not exists (select from jsonb_array_elements(j->'spaces') x where x->'blocked' <> '[]' or x->'booked' <> '[]'), 'Listed outside the window';
  j := public.list_booking_spaces();
  assert (j->>'to')::timestamptz - (j->>'from')::timestamptz = interval '90 days', j::text;
  assert public.list_booking_spaces(now(),now() + interval '367 days')->>'code' = 'INVALID_INPUT'
    and public.list_booking_spaces(now(),now())->>'code' = 'INVALID_INPUT'
    and public.list_booking_spaces('-infinity',null)->>'code' = 'INVALID_INPUT'
    -- The last days a timestamp can hold are refused, not a date overflow error.
    and public.list_booking_spaces('294276-12-30Z',null)->>'code' = 'INVALID_INPUT'
    and public.list_booking_spaces('294276-12-30Z','294276-12-31Z')->>'code' = 'INVALID_INPUT'
    and public.block_booking_space(studio,'294276-12-30Z','294276-12-31Z')->>'code' = 'INVALID_INPUT', 'Bad window accepted';
  -- New hours replace the old ones and leave the existing booking alone.
  assert public.save_booking_space('North Studio',zone,'[]',(one->>'resourceId')::uuid,2)->>'ok' = 'true', 'Closing a studio refused';
  assert public.submit_booking_request((one->>'resourceId')::uuid,s + interval '7 days',e + interval '7 days',45000,'USD',quote,'north-3')->>'code' = 'UNAVAILABLE', 'Studio without hours accepted';
  assert public.record_booking_response((linked->>'requestId')::uuid,1,'accepted','email 3','north-ok')->>'status' = 'confirmed', 'Existing booking lost';
  -- A confirmed booking keeps its exact time when hours or time zone change, and the answer names it.
  two := public.save_booking_space('North Studio',zone,'[{"weekday":1,"opens":"11:00","closes":"18:00"}]',(one->>'resourceId')::uuid,3);
  assert two->'outsideHours' = jsonb_build_array(linked->>'requestId'), 'Later opening not flagged: ' || two::text;
  two := public.save_booking_space('North Studio','Asia/Tokyo',hours,(one->>'resourceId')::uuid,4);
  assert two->'outsideHours' = jsonb_build_array(linked->>'requestId'), 'New time zone not flagged: ' || two::text;
  assert exists (select from booking.reservations r where r.request_id = (linked->>'requestId')::uuid
    and r.state = 'confirmed' and r.occupied = tstzrange(s,e)), 'Schedule edit changed a confirmed booking';
  two := public.save_booking_space('North Studio',zone,hours,(one->>'resourceId')::uuid,5);
  assert two->'outsideHours' = '[]', 'Booking inside the hours flagged: ' || two::text;
  -- Free by the studio's own clock: not booked, not closed, inside the hours.
  foreach j in array array[person,app] loop
    perform set_config('request.jwt.claims',j::text,true);
    select x into strict two from jsonb_array_elements(public.find_booking_spaces(day,'13:00','15:00')->'spaces') x where x->>'resourceId' = one->>'resourceId';
    assert two->>'free' = 'true' and (two->>'startsAt')::timestamptz = (day + time '13:00') at time zone zone
      and (two->>'endsAt')::timestamptz = (day + time '15:00') at time zone zone, two::text;
  end loop;
  perform set_config('request.jwt.claims',person::text,true);
  j := public.submit_booking_request((one->>'resourceId')::uuid,(two->>'startsAt')::timestamptz,(two->>'endsAt')::timestamptz,45000,'USD',quote,'north-free');
  assert j->>'status' = 'pending', 'A free time was refused';
  -- Listed until somebody decides, and only what is still undecided.
  assert exists (select from jsonb_array_elements(public.list_pending_booking_requests()->'requests') x
    where x->>'requestId' = j->>'requestId' and x->>'startsAt' = two->>'startsAt'), 'Pending request not listed';
  assert (select bool_and(public.get_booking_request((x->>'requestId')::uuid)->>'status' = 'pending')
    from jsonb_array_elements(public.list_pending_booking_requests()->'requests') x), 'Decided request listed as pending';
  assert public.decide_booking_request((j->>'requestId')::uuid,1,j->>'proposalHash','approved','north-free-yes')->>'status' = 'held', 'Free time not held';
  assert not exists (select from jsonb_array_elements(public.list_pending_booking_requests()->'requests') x
    where x->>'requestId' = j->>'requestId'), 'Approved request still pending';
  -- "Free" counts units the way approval does.
  assert not exists (select from jsonb_array_elements(public.find_booking_spaces(day,'13:00','15:00')->'spaces') x
    where x->>'resourceId' = one->>'resourceId' and (x->>'free')::boolean), 'Held studio shown as free';
  update booking.resources set capacity = 2 where id = (one->>'resourceId')::uuid;
  assert exists (select from jsonb_array_elements(public.find_booking_spaces(day,'13:00','15:00')->'spaces') x
    where x->>'resourceId' = one->>'resourceId' and (x->>'free')::boolean), 'Second unit not offered';
  assert (select bool_and(not (x->>'free')::boolean) from (values (day,time '11:00',time '13:30'),(day,'12:00','13:00'),(day,'08:00','09:30'),(day,'17:00','24:00'),(day + 1,'13:00','15:00')) t(d,f,u),
    jsonb_array_elements(public.find_booking_spaces(t.d,t.f,t.u)->'spaces') x where x->>'resourceId' = one->>'resourceId'), 'Booked, closed or out of hours shown as free';
  assert public.find_booking_spaces(day,'15:00','13:00')->>'code' = 'INVALID_INPUT'
    and public.find_booking_spaces(null,'13:00','15:00')->>'code' = 'INVALID_INPUT'
    and public.find_booking_spaces('infinity','13:00','15:00')->>'code' = 'INVALID_INPUT'
    and public.find_booking_spaces(current_date + 366,'13:00','15:00')->>'code' = 'INVALID_INPUT', 'Bad time accepted';
  raise notice 'PASS: studios, hours and closed dates; app and viewer writes, bad input and blocks over a booking are refused';
end $$;
rollback;
