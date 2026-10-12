import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connectDatabase } from "../../scripts/database.mjs";

let client;
let ownerId;
const rollback = Symbol("rollback-test-data");
before(async () => {
  try {
    if (process.env.TEST_DATABASE_URL) {
      const url = new URL(process.env.TEST_DATABASE_URL);
      if (!process.env.CI || !["localhost", "127.0.0.1"].includes(url.hostname))
        throw new Error("Fixtures require disposable local CI PostgreSQL.");
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
      process.env.MIGRATION_DATABASE_URL = process.env.TEST_DATABASE_URL;
      client = connectDatabase();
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
    } else {
      client = connectDatabase({ migration: true });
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
  } catch {
    throw new Error(
      "Database test setup failed; configuration and credentials omitted.",
    );
  }
});
after(async () => {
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
