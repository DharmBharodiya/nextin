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
const outerDropStatus = sql`${sql.identifier("drops")}.${sql.identifier("status")}`;
const activeOffers = sql<number>`(select count(*) from public.admission_offers o where o.drop_id = ${outerDropId} and o.status = 'active' and o.expires_at > statement_timestamp() and ${outerDropStatus} <> 'ended')`;
const confirmedClaims = sql<number>`(select count(*) from public.claims c where c.drop_id = ${outerDropId})`;
export const queueCountFields = {
  queueTotal: sql<number>`(select count(*) from public.queue_entries q where q.drop_id = ${outerDropId})`.mapWith(Number),
  queueWaiting: sql<number>`(select count(*) from public.queue_entries q where q.drop_id = ${outerDropId} and q.status = 'waiting')`.mapWith(Number),
  queueActiveOffers: activeOffers.mapWith(Number),
  queueConfirmedClaims: confirmedClaims.mapWith(Number),
  queueExpiredOffers: sql<number>`(select count(*) from public.admission_offers o where o.drop_id = ${outerDropId} and (o.status = 'expired' or (o.status = 'active' and (o.expires_at <= statement_timestamp() or ${outerDropStatus} = 'ended'))))`.mapWith(Number),
  queueAvailableCapacity: sql<number>`greatest(0, ${drops.capacity} - ${activeOffers} - ${confirmedClaims})`.mapWith(Number),
  canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp() and ${confirmedClaims} < ${drops.capacity}`,
};
export type QueueCountRow = {
  queueTotal: number; queueWaiting: number; queueActiveOffers: number;
  queueConfirmedClaims: number; queueExpiredOffers: number; queueAvailableCapacity: number;
  canJoin: boolean;
};
export function queueMetrics(row: QueueCountRow) {
  return { total: row.queueTotal, waiting: row.queueWaiting, activeOffers: row.queueActiveOffers,
    confirmedClaims: row.queueConfirmedClaims, expiredOffers: row.queueExpiredOffers,
    availableCapacity: row.queueAvailableCapacity };
}
export async function getOwnedQueueStats(database: Pick<PostgresJsDatabase<typeof schema>, "select">, id: string, ownerId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new QueueError(404, "launch_not_found", "Launch not found.");
  const [row] = await database.select({
    ...queueCountFields,
    status: sql<Drop["status"]>`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= statement_timestamp() then 'live'::drop_status else ${drops.status} end`,
  }).from(drops).where(and(eq(drops.id, id), eq(drops.ownerId, ownerId)));
  if (!row) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return { ...queueMetrics(row), status: row.status, canJoin: row.canJoin };
}
