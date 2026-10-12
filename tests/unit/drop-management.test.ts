import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { countdownParts } from "@/lib/countdown";
const { identity, where, set, returning, rowLock, db, select } = vi.hoisted(
  () => {
    const rowLock = vi.fn();
    const where = vi.fn().mockImplementation(() => ({ for: rowLock }));
    const select = vi
      .fn()
      .mockImplementation(() => ({ from: () => ({ where }) }));
    const returning = vi.fn();
    const set = vi.fn(() => ({ where: () => ({ returning }) }));
    const tx = { select, update: () => ({ set }) };
    return {
      identity: vi.fn(),
      where,
      set,
      returning,
      rowLock,
      select,
      db: vi.fn(() => ({
        transaction: async (run: (value: typeof tx) => unknown) => run(tx),
        select,
      })),
    };
  },
);
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/identity", () => ({ getVerifiedOrganizer: identity }));
vi.mock("@/server/db/client", () => ({ getDatabase: db }));
vi.mock("next/server", () => ({ connection: async () => {} }));
import {
  changeDropState,
  updateDrop,
  getOwnDrop,
  getPublicDrop,
} from "@/server/drops/service";
const id = "a0000000-0000-4000-8000-000000000001";
const owner = "b0000000-0000-4000-8000-000000000001";
const drop = {
  id,
  title: "Test launch",
  description: "",
  slug: "test-launch",
  capacity: 25,
  startsAt: new Date("2030-01-01T12:00:00Z"),
  status: "draft",
  visualTheme: "minimal",
};
const input = {
  title: drop.title,
  description: drop.description,
  slug: drop.slug,
  capacity: drop.capacity,
  startsAt: drop.startsAt.toISOString(),
  visualTheme: drop.visualTheme,
};
beforeEach(() => {
  vi.clearAllMocks();
  identity.mockResolvedValue({ id: owner });
  rowLock.mockResolvedValue([drop]);
  returning.mockResolvedValue([drop]);
});
it("locks the verified owner's row before publishing and never trusts another owner", async () => {
  await changeDropState(id, "publish");
  expect(rowLock).toHaveBeenCalledWith("update");
  const predicate = new PgDialect().sqlToQuery(where.mock.calls[0][0]);
  expect(predicate.params).toEqual([id, owner]);
  expect(predicate.sql).toContain('"drops"."owner_id"');
  rowLock.mockResolvedValue([]);
  await expect(updateDrop(id, input)).rejects.toMatchObject({ status: 404 });
  await expect(changeDropState(id, "publish")).rejects.toMatchObject({
    status: 404,
  });
  expect(set).toHaveBeenCalledTimes(1);
});
it("rejects missing identity on reads and all mutations", async () => {
  identity.mockResolvedValue(null);
  await expect(getOwnDrop(id)).rejects.toMatchObject({ status: 401 });
  await expect(updateDrop(id, {})).rejects.toMatchObject({ status: 401 });
  await expect(changeDropState(id, "publish")).rejects.toMatchObject({
    status: 401,
  });
  expect(db).not.toHaveBeenCalled();
});
it("keeps published URLs stable and ended launches closed", async () => {
  rowLock.mockResolvedValue([{ ...drop, status: "scheduled" }]);
  await expect(
    updateDrop(id, {
      ...input,
      slug: "different",
      startsAt: drop.startsAt.toISOString(),
    }),
  ).rejects.toMatchObject({ status: 400 });
  rowLock.mockResolvedValue([{ ...drop, status: "ended" }]);
  await expect(changeDropState(id, "publish")).rejects.toMatchObject({
    status: 409,
  });
  await expect(
    updateDrop(id, { ...input, startsAt: drop.startsAt.toISOString() }),
  ).rejects.toMatchObject({ status: 409 });
  expect(set).not.toHaveBeenCalled();
});
it("public queries explicitly exclude drafts and private organizer columns", async () => {
  where.mockResolvedValueOnce([]);
  expect(await getPublicDrop("test-launch")).toBeNull();
  const predicate = new PgDialect().sqlToQuery(where.mock.calls[0][0]);
  expect(predicate.params).toEqual(["test-launch", "draft"]);
  const fields = select.mock.calls[0][0];
  expect(fields).not.toHaveProperty("ownerId");
  expect(fields).not.toHaveProperty("id");
});
it("countdown is timezone-aware and never becomes negative", () => {
  expect(
    countdownParts(
      "2030-01-02T12:01:05+00:00",
      Date.parse("2030-01-01T12:00:00Z"),
    ),
  ).toEqual({ total: 86465, days: 1, hours: 0, minutes: 1, seconds: 5 });
  expect(
    countdownParts("2030-01-01T12:00:00Z", Date.parse("2030-01-02T12:00:00Z"))
      .total,
  ).toBe(0);
});
