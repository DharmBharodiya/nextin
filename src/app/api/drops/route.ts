import { createDrop, listOwnDrops } from "@/server/drops/service";
import {
  handleLaunchRequest,
  privateJSON,
  readLaunchJSON,
  verifyMutationOrigin,
} from "@/server/http";
export async function GET() {
  return handleLaunchRequest(async () =>
    privateJSON({ drops: await listOwnDrops() }),
  );
}
export async function POST(request: Request) {
  return handleLaunchRequest(async () => {
    verifyMutationOrigin(request);
    return privateJSON(
      { drop: await createDrop(await readLaunchJSON(request)) },
      201,
    );
  });
}
