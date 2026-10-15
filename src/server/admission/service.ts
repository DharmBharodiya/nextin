import "server-only";
import { getVerifiedVisitor, getVerifiedOrganizer } from "@/lib/auth/identity";
import { queueJoinSchema } from "@/lib/queue";
import { getDatabase } from "@/server/db/client";
import { getOwnedQueueStats } from "./stats";
import { processForVisitor } from "./processing";
import {
  getVisitorQueueSnapshot,
  getPublishedQueueStats,
  joinQueueTransaction,
  QueueError,
} from "./queue";

async function visitor() {
  const identity = await getVerifiedVisitor();
  if (!identity)
    throw new QueueError(401, "auth_required", "Sign in with a verified email to view your place.");
  return identity;
}

export async function joinQueue(slug: string, input: unknown) {
  const identity = await visitor();
  if (!queueJoinSchema.safeParse(input).success)
    throw new QueueError(400, "invalid_request", "Joining does not accept visitor IDs or queue numbers.");
  const database = getDatabase();
  const result = await joinQueueTransaction(database, slug, identity.id);
  await processForVisitor(database, slug, identity.id);
  const queue = await getVisitorQueueSnapshot(database, slug, identity.id);
  return { queue, created: result.created };
}
export async function getMyQueueStatus(slug: string) {
  const identity = await visitor();
  const database = getDatabase();
  await processForVisitor(database, slug, identity.id);
  return getVisitorQueueSnapshot(database, slug, identity.id);
}
export async function getPublicQueueStats(slug: string) {
  return getPublishedQueueStats(getDatabase(), slug);
}
export async function getOwnQueueStats(id: string) {
  const owner = await getVerifiedOrganizer();
  if (!owner) throw new QueueError(401, "auth_required", "Sign in to view your launch statistics.");
  return getOwnedQueueStats(getDatabase(), id, owner.id);
}
