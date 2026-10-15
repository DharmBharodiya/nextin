import { getMyOffer } from "@/server/admission/claim-service";
import { handleQueueRequest, rejectQueueQuery } from "@/server/admission/http";
import { privateJSON } from "@/server/http";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleQueueRequest(async () => {
    rejectQueueQuery(request);
    return privateJSON({ offer: await getMyOffer((await params).id) });
  });
}
