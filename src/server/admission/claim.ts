import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/server/db/schema";
import { admissionOffers, claims, queueEntries, drops } from "@/server/db/schema";
import { QueueError } from "./queue";
import type { AdmissionDatabase } from "./processing";

export type ConfirmedClaim = { id: string; offerId: string; referenceCode: string; confirmedAt: string };
type StoredClaim = { id: string; offer_id: string; reference_code: string; confirmed_at: string };
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export async function claimOfferTransaction(database: AdmissionDatabase, offerId: string, visitorId: string) {
  if (!validId(offerId)) throw new QueueError(404, "offer_not_found", "Offer not found.");
  const [row] = await database.execute<{ result: { code?: string; claim?: StoredClaim; created?: boolean } }>(
    sql`select public.nextin_claim_offer(${offerId}::uuid, ${visitorId}::uuid) as result`,
  );
  const result = row.result;
  if (result.code === "offer_expired") throw new QueueError(410, result.code, "This offer has expired.");
  if (result.code === "launch_closed") throw new QueueError(409, result.code, "This launch is closed.");
  if (!result.claim) throw new QueueError(404, "offer_not_found", "Offer not found.");
  const claim: ConfirmedClaim = {
    id: result.claim.id, offerId: result.claim.offer_id, referenceCode: result.claim.reference_code,
    confirmedAt: new Date(result.claim.confirmed_at).toISOString(),
  };
  return { claim, created: !!result.created };
}

export async function getVisitorOffer(database: Pick<PostgresJsDatabase<typeof schema>, "select">, offerId: string, visitorId: string) {
  if (!validId(offerId)) throw new QueueError(404, "offer_not_found", "Offer not found.");
  const [row] = await database.select({
    id: admissionOffers.id,
    status: sql<"active" | "claimed" | "expired">`case when ${admissionOffers.status} = 'active' and (${admissionOffers.expiresAt} <= statement_timestamp() or ${drops.status} = 'ended') then 'expired'::offer_status else ${admissionOffers.status} end`,
    expiresAt: admissionOffers.expiresAt,
    serverNow: sql<Date>`statement_timestamp()`,
    claim: { id: claims.id, offerId: claims.offerId, referenceCode: claims.referenceCode, confirmedAt: claims.confirmedAt },
  }).from(admissionOffers).innerJoin(queueEntries, eq(queueEntries.id, admissionOffers.queueEntryId))
    .innerJoin(drops, eq(drops.id, admissionOffers.dropId))
    .leftJoin(claims, eq(claims.offerId, admissionOffers.id))
    .where(and(eq(admissionOffers.id, offerId), eq(queueEntries.visitorId, visitorId)));
  if (!row) throw new QueueError(404, "offer_not_found", "Offer not found.");
  return { id: row.id, status: row.status, expiresAt: row.expiresAt.toISOString(),
    serverNow: new Date(row.serverNow).toISOString(),
    claim: row.claim ? { ...row.claim, confirmedAt: row.claim.confirmedAt.toISOString() } : null };
}
