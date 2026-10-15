import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readLaunchJSON, handleLaunchRequest } from "@/server/http";

function streamRequest(stream: ReadableStream<Uint8Array>) {
  const init = { method: "POST", body: stream, duplex: "half", headers: { "Content-Length": "1" } };
  return new Request("http://localhost:3000/api/drops", init);
}

it("accepts JSON exactly at the byte limit", async () => {
  const value = "x".repeat(15998);
  expect(await readLaunchJSON(new Request("http://localhost:3000/api/drops", {
    method: "POST", body: JSON.stringify(value),
  }))).toBe(value);
});

it("cancels an oversized stream early even when Content-Length understates its size", async () => {
  let reads = 0;
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      reads++;
      controller.enqueue(new Uint8Array(9000));
      if (reads === 5) controller.close();
    }, cancel,
  }, { highWaterMark: 0 });
  await expect(readLaunchJSON(streamRequest(stream))).rejects.toMatchObject({
    status: 400, message: "Launch details are too long.",
  });
  expect(cancel).toHaveBeenCalledOnce();
  expect(reads).toBeLessThan(5);
});

it("counts UTF-8 bytes rather than JavaScript character length", async () => {
  const body = JSON.stringify("é".repeat(9000));
  expect(body.length).toBeLessThan(16000);
  await expect(readLaunchJSON(new Request("http://localhost:3000/api/drops", {
    method: "POST", body,
  }))).rejects.toMatchObject({ status: 400, message: "Launch details are too long." });
});

it("preserves valid multibyte text split between stream chunks", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ title: "café" }));
  const split = bytes.indexOf(0xc3) + 1;
  const stream = new ReadableStream<Uint8Array>({ start(controller) {
    controller.enqueue(bytes.slice(0, split));
    controller.enqueue(bytes.slice(split));
    controller.close();
  } });
  expect(await readLaunchJSON(streamRequest(stream))).toEqual({ title: "café" });
});

it("rejects malformed UTF-8 instead of silently replacing it", async () => {
  const stream = new ReadableStream<Uint8Array>({ start(controller) {
    controller.enqueue(new Uint8Array([0x22, 0xc3, 0x28, 0x22]));
    controller.close();
  } });
  await expect(readLaunchJSON(streamRequest(stream))).rejects.toMatchObject({
    status: 400, message: "Invalid launch details.",
  });
});

it("sanitizes parser errors without echoing submitted data", async () => {
  const request = new Request("http://localhost:3000/api/drops", { method: "POST", body: '{"private-fixture-value":' });
  const response = await handleLaunchRequest(async () => Response.json(await readLaunchJSON(request)));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Invalid launch details." });
  expect(response.headers.get("cache-control")).toContain("no-store");
});

it("sanitizes stream failures and releases the reader lock", async () => {
  const stream = new ReadableStream<Uint8Array>({ pull(controller) {
    controller.error(new Error("private transport diagnostic"));
  } });
  await expect(readLaunchJSON(streamRequest(stream))).rejects.toMatchObject({
    status: 400, message: "Invalid launch details.",
  });
  expect(stream.locked).toBe(false);
});

it("rejects an absent request body with a validation error", async () => {
  await expect(readLaunchJSON(new Request("http://localhost:3000/api/drops", {
    method: "POST",
  }))).rejects.toMatchObject({ status: 400, message: "Invalid launch details." });
});
