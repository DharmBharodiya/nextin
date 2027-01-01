import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
vi.mock("server-only", () => ({}));
import { joinQueueTransaction } from "@/server/admission/queue";

const execute = vi.fn();
const visitorId = "00000000-0000-4000-8000-000000000001";
const entry = { id: "00000000-0000-4000-8000-000000000002", entry_number: 7,
  status: "waiting", joined_at: "2026-11-16T14:00:00+05:30" };
beforeEach(() => execute.mockReset());

it.each([true, false])("returns a minimal stable membership for created=%s using one bound database call", async created => {
  execute.mockResolvedValue([{ result: { entry, created } }]);
  expect(await joinQueueTransaction({ execute }, "test-launch", visitorId)).toEqual({ created,
    entry: { id: entry.id, entryNumber: 7, status: "waiting", joinedAt: "2026-11-16T08:30:00.000Z" } });
  expect(execute).toHaveBeenCalledOnce();
  expect(new PgDialect().sqlToQuery(execute.mock.calls[0][0]).params).toEqual(["test-launch", visitorId]);
});
it.each([["launch_not_found", 404], ["queue_not_open", 409], ["queue_limit", 409]])(
  "preserves the public error contract for %s", async (code, status) => {
    execute.mockResolvedValue([{ result: { code } }]);
    await expect(joinQueueTransaction({ execute }, "test-launch", visitorId)).rejects.toMatchObject({ code, status });
  });
it("rejects invalid slugs before database access and fails closed on missing database results", async () => {
  await expect(joinQueueTransaction({ execute }, "bad/slug", visitorId)).rejects.toMatchObject({ status: 404 });
  expect(execute).not.toHaveBeenCalled();
  for (const result of [[], [{ result: {} }], [{ result: { entry } }]]) {
    execute.mockResolvedValue(result);
    await expect(joinQueueTransaction({ execute }, "test-launch", visitorId)).rejects.toThrow("Invalid queue join result");
  }
});
