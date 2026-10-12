import { getPublicQueueStats } from "@/server/admission/service";
import { handleQueueRequest, rejectQueueQuery } from "@/server/admission/http";
import { privateJSON } from "@/server/http";
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handleQueueRequest(async () => {
    rejectQueueQuery(request);
    return privateJSON({ stats: await getPublicQueueStats((await params).slug) });
  });
}
