import { changeDropState, LaunchError } from "@/server/drops/service";
import {
  handleLaunchRequest,
  privateJSON,
  verifyMutationOrigin,
} from "@/server/http";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; action: string }> },
) {
  return handleLaunchRequest(async () => {
    verifyMutationOrigin(request);
    const { id, action } = await params;
    if (action !== "publish" && action !== "pause" && action !== "close")
      throw new LaunchError(404, "Action not found.");
    return privateJSON({ drop: await changeDropState(id, action) });
  });
}
