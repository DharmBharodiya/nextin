import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/server/db/schema";
import { drops, queueEntries, type QueueEntry } from "@/server/db/schema";
import {
  queueSlugSchema,
  type QueueSnapshot,
  type VisitorQueueEntry,
} from "@/lib/queue";

type Database = Pick<PostgresJsDatabase<typeof schema>, "transaction" | "select">;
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
// READ COMMITTED + the drop row lock serializes join and organizer state changes.
export async function joinQueueTransaction(
  database: Database,
  slug: string,
  visitorId: string,
) {
  validSlug(slug);
  return database.transaction(async (tx) => {
    const [drop] = await tx
      .select({ id: drops.id, nextEntryNumber: drops.nextEntryNumber })
      .from(drops)
      .where(and(eq(drops.slug, slug), ne(drops.status, "draft")))
      .for("update");
    if (!drop) throw new QueueError(404, "launch_not_found", "Launch not found.");

    // Check AFTER taking the shared per-drop lock and BEFORE advancing the counter.
    // A retry stays idempotent when the organizer has paused or ended the launch.
    const [existing] = await tx.select().from(queueEntries).where(
      and(eq(queueEntries.dropId, drop.id), eq(queueEntries.visitorId, visitorId)),
    );
    if (existing) return { entry: serializeQueueEntry(existing), created: false };

    // Evaluate database wall time after lock acquisition, not the transaction's start time.
    const [eligibility] = await tx.select({
      open: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= clock_timestamp()`,
    }).from(drops).where(eq(drops.id, drop.id));
    if (!eligibility.open)
      throw new QueueError(
        409,
        "queue_not_open",
        "This launch is not accepting new queue entries.",
      );
    if (drop.nextEntryNumber >= 2147483647)
      throw new QueueError(409, "queue_limit", "This queue cannot accept more entries.");

    await tx.update(drops)
      .set({ nextEntryNumber: drop.nextEntryNumber + 1 })
      .where(eq(drops.id, drop.id));
    const [entry] = await tx.insert(queueEntries)
      .values({
        dropId: drop.id,
        visitorId,
        entryNumber: drop.nextEntryNumber,
        status: "waiting",
      })
      .returning();
    return { entry: serializeQueueEntry(entry), created: true };
  }, { isolationLevel: "read committed" });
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
    canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp()`,
    entry: {
      id: queueEntries.id,
      entryNumber: queueEntries.entryNumber,
      status: queueEntries.status,
      joinedAt: queueEntries.joinedAt,
    },
    waitingAhead: sql<number>`(select count(*) from public.queue_entries ahead where ahead.drop_id = ${drops.id} and ahead.status = 'waiting' and ahead.entry_number < ${queueEntries.entryNumber})`.mapWith(Number),
  }).from(drops).leftJoin(
    queueEntries,
    and(eq(queueEntries.dropId, drops.id), eq(queueEntries.visitorId, visitorId)),
  )
    .where(and(eq(drops.slug, slug), ne(drops.status, "draft")));
  if (!row) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return {
    drop: { ...row.drop, startsAt: row.drop.startsAt.toISOString() },
    canJoin: row.canJoin,
    entry: row.entry ? serializeQueueEntry(row.entry) : null,
    waitingAhead: row.entry ? row.waitingAhead : null,
  };
}

export async function getPublishedQueueStats(database: Database, slug: string) {
  validSlug(slug);
  const [stats] = await database.select({
    slug: drops.slug,
    status: sql<QueueSnapshot["drop"]["status"]>`case when ${drops.status} = 'scheduled' and ${drops.startsAt} <= statement_timestamp() then 'live'::drop_status else ${drops.status} end`,
    canJoin: sql<boolean>`${drops.status} in ('scheduled', 'live') and ${drops.startsAt} <= statement_timestamp()`,
    total: sql<number>`count(${queueEntries.id})`.mapWith(Number),
    waiting: sql<number>`count(${queueEntries.id}) filter (where ${queueEntries.status} = 'waiting')`.mapWith(Number),
  }).from(drops).leftJoin(queueEntries, eq(queueEntries.dropId, drops.id))
    .where(and(eq(drops.slug, slug), ne(drops.status, "draft")))
    .groupBy(drops.id);
  if (!stats) throw new QueueError(404, "launch_not_found", "Launch not found.");
  return stats;
}
