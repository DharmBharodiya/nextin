import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connectDatabase } from "../../scripts/database.mjs";
import * as schema from "../../src/server/db/schema.ts";
import { joinQueueTransaction, getVisitorQueueSnapshot, getPublishedQueueStats } from "../../src/server/admission/queue.ts";
import { getOwnedQueueStats } from "../../src/server/admission/stats.ts";
import { processAdmission, processForVisitor } from "../../src/server/admission/processing.ts";
import { claimOfferTransaction, getVisitorOffer } from "../../src/server/admission/claim.ts";
import { seedBenchmarkDrop, removeBenchmarkDrop } from "../../benchmarks/fixtures.mjs";
import { inspectInventory, assertInventory, observeDatabase } from "../../benchmarks/observe.mjs";

let client;
let ownerId;
let queueDatabase;
const fixtureVisitors = [];
const rollback = Symbol("rollback-test-data");
before(async () => {
  try {
    if (process.env.TEST_DATABASE_URL) {
      const url = new URL(process.env.TEST_DATABASE_URL);
      if (!process.env.CI || !["localhost", "127.0.0.1"].includes(url.hostname))
        throw new Error("Fixtures require disposable local CI PostgreSQL.");
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
      process.env.MIGRATION_DATABASE_URL = process.env.TEST_DATABASE_URL;
      client = connectDatabase({ max: 5 });
      // This small provider fixture belongs only to the disposable CI database.
      // Live Supabase authentication is tested separately, never simulated here.
      await client.unsafe(`CREATE SCHEMA IF NOT EXISTS auth;
        CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
        CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
        GRANT USAGE ON SCHEMA auth TO authenticated, anon;`);
      ownerId = randomUUID();
      await client`insert into auth.users (id) values (${ownerId})`;
      await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
      for (let i = 0; i < 12; i++) {
        const id = randomUUID();
        await client`insert into auth.users (id) values (${id})`;
        fixtureVisitors.push(id);
      }
    } else {
      client = connectDatabase({ migration: true, max: 5 });
      if (!process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD)
        throw new Error("A configured confirmed test organizer is required.");
      const auth = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const result = await auth.auth.signInWithPassword({
        email: process.env.E2E_TEST_EMAIL,
        password: process.env.E2E_TEST_PASSWORD,
      });
      if (result.error || !result.data.user?.email_confirmed_at)
        throw new Error("Test authentication failed.");
      ownerId = result.data.user.id;
      await auth.auth.signOut({ scope: "local" });
    }
    // Exercise the same Drizzle-installed parsers in hosted and disposable runs.
    drizzle(client);
    queueDatabase = drizzle(client, { schema });
  } catch {
    throw new Error(
      "Database test setup failed; configuration and credentials omitted.",
    );
  }
});
after(async () => {
  // Synthetic identities are only ever created/deleted in guarded disposable CI PostgreSQL.
  if (client && process.env.TEST_DATABASE_URL)
    await client`delete from auth.users where id in ${client([ownerId, ...fixtureVisitors])}`;
  await client?.end({ timeout: 1 });
});

async function isolated(run) {
  try {
    await client.begin(async (tx) => {
      const slug = `nextin-test-${randomUUID()}`;
      const [drop] =
        await tx`insert into public.drops (owner_id,slug,title,capacity,starts_at) values (${ownerId},${slug},'Nextin test launch',25,'2030-01-01T09:00:00+05:30') returning *`;
      await run(tx, drop);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback)
      throw new Error(
        "PostgreSQL assertion failed; row data and connection details omitted.",
      );
  }
}

for (const mode of ["waiting", "claims", "polling"]) {
  test(`isolated benchmark ${mode} fixtures preserve real inventory and scoped cleanup`, { skip: !process.env.TEST_DATABASE_URL }, async () => {
    const plan = { id: randomUUID(), ownerId, slug: `nextin-bench-${randomUUID()}`, mode,
      visitorIds: mode === "claims" ? fixtureVisitors.slice(0, 1) : fixtureVisitors.slice(0, 6) };
    let created = false;
    try {
      const fixture = await seedBenchmarkDrop(client, plan);
      created = true;
      const row = await inspectInventory(client, plan);
      assertInventory(row);
      assert.equal(row.entries, plan.visitorIds.length);
      if (mode === "waiting") {
        assert.equal(row.waiting, 6); assert.equal(row.offers, 0);
      } else if (mode === "claims") {
        assert.equal(row.active, 1); assert.equal(row.claims, 0); assert.ok(fixture.offerId);
      } else {
        assert.equal(row.confirmed, 2); assert.equal(row.active, 2); assert.equal(row.waiting, 2);
      }
      await assert.rejects(inspectInventory(client, { ...plan, ownerId: randomUUID() }), /no longer exists/);
      assert.equal((await removeBenchmarkDrop(client, { ...plan, ownerId: randomUUID() })).length, 0);
      assert.ok((await observeDatabase(client)).sampled_at);
    } finally {
      assert.equal((await removeBenchmarkDrop(client, plan)).length, created ? 1 : 0);
      assert.equal((await client`select id from public.queue_entries where drop_id = ${plan.id}`).length, 0);
    }
  });
}
test("owned drafts persist UTC instants, defaults, and update timestamps", async () =>
  isolated(async (tx, drop) => {
    assert.equal(drop.owner_id, ownerId);
    assert.equal(drop.status, "draft");
    assert.equal(drop.visual_theme, "minimal");
    // Drizzle's migration adapter installs string parsers on the shared client.
    // Live postgres-js clients return Date; both encode the same UTC instant.
    assert.equal(new Date(drop.starts_at).toISOString(), "2030-01-01T03:30:00.000Z");
    await tx`update public.drops set updated_at = '2000-01-01', title = 'Updated test launch' where id = ${drop.id}`;
    const [updated] =
      await tx`select updated_at, updated_at = transaction_timestamp() as is_transaction_time from public.drops where id = ${drop.id}`;
    assert.equal(updated.is_transaction_time, true);
    assert.ok(new Date(updated.updated_at).getTime() >= new Date(drop.updated_at).getTime());
  }));

async function queueFixture(run, state = "live", start = "2000-01-01T00:00:00Z") {
  const slug = `nextin-queue-test-${randomUUID()}`;
  const [drop] = await client`insert into public.drops (owner_id,slug,title,capacity,starts_at,status) values (${ownerId},${slug},'Nextin FIFO test launch',1,${start},${state}) returning id`;
  try {
    await run({ id: drop.id, slug });
  } catch (error) {
    // Preserve assertion diagnostics without leaking database rows, connection URLs, or account data.
    if (error?.code === "ERR_ASSERTION") throw error;
    throw new Error("Queue PostgreSQL check failed; database details omitted.");
  } finally {
    const removed = await client`delete from public.drops where id = ${drop.id} and owner_id = ${ownerId} and slug = ${slug} returning id`;
    assert.equal(removed.length, 1, "Only this test's launch is cleaned up");
  }
}

test("transactional joining persists and concurrent duplicate retries consume one position", async () =>
  queueFixture(async ({ id, slug }) => {
    const results = await Promise.all(Array.from({ length: 16 }, () => joinQueueTransaction(queueDatabase, slug, ownerId)));
    assert.equal(results.filter(r => r.created).length, 1);
    assert.equal(new Set(results.map(r => r.entry.id)).size, 1);
    assert.ok(results.every(r => r.entry.entryNumber === 1));
    const [counts] = await client`select next_entry_number, (select count(*)::int from public.queue_entries where drop_id = ${id}) as entries from public.drops where id = ${id}`;
    assert.equal(counts.next_entry_number, 2);
    assert.equal(counts.entries, 1);
    const reconnected = connectDatabase();
    try {
      const snapshot = await getVisitorQueueSnapshot(drizzle(reconnected, { schema }), slug, ownerId);
      assert.equal(snapshot.entry.id, results[0].entry.id);
      assert.equal(snapshot.entry.entryNumber, 1);
      assert.equal(snapshot.waitingAhead, 0);
    } finally { await reconnected.end({ timeout: 1 }); }
  }));

test("distinct concurrent visitors get unique durable FIFO numbers beyond invitation capacity", { skip: !process.env.TEST_DATABASE_URL }, async () =>
  queueFixture(async ({ id, slug }) => {
    const first = await joinQueueTransaction(queueDatabase, slug, ownerId);
    const results = await Promise.all(fixtureVisitors.map(visitor => joinQueueTransaction(queueDatabase, slug, visitor)));
    assert.equal(first.entry.entryNumber, 1);
    assert.deepEqual(results.map(r => r.entry.entryNumber).sort((a,b) => a-b), Array.from({ length: 12 }, (_, i) => i + 2));
    assert.equal(new Set(results.map(r => r.entry.id)).size, 12);
    const rows = await client`select entry_number from public.queue_entries where drop_id = ${id} order by entry_number`;
    assert.deepEqual(rows.map(r => r.entry_number), Array.from({ length: 13 }, (_, i) => i + 1));
    for (const visitor of fixtureVisitors) {
      const snapshot = await getVisitorQueueSnapshot(queueDatabase, slug, visitor);
      assert.equal(snapshot.waitingAhead, snapshot.entry.entryNumber - 1);
    }
    const [drop] = await client`select next_entry_number from public.drops where id = ${id}`;
    assert.equal(drop.next_entry_number, 14);
  }));

test("failed insertion and rolled-back outer transactions restore the queue counter", async () =>
  queueFixture(async ({ id, slug }) => {
    await assert.rejects(joinQueueTransaction(queueDatabase, slug, randomUUID()), error => (error.cause?.code || error.code) === "23503");
    await assert.rejects(queueDatabase.transaction(async tx => {
      await joinQueueTransaction(tx, slug, ownerId);
      throw rollback;
    }), error => error === rollback);
    const [drop] = await client`select next_entry_number from public.drops where id = ${id}`;
    assert.equal(drop.next_entry_number, 1);
    assert.equal((await client`select id from public.queue_entries where drop_id = ${id}`).length, 0);
    assert.equal((await joinQueueTransaction(queueDatabase, slug, ownerId)).entry.entryNumber, 1);
  }));

test("queue counter exhaustion refuses new membership but preserves duplicate retries", async () =>
  queueFixture(async ({ id, slug }) => {
    const original = await joinQueueTransaction(queueDatabase, slug, ownerId);
    await client`update public.drops set next_entry_number = 2147483647 where id = ${id}`;
    await assert.rejects(joinQueueTransaction(queueDatabase, slug, randomUUID()), { status: 409, code: "queue_limit" });
    assert.deepEqual(await joinQueueTransaction(queueDatabase, slug, ownerId), { ...original, created: false });
    const [row] = await client`select next_entry_number, (select count(*)::int from public.queue_entries where drop_id = ${id}) as entries from public.drops where id = ${id}`;
    assert.equal(row.next_entry_number, 2147483647);
    assert.equal(row.entries, 1);
  }));

test("atomic queue joining rejects unsupported isolation without consuming a position", async () =>
  queueFixture(async ({ id, slug }) => {
    for (const isolation of ["repeatable read", "serializable"]) {
      await assert.rejects(client.begin(`isolation level ${isolation}`, tx =>
        joinQueueTransaction(drizzle(tx, { schema }), slug, ownerId)),
      error => (error.cause?.code || error.code) === "25001");
    }
    const [row] = await client`select next_entry_number from public.drops where id = ${id}`;
    assert.equal(row.next_entry_number, 1);
    assert.equal((await joinQueueTransaction(queueDatabase, slug, ownerId)).entry.entryNumber, 1);
  }));

test("client roles cannot execute the trusted atomic join function with a supplied identity", async () =>
  isolated(async (tx, drop) => {
    for (const role of ["authenticated", "anon"]) {
      await tx.unsafe(`SET LOCAL ROLE ${role}`);
      await assert.rejects(tx.savepoint(sp => sp`select public.nextin_join_queue(${drop.slug}, ${ownerId}::uuid)`), { code: "42501" });
      await tx.unsafe("RESET ROLE");
    }
  }));

test("a queued join observes organizer pause after the shared drop lock is released", { skip: !process.env.TEST_DATABASE_URL }, async () =>
  queueFixture(async ({ id, slug }) => {
    let release; let acquired;
    const held = new Promise(resolve => { release = resolve; });
    const locked = new Promise(resolve => { acquired = resolve; });
    const blocker = client.begin(async tx => {
      await tx`update public.drops set status = 'paused' where id = ${id}`;
      acquired();
      await held;
    });
    await Promise.race([locked, blocker.then(() => { throw new Error("Lock barrier failed"); })]);
    const joining = joinQueueTransaction(queueDatabase, slug, ownerId).then(result => ({ result }), error => ({ status: error.status }));
    try {
      const deadline = Date.now() + 5000;
      let waiting = 0;
      while (!waiting && Date.now() < deadline) {
        const [row] = await client`select count(*)::int as waiting from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and query like '%nextin_join_queue%'`;
        waiting = row.waiting;
        if (!waiting) await new Promise(resolve => setTimeout(resolve, 10));
      }
      assert.ok(waiting > 0, "Join must actually contend on the organizer's lock");
    } finally { release(); await blocker; }
    assert.equal((await joining).status, 409);
    const [row] = await client`select next_entry_number from public.drops where id = ${id}`;
    assert.equal(row.next_entry_number, 1);
    assert.equal((await client`select id from public.queue_entries where drop_id = ${id}`).length, 0);
  }));

test("a join behind a rolled-back allocation receives the unconsumed first position", { timeout: 20000 }, async () =>
  queueFixture(async ({ id, slug }) => {
    let release;
    let ready;
    const held = new Promise(resolve => { release = resolve; });
    const allocated = new Promise(resolve => { ready = resolve; });
    const rollingBack = queueDatabase.transaction(async tx => {
      await joinQueueTransaction(tx, slug, ownerId);
      ready();
      await held;
      throw rollback;
    }).catch(error => { if (error !== rollback) throw error; });
    await Promise.race([allocated, rollingBack.then(() => { throw new Error("Allocation failed before lock barrier"); })]);
    const following = joinQueueTransaction(queueDatabase, slug, ownerId);
    release();
    await rollingBack;
    const result = await following;
    assert.equal(result.created, true);
    assert.equal(result.entry.entryNumber, 1);
    const [drop] = await client`select next_entry_number from public.drops where id = ${id}`;
    assert.equal(drop.next_entry_number, 2);
  }));

test("new joins reject drafts, paused, ended, and not-yet-started launches", async () => {
  for (const state of ["draft", "paused", "ended", "scheduled"]) {
    await queueFixture(async ({ id, slug }) => {
      await assert.rejects(joinQueueTransaction(queueDatabase, slug, ownerId), { status: state === "draft" ? 404 : 409 });
      const [drop] = await client`select next_entry_number from public.drops where id = ${id}`;
      assert.equal(drop.next_entry_number, 1);
      if (state === "draft") await assert.rejects(getVisitorQueueSnapshot(queueDatabase, slug, ownerId), { status: 404 });
    }, state, "2030-01-01T00:00:00Z");
  }
});

test("scheduled launches open on database time and paused/ended retries retain the original entry", async () =>
  queueFixture(async ({ id, slug }) => {
    const first = await joinQueueTransaction(queueDatabase, slug, ownerId);
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).drop.status, "live");
    for (const state of ["paused", "ended"]) {
      await client`update public.drops set status = ${state} where id = ${id}`;
      const retry = await joinQueueTransaction(queueDatabase, slug, ownerId);
      assert.equal(retry.created, false);
      assert.deepEqual(retry.entry, first.entry);
      const snapshot = await getVisitorQueueSnapshot(queueDatabase, slug, ownerId);
      assert.equal(snapshot.entry.id, first.entry.id);
      assert.equal(snapshot.canJoin, false);
    }
  }, "scheduled"));

test("visitor status queries cannot read another visitor's private entry", async () =>
  queueFixture(async ({ slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    const other = await getVisitorQueueSnapshot(queueDatabase, slug, randomUUID());
    assert.equal(other.entry, null);
    assert.equal(other.waitingAhead, null);
    assert.equal(JSON.stringify(other).includes(ownerId), false);
  }));

test("published aggregate counts are authoritative and drafts remain concealed", async () =>
  queueFixture(async ({ id, slug }) => {
    assert.equal((await getPublishedQueueStats(queueDatabase, slug)).total, 0);
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    const stats = await getPublishedQueueStats(queueDatabase, slug);
    assert.equal(stats.total, 1);
    assert.equal(stats.waiting, 1);
    assert.equal(stats.canJoin, true);
    assert.equal(JSON.stringify(stats).includes(ownerId), false);
    assert.equal(JSON.stringify(stats).includes(id), false);
  }));
test("public aggregate queries reject draft launches", async () =>
  queueFixture(async ({ slug }) => {
    await assert.rejects(getPublishedQueueStats(queueDatabase, slug), { status: 404 });
  }, "draft"));

test("owner statistics count actual membership and refuse another owner's access", async () =>
  queueFixture(async ({ id, slug }) => {
    assert.equal((await getOwnedQueueStats(queueDatabase, id, ownerId)).total, 0);
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), { total: 1, waiting: 1, activeOffers: 0, confirmedClaims: 0, expiredOffers: 0, availableCapacity: 1, status: "live", canJoin: true });
    await assert.rejects(getOwnedQueueStats(queueDatabase, id, randomUUID()), { status: 404 });
    await assert.rejects(getOwnedQueueStats(queueDatabase, "invalid-id", ownerId), { status: 404 });
    await client`update public.drops set status = 'paused' where id = ${id}`;
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), { total: 1, waiting: 1, activeOffers: 0, confirmedClaims: 0, expiredOffers: 0, availableCapacity: 1, status: "paused", canJoin: false });
  }));
test("only the organizer can query draft queue statistics", async () =>
  queueFixture(async ({ id }) => {
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), { total: 0, waiting: 0, activeOffers: 0, confirmedClaims: 0, expiredOffers: 0, availableCapacity: 1, status: "draft", canJoin: false });
    await assert.rejects(getOwnedQueueStats(queueDatabase, id, randomUUID()), { status: 404 });
  }, "draft"));
test("PostgreSQL enforces unique slugs and positive integer capacity", async () =>
  isolated(async (tx, drop) => {
    await assert.rejects(
      tx.savepoint(
        (sp) =>
          sp`insert into public.drops (owner_id,slug,title,capacity,starts_at) values (${ownerId},${drop.slug},'Duplicate test',1,now())`,
      ),
      { code: "23505" },
    );
    await assert.rejects(
      tx.savepoint(
        (sp) => sp`update public.drops set capacity = 0 where id = ${drop.id}`,
      ),
      { code: "23514" },
    );
    await assert.rejects(
      tx.savepoint((sp) =>
        sp.unsafe("update public.drops set capacity = '1.5'"),
      ),
      { code: "22P02" },
    );
    await assert.rejects(
      tx.savepoint(
        (sp) =>
          sp`update public.drops set slug = 'Bad Slug' where id = ${drop.id}`,
      ),
      { code: "23514" },
    );
    await assert.rejects(
      tx.savepoint(
        (sp) =>
          sp`update public.drops set owner_id = ${randomUUID()} where id = ${drop.id}`,
      ),
      { code: "23503" },
    );
  }));
test("RLS rejects another organizer and anonymous access, including drafts", async () =>
  isolated(async (tx, drop) => {
    await tx.unsafe("SET LOCAL ROLE authenticated");
    await tx`select set_config('request.jwt.claim.sub', ${ownerId}, true)`;
    assert.equal(
      (await tx`select id from public.drops where id = ${drop.id}`).length,
      1,
    );
    await assert.rejects(
      tx.savepoint((sp) => sp`update public.drops set status = 'live' where id = ${drop.id}`),
      { code: "42501" },
    );
    await tx`select set_config('request.jwt.claim.sub', ${randomUUID()}, true)`;
    assert.equal(
      (await tx`select id from public.drops where id = ${drop.id}`).length,
      0,
    );
    await assert.rejects(
      tx.savepoint((sp) => sp`update public.drops set title = 'Unauthorized' where id = ${drop.id} returning id`),
      { code: "42501" },
    );
    await assert.rejects(
      tx.savepoint(
        (sp) =>
          sp`insert into public.drops (owner_id,slug,title,capacity,starts_at) values (${ownerId},${`nextin-test-${randomUUID()}`},'Unauthorized',1,now())`,
      ),
      { code: "42501" },
    );
    await tx.unsafe("SET LOCAL ROLE anon");
    await assert.rejects(
      tx.savepoint(
        (sp) => sp`select id from public.drops where id = ${drop.id}`,
      ),
      { code: "42501" },
    );
  }));

test("queue constraints enforce unique visitors, positive positions, and foreign keys", async () =>
  isolated(async (tx, drop) => {
    const [entry] = await tx`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},1) returning *`;
    assert.equal(entry.status, "waiting");
    assert.ok(new Date(entry.joined_at).getTime() > 0);
    assert.equal(drop.next_entry_number, 1);
    if (fixtureVisitors.length)
      await assert.rejects(tx.savepoint(sp => sp`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${fixtureVisitors[0]},1)`), { code: "23505" });
    await assert.rejects(tx.savepoint(sp => sp`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},2)`), { code: "23505" });
    await assert.rejects(tx.savepoint(sp => sp`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},0)`), { code: "23514" });
    await assert.rejects(tx.savepoint(sp => sp`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${randomUUID()},2)`), { code: "23503" });
    await assert.rejects(tx.savepoint(sp => sp`update public.drops set next_entry_number = 0 where id = ${drop.id}`), { code: "23514" });
  }));

test("assigned queue identity, number, and join time cannot be changed", async () =>
  isolated(async (tx, drop) => {
    const [entry] = await tx`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},1) returning *`;
    await assert.rejects(tx.savepoint(sp => sp`update public.queue_entries set entry_number = 2 where id = ${entry.id}`), { code: "23514" });
    await assert.rejects(tx.savepoint(sp => sp`update public.queue_entries set visitor_id = ${randomUUID()} where id = ${entry.id}`), { code: "23514" });
    await assert.rejects(tx.savepoint(sp => sp`update public.queue_entries set joined_at = '2000-01-01' where id = ${entry.id}`), { code: "23514" });
    await tx`update public.queue_entries set updated_at = '2000-01-01' where id = ${entry.id}`;
    const [updated] = await tx`select updated_at = transaction_timestamp() as trigger_ran from public.queue_entries where id = ${entry.id}`;
    assert.equal(updated.trigger_ran, true);
  }));

test("queue RLS permits only a visitor's own read and forbids direct writes", async () =>
  isolated(async (tx, drop) => {
    await tx`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},1)`;
    await tx.unsafe("SET LOCAL ROLE authenticated");
    await tx`select set_config('request.jwt.claim.sub', ${ownerId}, true)`;
    assert.equal((await tx`select id from public.queue_entries where drop_id = ${drop.id}`).length, 1);
    await assert.rejects(tx.savepoint(sp => sp`update public.queue_entries set status = 'waiting' where drop_id = ${drop.id}`), { code: "42501" });
    await assert.rejects(tx.savepoint(sp => sp`delete from public.queue_entries where drop_id = ${drop.id}`), { code: "42501" });
    await assert.rejects(tx.savepoint(sp => sp`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${drop.id},${ownerId},2)`), { code: "42501" });
    await tx`select set_config('request.jwt.claim.sub', ${randomUUID()}, true)`;
    assert.equal((await tx`select id from public.queue_entries where drop_id = ${drop.id}`).length, 0);
    await tx.unsafe("SET LOCAL ROLE anon");
    await assert.rejects(tx.savepoint(sp => sp`select id from public.queue_entries where drop_id = ${drop.id}`), { code: "42501" });
  }));

async function offeredFixture(tx, drop) {
  const [entry] = await tx`insert into public.queue_entries (drop_id,visitor_id,entry_number,status) values (${drop.id},${ownerId},1,'offered') returning id`;
  const [offer] = await tx`insert into public.admission_offers (drop_id,queue_entry_id,created_at,expires_at) values (${drop.id},${entry.id},'2000-01-01','2099-01-01') returning *`;
  return { entry, offer };
}
test("admission schema enforces one active offer, same-drop linkage and valid times", async () =>
  isolated(async (tx, drop) => {
    const { entry, offer } = await offeredFixture(tx, drop);
    assert.equal(drop.offer_ttl_seconds, 300);
    await assert.rejects(tx.savepoint(sp => sp`insert into public.admission_offers (drop_id,queue_entry_id,expires_at) values (${drop.id},${entry.id},now()+interval '5 minutes')`), { code: "23505" });
    const [otherDrop] = await tx`insert into public.drops (owner_id,slug,title,capacity,starts_at) values (${ownerId},${`nextin-test-${randomUUID()}`},'Nextin composite FK test',1,now()) returning id`;
    await assert.rejects(tx.savepoint(sp => sp`insert into public.admission_offers (drop_id,queue_entry_id,status,expires_at) values (${otherDrop.id},${entry.id},'expired',now()+interval '5 minutes')`), { code: "23503" });
    await assert.rejects(tx.savepoint(sp => sp`update public.admission_offers set expires_at = created_at where id = ${offer.id}`), { code: "23514" });
    await assert.rejects(tx.savepoint(sp => sp`update public.admission_offers set status = 'claimed' where id = ${offer.id}`), { code: "23514" });
    await assert.rejects(tx.savepoint(sp => sp`update public.drops set offer_ttl_seconds = 0 where id = ${drop.id}`), { code: "23514" });
  }));
test("claim schema requires matching offer/entry/drop and a unique durable entitlement", async () =>
  isolated(async (tx, drop) => {
    const { entry, offer } = await offeredFixture(tx, drop);
    await tx`update public.admission_offers set status = 'claimed', claimed_at = clock_timestamp() where id = ${offer.id}`;
    await tx`update public.queue_entries set status = 'confirmed' where id = ${entry.id}`;
    await assert.rejects(tx.savepoint(sp => sp`insert into public.claims (drop_id,queue_entry_id,offer_id) values (${drop.id},${randomUUID()},${offer.id})`), { code: "23503" });
    const [claim] = await tx`insert into public.claims (drop_id,queue_entry_id,offer_id,confirmed_at) select ${drop.id},${entry.id},id,claimed_at from public.admission_offers where id = ${offer.id} returning *`;
    assert.match(claim.reference_code, /^[0-9a-f-]{36}$/);
    await assert.rejects(tx.savepoint(sp => sp`insert into public.claims (drop_id,queue_entry_id,offer_id) values (${drop.id},${entry.id},${offer.id})`), { code: "23505" });
  }));
test("offer and claim RLS isolate visitors and reject direct client mutation", async () =>
  isolated(async (tx, drop) => {
    const { entry, offer } = await offeredFixture(tx, drop);
    await tx`update public.admission_offers set status = 'claimed', claimed_at = clock_timestamp() where id = ${offer.id}`;
    await tx`update public.queue_entries set status = 'confirmed' where id = ${entry.id}`;
    await tx`insert into public.claims (drop_id,queue_entry_id,offer_id,confirmed_at) select ${drop.id},${entry.id},id,claimed_at from public.admission_offers where id = ${offer.id}`;
    await tx.unsafe("SET LOCAL ROLE authenticated");
    await tx`select set_config('request.jwt.claim.sub', ${ownerId}, true)`;
    assert.equal((await tx`select id from public.admission_offers where drop_id = ${drop.id}`).length, 1);
    assert.equal((await tx`select id from public.claims where drop_id = ${drop.id}`).length, 1);
    await assert.rejects(tx.savepoint(sp => sp`delete from public.claims where drop_id = ${drop.id}`), { code: "42501" });
    await assert.rejects(tx.savepoint(sp => sp`update public.admission_offers set status = 'expired' where id = ${offer.id}`), { code: "42501" });
    await tx`select set_config('request.jwt.claim.sub', ${randomUUID()}, true)`;
    assert.equal((await tx`select id from public.admission_offers where drop_id = ${drop.id}`).length, 0);
    assert.equal((await tx`select id from public.claims where drop_id = ${drop.id}`).length, 0);
    await tx.unsafe("SET LOCAL ROLE anon");
    await assert.rejects(tx.savepoint(sp => sp`select id from public.claims`), { code: "42501" });
  }));

test("concurrent admission processors serialize the final slot and repeat safely", async () =>
  queueFixture(async ({ id, slug }) => {
    const joined = await joinQueueTransaction(queueDatabase, slug, ownerId);
    const results = await Promise.all(Array.from({ length: 16 }, () => processAdmission(queueDatabase, id)));
    assert.equal(results.reduce((sum, r) => sum + r.created, 0), 1);
    const offers = await client`select * from public.admission_offers where drop_id = ${id}`;
    assert.equal(offers.length, 1);
    assert.equal(offers[0].queue_entry_id, joined.entry.id);
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).entry.status, "offered");
    assert.deepEqual(await processAdmission(queueDatabase, id), { created: 0, expired: 0, available: 0 });
  }));
test("allocation rollback/interruption leaves no offer and recovery processes the same entry", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await assert.rejects(queueDatabase.transaction(async tx => {
      assert.equal((await processAdmission(tx, id)).created, 1);
      throw new Error("interrupted-test-transaction");
    }), { message: "interrupted-test-transaction" });
    assert.equal((await client`select id from public.admission_offers where drop_id = ${id}`).length, 0);
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).entry.status, "waiting");
    assert.equal((await processAdmission(queueDatabase, id)).created, 1);
  }));
test("deadline expiry is durable, idempotent and does not requeue the expired entry", async () =>
  queueFixture(async ({ id, slug }) => {
    await client`update public.drops set offer_ttl_seconds = 1 where id = ${id}`;
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    assert.equal((await processAdmission(queueDatabase, id)).created, 1);
    await client`select pg_sleep(1.05)`;
    assert.deepEqual(await processAdmission(queueDatabase, id), { created: 0, expired: 1, available: 1 });
    assert.deepEqual(await processAdmission(queueDatabase, id), { created: 0, expired: 0, available: 1 });
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).entry.status, "expired");
    assert.equal((await joinQueueTransaction(queueDatabase, slug, ownerId)).created, false);
  }));
test("paused/future/draft launches cannot allocate and closing expires only active offers", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await client`update public.drops set status = 'paused' where id = ${id}`;
    assert.equal((await processAdmission(queueDatabase, id)).created, 0);
    await client`update public.drops set status = 'scheduled', starts_at = '2099-01-01' where id = ${id}`;
    assert.equal((await processAdmission(queueDatabase, id)).created, 0);
    await client`update public.drops set status = 'draft' where id = ${id}`;
    assert.equal((await processAdmission(queueDatabase, id)).created, 0);
    await client`update public.drops set status = 'live', starts_at = '2000-01-01' where id = ${id}`;
    assert.equal((await processAdmission(queueDatabase, id)).created, 1);
    await client`update public.drops set status = 'ended' where id = ${id}`;
    assert.deepEqual(await processAdmission(queueDatabase, id), { created: 0, expired: 1, available: 1 });
  }));
test("FIFO fills exact capacity and released inventory goes to the next visitor", { skip: !process.env.TEST_DATABASE_URL }, async () =>
  queueFixture(async ({ id, slug }) => {
    await client`update public.drops set capacity = 2, offer_ttl_seconds = 1 where id = ${id}`;
    const first = await joinQueueTransaction(queueDatabase, slug, ownerId);
    const next = await joinQueueTransaction(queueDatabase, slug, fixtureVisitors[0]);
    const third = await joinQueueTransaction(queueDatabase, slug, fixtureVisitors[1]);
    const results = await Promise.all(Array.from({ length: 8 }, () => processAdmission(queueDatabase, id)));
    assert.equal(results.reduce((sum, r) => sum + r.created, 0), 2);
    assert.deepEqual(new Set((await client`select queue_entry_id from public.admission_offers where drop_id = ${id}`).map(r => r.queue_entry_id)), new Set([first.entry.id, next.entry.id]));
    await assert.rejects(client.begin(async tx => {
      await tx`update public.drops set capacity = 1 where id = ${id}`;
    }), { code: "23514" });
    await client`select pg_sleep(1.05)`;
    const reuse = await processAdmission(queueDatabase, id);
    assert.deepEqual(reuse, { created: 1, expired: 2, available: 1 });
    const active = await client`select queue_entry_id from public.admission_offers where drop_id = ${id} and status = 'active'`;
    assert.deepEqual(active.map(r => r.queue_entry_id), [third.entry.id]);
  }));
test("processor and trusted direct SQL cannot bypass capacity or client execution grants", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await processAdmission(queueDatabase, id);
    await assert.rejects(client.begin(async tx => {
      const [o] = await tx`select * from public.admission_offers where drop_id = ${id}`;
      await tx`insert into public.claims (drop_id,queue_entry_id,offer_id,confirmed_at) values (${id},${o.queue_entry_id},${o.id},clock_timestamp())`;
    }), { code: "23514" });
    await client.begin(async tx => {
      await tx.unsafe("SET LOCAL ROLE authenticated");
      await assert.rejects(tx.savepoint(sp => sp`select public.nextin_process_admission(${id},true)`), { code: "42501" });
    });
    await assert.rejects(processAdmission(queueDatabase, randomUUID()), { status: 404 });
  }));

async function admissionFixture(run, ttl = 300) {
  return queueFixture(async fixture => {
    await client`update public.drops set offer_ttl_seconds = ${ttl} where id = ${fixture.id}`;
    await joinQueueTransaction(queueDatabase, fixture.slug, ownerId);
    await processAdmission(queueDatabase, fixture.id);
    const [offer] = await client`select id from public.admission_offers where drop_id = ${fixture.id}`;
    await run({ ...fixture, offerId: offer.id });
  });
}
test("simultaneous identical claims produce one durable reference and remain idempotent after closing", async () =>
  admissionFixture(async ({ id, slug, offerId }) => {
    const results = await Promise.all(Array.from({ length: 16 }, () => claimOfferTransaction(queueDatabase, offerId, ownerId)));
    assert.equal(results.filter(r => r.created).length, 1);
    assert.equal(new Set(results.map(r => r.claim.id)).size, 1);
    assert.equal(new Set(results.map(r => r.claim.referenceCode)).size, 1);
    const [counts] = await client`select (select count(*)::int from public.claims where drop_id = ${id}) as confirmed, (select count(*)::int from public.admission_offers where drop_id = ${id} and status = 'active') as active`;
    assert.deepEqual(counts, { confirmed: 1, active: 0 });
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).entry.status, "confirmed");
    const status = await getVisitorOffer(queueDatabase, offerId, ownerId);
    assert.deepEqual(status.claim, results[0].claim);
    await client`update public.drops set status = 'ended' where id = ${id}`;
    await processAdmission(queueDatabase, id);
    assert.deepEqual(await claimOfferTransaction(queueDatabase, offerId, ownerId), { claim: results[0].claim, created: false });
    await assert.rejects(client`update public.claims set reference_code = gen_random_uuid() where drop_id = ${id}`, { code: "23514" });
  }));
test("wrong recipients and nonexistent offers cannot read or claim admission", async () =>
  admissionFixture(async ({ id, offerId }) => {
    await assert.rejects(claimOfferTransaction(queueDatabase, offerId, randomUUID()), { status: 404 });
    await assert.rejects(getVisitorOffer(queueDatabase, offerId, randomUUID()), { status: 404 });
    await assert.rejects(claimOfferTransaction(queueDatabase, randomUUID(), ownerId), { status: 404 });
    assert.equal((await client`select id from public.claims where drop_id = ${id}`).length, 0);
  }));
test("expired claiming commits cleanup and repeated expiration cannot create or reverse claims", async () =>
  admissionFixture(async ({ id, offerId }) => {
    await client`select pg_sleep(1.05)`;
    await assert.rejects(claimOfferTransaction(queueDatabase, offerId, ownerId), { status: 410 });
    assert.equal((await getVisitorOffer(queueDatabase, offerId, ownerId)).status, "expired");
    assert.equal((await client`select status from public.admission_offers where id = ${offerId}`)[0].status, "expired");
    assert.equal((await client`select id from public.claims where drop_id = ${id}`).length, 0);
    assert.deepEqual(await processAdmission(queueDatabase, id), { created: 0, expired: 0, available: 1 });
  }, 1));
test("claim rollback restores an active offer and a later retry confirms safely", async () =>
  admissionFixture(async ({ id, offerId }) => {
    await assert.rejects(queueDatabase.transaction(async tx => {
      await claimOfferTransaction(tx, offerId, ownerId);
      throw new Error("claim-interruption-test");
    }), { message: "claim-interruption-test" });
    assert.equal((await client`select id from public.claims where drop_id = ${id}`).length, 0);
    assert.equal((await getVisitorOffer(queueDatabase, offerId, ownerId)).status, "active");
    assert.equal((await claimOfferTransaction(queueDatabase, offerId, ownerId)).created, true);
  }));
test("claims and expiry racing behind a held drop lock agree on the database deadline", async () =>
  admissionFixture(async ({ id, offerId }) => {
    let releaseLock; let lockAcquired;
    const hold = new Promise(resolve => { releaseLock = resolve; });
    const acquired = new Promise(resolve => { lockAcquired = resolve; });
    const blocker = client.begin(async tx => {
      await tx`select id from public.drops where id = ${id} for update`;
      lockAcquired();
      await hold;
    });
    await acquired;
    const claimAttempt = claimOfferTransaction(queueDatabase, offerId, ownerId).then(r => ({ result: r }), e => ({ status: e.status }));
    const expiryAttempt = processAdmission(queueDatabase, id);
    try { await client`select pg_sleep(1.1)`; } finally { releaseLock(); }
    await blocker;
    assert.equal((await claimAttempt).status, 410);
    await expiryAttempt;
    assert.equal((await client`select id from public.claims where drop_id = ${id}`).length, 0);
    assert.equal((await getVisitorOffer(queueDatabase, offerId, ownerId)).status, "expired");
  }, 1));

test("scoped scheduler interruption rolls back and retries durable state without duplicate offers", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await assert.rejects(client.begin(async tx => {
      const [row] = await tx`select public.nextin_admission_tick(array[${id}::uuid]) as result`;
      assert.equal(row.result.created, 1);
      throw new Error("scheduler-interruption-test");
    }), { message: "scheduler-interruption-test" });
    assert.equal((await client`select id from public.admission_offers where drop_id = ${id}`).length, 0);
    const results = await Promise.all(Array.from({ length: 8 }, () => client`select public.nextin_admission_tick(array[${id}::uuid]) as result`));
    assert.equal(results.reduce((sum, rows) => sum + rows[0].result.created, 0), 1);
    assert.equal((await client`select id from public.admission_offers where drop_id = ${id}`).length, 1);
    await client.begin(async tx => {
      await tx.unsafe("SET LOCAL ROLE authenticated");
      await assert.rejects(tx.savepoint(sp => sp`select public.nextin_admission_tick(array[${id}::uuid])`), { code: "42501" });
    });
  }));

test("lazy status processing requires an existing visitor entry and snapshots preserve own proof", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await processForVisitor(queueDatabase, slug, randomUUID());
    assert.equal((await client`select id from public.admission_offers where drop_id = ${id}`).length, 0);
    await processForVisitor(queueDatabase, slug, ownerId);
    const offered = await getVisitorQueueSnapshot(queueDatabase, slug, ownerId);
    assert.equal(offered.admission.offer.status, "active");
    const confirmed = await claimOfferTransaction(queueDatabase, offered.admission.offer.id, ownerId);
    const snapshot = await getVisitorQueueSnapshot(queueDatabase, slug, ownerId);
    assert.deepEqual(snapshot.admission.claim, confirmed.claim);
    assert.equal(snapshot.admission.soldOut, true);
    assert.equal(snapshot.canJoin, false);
    const publicStats = await getPublishedQueueStats(queueDatabase, slug);
    assert.equal(publicStats.canJoin, false);
    assert.equal(publicStats.total, 1);
    assert.equal(JSON.stringify(publicStats).includes(confirmed.claim.referenceCode), false);
    const outsider = await getVisitorQueueSnapshot(queueDatabase, slug, randomUUID());
    assert.equal(outsider.admission.claim, null);
    assert.equal(outsider.admission.offer, null);
    assert.equal(JSON.stringify(outsider).includes(confirmed.claim.referenceCode), false);
    if (fixtureVisitors.length)
      await assert.rejects(joinQueueTransaction(queueDatabase, slug, fixtureVisitors[0]), { status: 409 });
  }));

test("admission allocation rejects stale-snapshot isolation and rolls back before a normal retry", async () =>
  queueFixture(async ({ id, slug }) => {
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await assert.rejects(client.begin("isolation level repeatable read", async tx => {
      await tx`select public.nextin_process_admission(${id}, true)`;
    }), { code: "25001" });
    assert.equal((await client`select id from public.admission_offers where drop_id = ${id}`).length, 0);
    assert.equal((await getVisitorQueueSnapshot(queueDatabase, slug, ownerId)).entry.status, "waiting");
    assert.equal((await processAdmission(queueDatabase, id)).created, 1);
  }));

test("unsupported claim and capacity-edit isolation cannot partially change admission state", async () =>
  admissionFixture(async ({ id, offerId }) => {
    for (const isolation of ["repeatable read", "serializable"]) {
      await assert.rejects(client.begin(`isolation level ${isolation}`, async tx => {
        await tx`select public.nextin_claim_offer(${offerId}, ${ownerId})`;
      }), { code: "25001" });
    }
    assert.equal((await client`select id from public.claims where drop_id = ${id}`).length, 0);
    assert.equal((await getVisitorOffer(queueDatabase, offerId, ownerId)).status, "active");
    await assert.rejects(client.begin("isolation level repeatable read", async tx => {
      await tx`update public.drops set capacity = 2 where id = ${id}`;
    }), { code: "25001" });
    assert.equal((await client`select capacity from public.drops where id = ${id}`)[0].capacity, 1);
    assert.equal((await claimOfferTransaction(queueDatabase, offerId, ownerId)).created, true);
  }));

test("owner metrics count actual offers and durable claims through pause and close", async () =>
  admissionFixture(async ({ id, offerId }) => {
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), {
      total: 1, waiting: 0, activeOffers: 1, confirmedClaims: 0, expiredOffers: 0, availableCapacity: 0, status: "live", canJoin: true,
    });
    await client`update public.drops set status = 'paused' where id = ${id}`;
    assert.equal((await getOwnedQueueStats(queueDatabase, id, ownerId)).activeOffers, 1);
    await claimOfferTransaction(queueDatabase, offerId, ownerId);
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), {
      total: 1, waiting: 0, activeOffers: 0, confirmedClaims: 1, expiredOffers: 0, availableCapacity: 0, status: "paused", canJoin: false,
    });
    await client`update public.drops set status = 'ended' where id = ${id}`;
    const ended = await getOwnedQueueStats(queueDatabase, id, ownerId);
    assert.equal(ended.confirmedClaims, 1);
    assert.equal(ended.availableCapacity, 0);
    assert.equal(ended.expiredOffers, 0);
  }));

test("owner metrics use database deadlines consistently before and after expiry cleanup", async () =>
  admissionFixture(async ({ id }) => {
    await client`select pg_sleep(1.05)`;
    const before = await getOwnedQueueStats(queueDatabase, id, ownerId);
    assert.deepEqual(before, { total: 1, waiting: 0, activeOffers: 0, confirmedClaims: 0, expiredOffers: 1, availableCapacity: 1, status: "live", canJoin: true });
    await processAdmission(queueDatabase, id);
    assert.deepEqual(await getOwnedQueueStats(queueDatabase, id, ownerId), before);
  }, 1));

test("positive capacity reduction cannot invalidate two concurrently confirmed invitations", { skip: !process.env.TEST_DATABASE_URL }, async () =>
  queueFixture(async ({ id, slug }) => {
    await client`update public.drops set capacity = 2 where id = ${id}`;
    await joinQueueTransaction(queueDatabase, slug, ownerId);
    await joinQueueTransaction(queueDatabase, slug, fixtureVisitors[0]);
    await processAdmission(queueDatabase, id);
    const offers = await client`select o.id, e.visitor_id from public.admission_offers o join public.queue_entries e on e.id = o.queue_entry_id where o.drop_id = ${id}`;
    const confirmed = await Promise.all(offers.map(o => claimOfferTransaction(queueDatabase, o.id, o.visitor_id)));
    assert.equal(new Set(confirmed.map(c => c.claim.id)).size, 2);
    await assert.rejects(client.begin(async tx => {
      await tx`select id from public.drops where id = ${id} for update`;
      await tx`update public.drops set capacity = 1 where id = ${id}`;
    }), { code: "23514", constraint_name: "admission_capacity" });
    const stats = await getOwnedQueueStats(queueDatabase, id, ownerId);
    assert.equal(stats.confirmedClaims, 2);
    assert.equal(stats.availableCapacity, 0);
    assert.equal(stats.canJoin, false);
    assert.equal((await client`select capacity from public.drops where id = ${id}`)[0].capacity, 2);
  }));

test("closing and claiming concurrently serialize without reversing a confirmed invitation", async () =>
  admissionFixture(async ({ id, offerId }) => {
    const [claim] = await Promise.all([
      claimOfferTransaction(queueDatabase, offerId, ownerId).then(result => ({ result }), error => ({ status: error.status })),
      client.begin(async tx => {
        await tx`select id from public.drops where id = ${id} for update`;
        await tx`update public.drops set status = 'ended' where id = ${id}`;
        await tx`select public.nextin_process_admission(${id}, false)`;
      }),
    ]);
    const stats = await getOwnedQueueStats(queueDatabase, id, ownerId);
    assert.equal(stats.activeOffers, 0);
    assert.equal(stats.confirmedClaims, claim.result ? 1 : 0);
    assert.equal(stats.expiredOffers, claim.result ? 0 : 1);
    if (claim.result) {
      assert.deepEqual(await claimOfferTransaction(queueDatabase, offerId, ownerId), { ...claim.result, created: false });
    } else assert.equal(claim.status, 409);
  }));
