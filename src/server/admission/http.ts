import "server-only";
import { QueueError } from "./queue";
import { LaunchError } from "@/server/drops/service";
import { privateJSON } from "@/server/http";

export function rejectQueueQuery(request: Request) {
  if (new URL(request.url).search)
    throw new QueueError(400, "invalid_request", "Queue requests do not accept identity or entry parameters.");
}

export async function readQueueJSON(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || ""))
    throw new QueueError(400, "invalid_request", "Send an empty JSON object to join.");
  const reader = request.body?.getReader();
  if (!reader) throw new QueueError(400, "invalid_request", "Send an empty JSON object to join.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 1024) {
        await reader.cancel();
        throw new QueueError(400, "invalid_request", "Queue request is too large.");
      }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch (error) {
    if (error instanceof QueueError) throw error;
    throw new QueueError(400, "invalid_request", "Send an empty JSON object to join.");
  } finally { reader.releaseLock(); }
}

export async function handleQueueRequest(run: () => Promise<Response>) {
  try { return await run(); }
  catch (error) {
    if (error instanceof QueueError)
      return privateJSON({ error: error.message, code: error.code }, error.status);
    if (error instanceof LaunchError)
      return privateJSON({ error: error.message, code: "invalid_origin" }, error.status);
    return privateJSON({ error: "Queue updates are temporarily unavailable. Please try again.", code: "unavailable" }, 503);
  }
}
