import { joinQueue, getMyQueueStatus } from "@/server/admission/service";
import { handleQueueRequest, rejectQueueQuery, readQueueJSON } from "@/server/admission/http";
import { privateJSON, verifyMutationOrigin } from "@/server/http";
type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Context) {
  return handleQueueRequest(async () => {
    rejectQueueQuery(request);
    return privateJSON({ queue: await getMyQueueStatus((await params).slug) });
  });
}
export async function POST(request: Request, { params }: Context) {
  return handleQueueRequest(async () => {
    verifyMutationOrigin(request);
    rejectQueueQuery(request);
    const result = await joinQueue((await params).slug, await readQueueJSON(request));
    return privateJSON(result, result.created ? 201 : 200);
  });
}
