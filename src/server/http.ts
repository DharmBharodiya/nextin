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
  const raw = await request.text();
  if (raw.length > 16000)
    throw new LaunchError(400, "Launch details are too long.");
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new LaunchError(400, "Invalid launch details.");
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
