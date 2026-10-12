import { getOwnDrop, updateDrop } from "@/server/drops/service";
import {
  handleLaunchRequest,
  privateJSON,
  readLaunchJSON,
  verifyMutationOrigin,
} from "@/server/http";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  return handleLaunchRequest(async () =>
    privateJSON({ drop: await getOwnDrop((await params).id) }),
  );
}
export async function PATCH(request: Request, { params }: Context) {
  return handleLaunchRequest(async () => {
    verifyMutationOrigin(request);
    return privateJSON({
      drop: await updateDrop((await params).id, await readLaunchJSON(request)),
    });
  });
}
