import "server-only";
import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/server/db/schema";
import { QueueError } from "./queue";

export type AdmissionDatabase = Pick<PostgresJsDatabase<typeof schema>, "execute">;
export type ProcessingResult = { created: number; expired: number; available: number };
// Internal trusted primitive: request boundaries verify identity/ownership first.
// The SQL function is one atomic statement, including when called by Supabase Cron.
export async function processAdmission(database: AdmissionDatabase, dropId: string, allocate = true) {
  const [row] = await database.execute<{ result: ProcessingResult & { code?: string } }>(
    sql`select public.nextin_process_admission(${dropId}::uuid, ${allocate}) as result`,
  );
  if (row.result.code) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return row.result as ProcessingResult;
}

// Only a verified visitor with an existing entry can trigger lazy processing.
// This never creates queue membership or accepts a browser-provided identity.
export async function processForVisitor(database: AdmissionDatabase, slug: string, visitorId: string) {
  await database.execute(sql`select public.nextin_process_admission(d.id, true)
    from public.drops d where d.slug = ${slug} and d.status <> 'draft'
      and exists (select 1 from public.queue_entries e where e.drop_id = d.id and e.visitor_id = ${visitorId}::uuid)`);
}
