import { getOwnQueueStats } from "@/server/admission/service";
import { handleQueueRequest, rejectQueueQuery } from "@/server/admission/http";
import { privateJSON } from "@/server/http";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleQueueRequest(async () => {
    rejectQueueQuery(request);
    return privateJSON({ stats: await getOwnQueueStats((await params).id) });
  });
}
