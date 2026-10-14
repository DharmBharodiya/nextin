import { claimMyOffer } from "@/server/admission/claim-service";
import { handleQueueRequest, readQueueJSON, rejectQueueQuery } from "@/server/admission/http";
import { privateJSON, verifyMutationOrigin } from "@/server/http";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleQueueRequest(async () => {
    verifyMutationOrigin(request);
    rejectQueueQuery(request);
    const result = await claimMyOffer((await params).id, await readQueueJSON(request));
    return privateJSON(result, result.created ? 201 : 200);
  });
}
