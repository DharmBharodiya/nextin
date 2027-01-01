import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/server/db/schema";
import { drops, queueEntries, admissionOffers, claims, type QueueEntry } from "@/server/db/schema";
import {
  queueSlugSchema,
  type QueueSnapshot,
  type VisitorQueueEntry,
} from "@/lib/queue";

type Database = Pick<PostgresJsDatabase<typeof schema>, "execute" | "select">;
export class QueueError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function validSlug(slug: string) {
  if (!queueSlugSchema.safeParse(slug).success)
    throw new QueueError(404, "launch_not_found", "Launch not found.");
}
export function serializeQueueEntry(
  entry: Pick<QueueEntry, "id" | "entryNumber" | "status" | "joinedAt">,
): VisitorQueueEntry {
  return {
    id: entry.id,
    entryNumber: entry.entryNumber,
    status: entry.status,
    joinedAt: entry.joinedAt.toISOString(),
  };
}

// Internal server primitive. The request boundary must derive visitorId from verified Auth.
// One PostgreSQL call keeps READ COMMITTED drop locking off the network round-trip path.
export async function joinQueueTransaction(
  database: Pick<Database, "execute">,
  slug: string,
  visitorId: string,
) {
  validSlug(slug);
  type StoredEntry = { id: string; entry_number: number; status: QueueEntry["status"]; joined_at: string };
  const [row] = await database.execute<{ result: { code?: string; entry?: StoredEntry; created?: boolean } }>(
    sql`select public.nextin_join_queue(${slug}::text, ${visitorId}::uuid) as result`,
  );
  const result = row?.result;
  if (result?.code === "launch_not_found") throw new QueueError(404, result.code, "Launch not found.");
  if (result?.code === "queue_not_open") throw new QueueError(409, result.code, "This launch is not accepting new queue entries.");
  if (result?.code === "queue_limit") throw new QueueError(409, result.code, "This queue cannot accept more entries.");
  if (!result?.entry || typeof result.created !== "boolean") throw new Error("Invalid queue join result");
  const entry = result.entry;
  return { entry: serializeQueueEntry({ id: entry.id, entryNumber: entry.entry_number,
    status: entry.status, joinedAt: new Date(entry.joined_at) }), created: result.created };
}

// One SQL statement keeps launch, own entry, and ahead count in one consistent snapshot.
export async function getVisitorQueueSnapshot(
  database: Database,
  slug: string,
  visitorId: string,
): Promise<QueueSnapshot> {
  validSlug(slug);
  const [row] = await database.select({
    drop: {
      slug: drops.slug,
      title: drops.title,
      capacity: drops.capacity,
      startsAt: drops.startsAt,
      status: sql<QueueSnapshot["drop"]["status"]>`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= statement_timestamp() then 'live'::drop_status else ${drops.status} end`,
      visualTheme: drops.visualTheme,
    },
    canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp() and (select count(*) from public.claims c where c.drop_id = ${drops.id}) < ${drops.capacity}`,
    entry: {
      id: queueEntries.id,
      entryNumber: queueEntries.entryNumber,
      status: sql<QueueEntry["status"]>`case when ${queueEntries.status} = 'offered' and (${admissionOffers.expiresAt} <= statement_timestamp() or ${drops.status} = 'ended') then 'expired'::queue_status else ${queueEntries.status} end`,
      joinedAt: queueEntries.joinedAt,
    },
    waitingAhead: sql<number>`(select count(*) from public.queue_entries ahead where ahead.drop_id = ${drops.id} and ahead.status = 'waiting' and ahead.entry_number < ${queueEntries.entryNumber})`.mapWith(Number),
    serverNow: sql<string>`statement_timestamp()`,
    soldOut: sql<boolean>`(select count(*) from public.claims c where c.drop_id = ${drops.id}) >= ${drops.capacity}`,
    offer: { id: admissionOffers.id,
      status: sql<"active" | "claimed" | "expired">`case when ${admissionOffers.status} = 'active' and (${admissionOffers.expiresAt} <= statement_timestamp() or ${drops.status} = 'ended') then 'expired'::offer_status else ${admissionOffers.status} end`,
      expiresAt: admissionOffers.expiresAt },
    claim: { id: claims.id, offerId: claims.offerId, referenceCode: claims.referenceCode, confirmedAt: claims.confirmedAt },
  }).from(drops).leftJoin(
    queueEntries,
    and(eq(queueEntries.dropId, drops.id), eq(queueEntries.visitorId, visitorId)),
  )
    .leftJoin(admissionOffers, and(eq(admissionOffers.queueEntryId, queueEntries.id), sql`${admissionOffers.id} = (select latest.id from public.admission_offers latest where latest.queue_entry_id = ${queueEntries.id} order by latest.created_at desc, latest.id desc limit 1)`))
    .leftJoin(claims, eq(claims.queueEntryId, queueEntries.id))
    .where(and(eq(drops.slug, slug), ne(drops.status, "draft")));
  if (!row) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return {
    drop: { ...row.drop, startsAt: row.drop.startsAt.toISOString() },
    canJoin: row.canJoin,
    entry: row.entry ? serializeQueueEntry(row.entry) : null,
    waitingAhead: row.entry ? row.waitingAhead : null,
    admission: { serverNow: new Date(row.serverNow).toISOString(), soldOut: row.soldOut,
      offer: row.offer ? { ...row.offer, expiresAt: row.offer.expiresAt.toISOString() } : null,
      claim: row.claim ? { ...row.claim, confirmedAt: row.claim.confirmedAt.toISOString() } : null },
  };
}

export async function getPublishedQueueStats(database: Database, slug: string) {
  validSlug(slug);
  const [stats] = await database.select({
    slug: drops.slug,
    status: sql<QueueSnapshot["drop"]["status"]>`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= statement_timestamp() then 'live'::drop_status else ${drops.status} end`,
    canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp() and (select count(*) from public.claims c where c.drop_id = ${drops.id}) < ${drops.capacity}`,
    total: sql<number>`count(${queueEntries.id})`.mapWith(Number),
    waiting: sql<number>`count(${queueEntries.id}) filter (where ${queueEntries.status} = 'waiting')`.mapWith(Number),
  }).from(drops).leftJoin(queueEntries, eq(queueEntries.dropId, drops.id))
    .where(and(eq(drops.slug, slug), ne(drops.status, "draft")))
    .groupBy(drops.id);
  if (!stats) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return stats;
}
