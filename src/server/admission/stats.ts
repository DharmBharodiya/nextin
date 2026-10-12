import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/server/db/schema";
import { drops, type Drop } from "@/server/db/schema";
import { QueueError } from "./queue";

// Correlated indexed counts keep launch facts and counts in the same SQL snapshot.
// Explicit identifiers preserve the outer reference when Drizzle renders a
// single-table selection; a Column interpolation can lose its table qualifier.
const outerDropId = sql`${sql.identifier("drops")}.${sql.identifier("id")}`;
export const queueCountFields = {
  queueTotal: sql<number>`(select count(*) from public.queue_entries q where q.drop_id = ${outerDropId})`.mapWith(Number),
  queueWaiting: sql<number>`(select count(*) from public.queue_entries q where q.drop_id = ${outerDropId} and q.status = 'waiting')`.mapWith(Number),
  canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp()`,
};
export async function getOwnedQueueStats(database: Pick<PostgresJsDatabase<typeof schema>, "select">, id: string, ownerId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new QueueError(404, "launch_not_found", "Launch not found.");
  const [row] = await database.select({
    ...queueCountFields,
    status: sql<Drop["status"]>`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= statement_timestamp() then 'live'::drop_status else ${drops.status} end`,
  }).from(drops).where(and(eq(drops.id, id), eq(drops.ownerId, ownerId)));
  if (!row) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return { total: row.queueTotal, waiting: row.queueWaiting, status: row.status, canJoin: row.canJoin };
}
