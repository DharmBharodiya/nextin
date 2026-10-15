import "server-only";
import { getAppOrigin } from "@/server/config";
import { LaunchError } from "@/server/drops/service";
export function privateJSON(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}
export function verifyMutationOrigin(request: Request) {
  if (request.headers.get("origin") !== getAppOrigin())
    throw new LaunchError(403, "Open Nextin and try again.");
}
export async function readLaunchJSON(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new LaunchError(400, "Invalid launch details.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 16000) {
        await reader.cancel();
        throw new LaunchError(400, "Launch details are too long.");
      }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch (error) {
    if (error instanceof LaunchError) throw error;
    throw new LaunchError(400, "Invalid launch details.");
  } finally {
    reader.releaseLock();
  }
}
export async function handleLaunchRequest(run: () => Promise<Response>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof LaunchError)
      return privateJSON(
        { error: error.message, fieldErrors: error.fieldErrors },
        error.status,
      );
    const code =
      (error as { code?: string; cause?: { code?: string } })?.cause?.code ||
      (error as { code?: string })?.code;
    const constraint = (error as { constraint_name?: string; cause?: { constraint_name?: string } })?.cause?.constraint_name
      || (error as { constraint_name?: string })?.constraint_name;
    if (code === "23514" && constraint === "admission_capacity")
      return privateJSON({ error: "Capacity cannot be lower than reserved and confirmed invitations.",
        fieldErrors: { capacity: "Refresh the launch and keep its occupied invitations covered." } }, 409);
    if (code === "23505")
      return privateJSON(
        {
          error: "That public URL is already in use.",
          fieldErrors: { slug: "Choose another URL." },
        },
        409,
      );
    return privateJSON(
      { error: "Your launches are temporarily unavailable. Please try again." },
      503,
    );
  }
}
