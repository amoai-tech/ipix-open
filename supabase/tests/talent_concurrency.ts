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
  const [identity] = await db`select project from talent.smoke_identity`;
  assert.equal(identity.project, project);
  const [fixture] =
    await db`select b.org_id, s.id from shoot.shoots s join public.brands b on b.id=s.brand_id order by s.id limit 1`;
  assert.ok(fixture);
  const org = fixture.org_id;
  const shoot = fixture.id;
  const req = crypto.randomUUID();
  const req2 = crypto.randomUUID();
  const q = crypto.randomUUID();
  const r = crypto.randomUUID();
  await db.begin(async (tx) => {
    await tx`insert into talent.resources(org_id,id,kind,display_name,capacity,time_zone) values (${org},${r},'equipment','Concurrency QA',2,'UTC')`;
    await tx`insert into talent.requirements(org_id,shoot_id,id,role_name,quantity) values (${org},${shoot},${q},'Camera',1)`;
    for (const request of [req, req2]) {
      await tx`insert into talent.requests(org_id,shoot_id,id) values (${org},${shoot},${request})`;
      await tx`insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
      select ${org},id,${request},1,approval_revision,approval_plan_hash,jsonb_build_array(jsonb_build_object('requirement_id',${q}::uuid,'resource_id',${r}::uuid,'quantity',1)),'2030-01-01 10:00+00','2030-01-01 12:00+00' from shoot.shoots where id=${shoot}`;
    }
    await tx`insert into talent.request_revisions(org_id,shoot_id,request_id,revision,shoot_revision,plan_hash,allocations,starts_at,ends_at)
    select org_id,shoot_id,request_id,2,shoot_revision,plan_hash,allocations,starts_at,ends_at from talent.request_revisions where request_id=${req} and revision=1`;
  });
  const insert = (
    tx: typeof db,
    unit: number,
    revision = 1,
    request = req,
    state = "confirmed",
  ) =>
    tx`insert into talent.reservations(org_id,shoot_id,request_id,revision,requirement_id,resource_id,unit_no,allocation_unit,state,hold_until)
    values (${org},${shoot},${request},${revision},${q},${r},${unit},1,${state},case when ${state}='held' then clock_timestamp() + interval '1 hour' else null end)`;
  const clear = () =>
    db`delete from talent.reservations where requirement_id=${q}`;
  async function active() {
    const [row] =
      await db`select count(*)::int as n from talent.reservations where requirement_id=${q} and state in ('held','confirmed')`;
    assert.equal(row.n, 1);
  }
  async function race(
    revision: number,
    expected: string,
    request = req,
    repeatable = false,
    state = "confirmed",
  ) {
    let second: Promise<unknown> | undefined;
    await db.begin(async (first) => {
      await insert(first, 1, 1, req, state);
      second = db
        .begin(async (tx) => {
          if (repeatable)
            await tx`set transaction isolation level repeatable read`;
          await tx`set local application_name='talent-concurrency-qa'`;
          await tx`set local statement_timeout='15s'`;
          await insert(tx, 2, revision, request);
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
          await db`select count(*)::int as n from pg_stat_activity where application_name='talent-concurrency-qa' and wait_event_type='Lock'`;
        if (row.n === 1) return;
        await Bun.sleep(100);
      }
      throw new Error("Second session did not wait on first transaction");
    });
    assert.ok(second);
    const error = await second;
    assert.ok(error instanceof Error);
    assert.ok(error.message.includes(expected), error.message);
    await active();
  }
  await race(1, "unique_allocation_unit");
  console.log("PASS: concurrent allocation claim blocked");
  await clear();
  await race(2, "one_active_revision");
  console.log("PASS: concurrent cross-revision claim blocked");
  await clear();
  await race(1, "Active requirement quantity exceeded", req2);
  await db`update talent.reservations set state='released' where request_id=${req}`;
  await insert(db, 2, 1, req2);
  await active();
  console.log(
    "PASS: cross-request concurrent capacity and released capacity reuse",
  );
  await clear();
  await race(
    1,
    "could not serialize access due to concurrent update",
    req2,
    true,
  );
  console.log("PASS: repeatable-read concurrent capacity");
  await clear();
  await race(1, "Active requirement quantity exceeded", req2, false, "held");
  await db`update talent.reservations set state='expired' where request_id=${req}`;
  await insert(db, 2, 1, req2);
  await active();
  console.log("PASS: held capacity and explicit expiry reuse");
} finally {
  await db.close();
}
