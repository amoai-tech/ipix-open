import assert from "node:assert/strict";
import { SQL } from "bun";

// Only the smoke runner's verified disposable loopback database is accepted.
const [project, statusPath] = process.argv.slice(2);
assert.match(project ?? "", /^ipixcore[a-z0-9]+$/);
assert.ok(statusPath);
const status = await Bun.file(statusPath).json();
const url = new URL(status.DB_URL);
assert.equal(url.protocol, "postgresql:");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, "59322");
assert.equal(url.pathname, "/postgres");
assert.equal(url.username, "postgres");
assert.equal(url.search, "");
assert.equal(url.hash, "");
const db = new SQL(url.href, { max: 3, connectionTimeout: 5 });

try {
  const [identity] = await db`select project from booking.smoke_identity`;
  assert.equal(identity.project, project);
  const [fixture] =
    await db`select b.org_id, s.id from shoot.shoots s join public.brands b on b.id=s.brand_id order by s.id limit 1`;
  assert.ok(fixture);
  const org = fixture.org_id;
  const shoot = fixture.id;
  const req = crypto.randomUUID();
  const req2 = crypto.randomUUID();
  const solo = crypto.randomUUID();
  const group = crypto.randomUUID();
  const soloGroup = crypto.randomUUID();
  const soloQ = crypto.randomUUID();
  const q = crypto.randomUUID();
  const r = crypto.randomUUID();
  const decide = (
    tx: typeof db,
    target: string,
    request: string,
    revision: number,
    decision = "approved",
  ) =>
    tx`insert into booking.events(org_id,booking_group_id,request_id,revision,actor_id,event_type,command_key,payload)
    values (${org},${target},${request},${revision},${crypto.randomUUID()},'decision',${decision},jsonb_build_object('decision',${decision}::text))`;
  await db.begin(async (tx) => {
    await tx`insert into booking.groups(org_id,id,shoot_id) values (${org},${group},${shoot}),(${org},${soloGroup},null)`;
    await tx`insert into booking.resources(org_id,id,kind,display_name,capacity,time_zone) values (${org},${r},'equipment','Concurrency QA',2,'UTC')`;
    await tx`insert into booking.requirements(org_id,booking_group_id,id,role_name,quantity) values (${org},${group},${q},'Camera',1),(${org},${soloGroup},${soloQ},'Camera',1)`;
    for (const request of [req, req2]) {
      await tx`insert into booking.requests(org_id,booking_group_id,id) values (${org},${group},${request})`;
      await tx`insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      select ${org},${group},${request},1,approval_revision,approval_plan_hash,jsonb_build_array(jsonb_build_object('requirement_id',${q}::uuid,'resource_id',${r}::uuid,'quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00' from shoot.shoots where id=${shoot}`;
    }
    await tx`insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    select org_id,booking_group_id,request_id,2,shoot_revision,plan_hash,allocations,starts_at,ends_at from booking.request_revisions where request_id=${req} and revision=1`;
    await tx`insert into booking.requests(org_id,booking_group_id,id) values (${org},${soloGroup},${solo})`;
    await tx`insert into booking.request_revisions(org_id,booking_group_id,request_id,revision,allocations,starts_at,ends_at)
    values (${org},${soloGroup},${solo},1,jsonb_build_array(jsonb_build_object('requirement_id',${soloQ}::uuid,'resource_id',${r}::uuid,'quantity',1)),'2030-01-01 11:00+00','2030-01-01 13:00+00')`;
    await decide(tx, group, req, 1);
    await decide(tx, group, req, 2);
    await decide(tx, group, req2, 1);
    await decide(tx, soloGroup, solo, 1);
  });
  const insert = (
    tx: typeof db,
    unit: number,
    revision = 1,
    request = req,
    state = "confirmed",
  ) =>
    tx`insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
    values (${org},${request === solo ? soloGroup : group},${request},${revision},${request === solo ? soloQ : q},${r},${unit},1,${state},case when ${state}='held' then clock_timestamp() - interval '1 second' else null end)`;
  // Reservations are permanent, so only this disposable database's owner can reset them.
  const clear = () =>
    db.begin(async (tx) => {
      await tx`alter table booking.reservations disable trigger immutable`;
      await tx`delete from booking.reservations where resource_id=${r}`;
      await tx`alter table booking.reservations enable trigger immutable`;
    });
  async function active() {
    const [row] =
      await db`select count(*)::int as n from booking.reservations where resource_id=${r} and state in ('held','confirmed')`;
    assert.equal(row.n, 1);
  }
  // The second step must wait for the first transaction, then fail as expected.
  async function contend(
    firstStep: (tx: typeof db) => Promise<unknown>,
    secondStep: (tx: typeof db) => Promise<unknown>,
    expected: string,
    beforeCommit: () => Promise<unknown> = async () => {},
  ) {
    let second: Promise<unknown> | undefined;
    await db.begin(async (first) => {
      await firstStep(first);
      second = db
        .begin(async (tx) => {
          await tx`set local application_name='booking-concurrency-qa'`;
          await tx`set local statement_timeout='15s'`;
          await secondStep(tx);
        })
        .then(
          () => null,
          (error) => error,
        );
      // Wait for the actual lock or a settled second transaction, not elapsed time.
      let settled = false;
      void second.then(() => {
        settled = true;
      });
      while (!settled) {
        const [row] =
          await db`select count(*)::int as n from pg_stat_activity where application_name='booking-concurrency-qa' and wait_event_type='Lock'`;
        if (row.n === 1) {
          await beforeCommit();
          return;
        }
        await Bun.sleep(100);
      }
      throw new Error("Second session did not wait on first transaction");
    });
    assert.ok(second);
    const error = await second;
    assert.ok(error instanceof Error);
    assert.ok(error.message.includes(expected), error.message);
  }
  async function race(
    revision: number,
    expected: string,
    request = req,
    state = "confirmed",
    unit = 2,
  ) {
    await contend(
      (tx) => insert(tx, 1, 1, req, state),
      (tx) => insert(tx, unit, revision, request),
      expected,
    );
    await active();
  }
  await race(1, "unique_allocation_unit");
  console.log("PASS: concurrent allocation claim blocked");
  await clear();
  await race(2, "one_active_revision");
  console.log("PASS: concurrent cross-revision claim blocked");
  await clear();
  await race(1, "Active requirement quantity exceeded", req2);
  await db`update booking.reservations set state='released' where request_id=${req}`;
  await insert(db, 2, 1, req2);
  await active();
  console.log(
    "PASS: cross-request concurrent capacity and released capacity reuse",
  );
  await clear();
  await assert.rejects(
    db.begin(async (tx) => {
      await tx`set transaction isolation level repeatable read`;
      await insert(tx, 1);
    }),
    /read committed isolation/,
  );
  console.log("PASS: a stale snapshot cannot reserve");
  await clear();
  await race(1, "Active requirement quantity exceeded", req2, "held");
  await db`update booking.reservations set state='expired' where request_id=${req}`;
  await insert(db, 2, 1, req2);
  await active();
  console.log("PASS: held capacity and explicit expiry reuse");
  await clear();
  await race(1, "no_double_booking", solo, "confirmed", 1);
  console.log("PASS: standalone booking cannot take a unit a shoot is booking");
  await clear();
  await db`insert into booking.reservations(org_id,booking_group_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
    values (${org},${group},${req},1,${q},${r},1,1,'held',clock_timestamp()+interval '3 seconds')`;
  await contend(
    (tx) =>
      tx`select from booking.request_revisions where request_id=${req} and revision=1 for update`,
    (tx) =>
      tx`update booking.reservations set state='confirmed' where request_id=${req} and state='held'`,
    "Hold expired",
    () =>
      db`select pg_sleep_until(hold_until + interval '100 milliseconds') from booking.reservations where request_id=${req} and state='held'`,
  );
  console.log("PASS: a hold that expires while confirmation waits is refused");
  await clear();
  await contend(
    (tx) => decide(tx, group, req, 1, "rejected"),
    (tx) => insert(tx, 1),
    "Approved booking decision required",
  );
  console.log("PASS: a concurrent rejection blocks the reservation");
  await insert(db, 1, 1, req2, "held");
  await decide(db, group, req2, 1, "rejected");
  await assert.rejects(
    db.begin(
      (tx) =>
        tx`update booking.reservations set state='confirmed' where request_id=${req2} and state='held'`,
    ),
    /Approved booking decision required/,
  );
  await active();
  console.log("PASS: a later rejection blocks confirmation and keeps the hold");

  // Two people of one company, so the lock on the space decides and not the per-person one.
  const as = async (tx: typeof db, email: string) => {
    const [row] =
      await tx`select set_config('request.jwt.claims',jsonb_build_object('sub',u.id,'session_id',s.id,'is_anonymous',false)::text,true) as claims
      from auth.users u join auth.sessions s on s.user_id=u.id where u.email=${email} and (s.not_after is null or s.not_after>now()) limit 1`;
    assert.ok(row, email);
  };
  const owner = "ipi1516-owner-b@example.com";
  const editor = "ipi1516-editor@example.com";
  const ok = <T extends { ok: boolean; code?: string }>(answer: T) => {
    if (!answer.ok) throw new Error(answer.code);
    return answer;
  };
  const hours = JSON.stringify(
    [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
      weekday,
      opens: "00:00",
      closes: "24:00",
    })),
  );
  const starts = new Date(Date.now() + 3 * 86_400_000);
  const ends = new Date(starts.getTime() + 3_600_000);
  async function space(name: string, quoteSeconds: number) {
    return await db.begin(async (tx) => {
      await as(tx, owner);
      const [added] =
        await tx`select public.save_booking_space(${name},'UTC',${hours}::text::jsonb) as a`;
      const id = ok(added.a).resourceId;
      const [sent] =
        await tx`select public.submit_booking_request(${id},${starts},${ends},100,'USD',clock_timestamp()+make_interval(secs=>${quoteSeconds}),${name}) as a`;
      return { name, id, ...ok(sent.a) };
    });
  }
  type Space = Awaited<ReturnType<typeof space>>;
  const approve = async (tx: typeof db, email: string, on: Space) => {
    await as(tx, email);
    const [row] =
      await tx`select public.decide_booking_request(${on.requestId},1,${on.proposalHash},'approved',${`${on.name} yes`}) as a`;
    ok(row.a);
  };
  const block = async (tx: typeof db, email: string, on: Space) => {
    await as(tx, email);
    const [row] =
      await tx`select public.block_booking_space(${on.id},${starts},${ends}) as a`;
    ok(row.a);
  };
  const first = await space("Race approve then block", 3600);
  await contend(
    (tx) => approve(tx, owner, first),
    (tx) => block(tx, editor, first),
    "ACTIVE_RESERVATION",
  );
  const second = await space("Race block then approve", 3600);
  await contend(
    (tx) => block(tx, owner, second),
    (tx) => approve(tx, editor, second),
    "UNAVAILABLE",
  );
  const third = await space("Race close then approve", 3600);
  await contend(
    async (tx) => {
      await as(tx, owner);
      const [row] =
        await tx`select public.save_booking_space(${third.name},'UTC','[]',${third.id},1) as a`;
      ok(row.a);
    },
    (tx) => approve(tx, editor, third),
    "UNAVAILABLE",
  );
  console.log(
    "PASS: closing a studio and approving a booking for it never both win",
  );
  const shared = await space("Race two edits", 3600);
  const rename = async (tx: typeof db, email: string) => {
    await as(tx, email);
    const [row] =
      await tx`select public.save_booking_space(${shared.name},'UTC',${hours}::text::jsonb,${shared.id},1) as a`;
    ok(row.a);
  };
  await contend(
    (tx) => rename(tx, owner),
    (tx) => rename(tx, editor),
    "SUPERSEDED_REVISION",
  );
  console.log("PASS: the second of two edits at once is told, not saved over");
  // Confirmed in time but not committed yet, and the hold runs out before someone closes the studio.
  const last = await space("Race confirm then block", 3);
  await db.begin((tx) => approve(tx, owner, last));
  await contend(
    async (tx) => {
      await as(tx, owner);
      const [row] =
        await tx`select public.record_booking_response(${last.requestId},1,'accepted','email','last ok') as a`;
      ok(row.a);
      await tx`select pg_sleep_until(hold_until + interval '100 milliseconds') from booking.reservations where request_id=${last.requestId}`;
    },
    (tx) => block(tx, editor, last),
    "ACTIVE_RESERVATION",
  );
  console.log("PASS: a studio cannot be closed over a booking being confirmed");
} finally {
  await db.close();
}
