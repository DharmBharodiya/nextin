import "server-only";
import { getVerifiedVisitor } from "@/lib/auth/identity";
import { queueJoinSchema } from "@/lib/queue";
import { getDatabase } from "@/server/db/client";
import { QueueError } from "./queue";
import { claimOfferTransaction, getVisitorOffer } from "./claim";
async function recipient() {
  const identity = await getVerifiedVisitor();
  if (!identity) throw new QueueError(401, "auth_required", "Sign in with a verified email to claim your invitation.");
  return identity;
}
export async function claimMyOffer(id: string, input: unknown) {
  const visitor = await recipient();
  if (!queueJoinSchema.safeParse(input).success)
    throw new QueueError(400, "invalid_request", "Claiming does not accept identities or claim references.");
  return claimOfferTransaction(getDatabase(), id, visitor.id);
}
export async function getMyOffer(id: string) {
  const visitor = await recipient();
  return getVisitorOffer(getDatabase(), id, visitor.id);
}
