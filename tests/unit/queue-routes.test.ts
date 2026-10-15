import { beforeEach, expect, it, vi } from "vitest";
const { visitor, organizer, database, join, snapshot, stats, ownedStats } = vi.hoisted(() => ({
  visitor: vi.fn(), database: vi.fn(() => ({ fixture: true })),
  organizer: vi.fn(), join: vi.fn(), snapshot: vi.fn(), stats: vi.fn(), ownedStats: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/identity", () => ({ getVerifiedVisitor: visitor, getVerifiedOrganizer: organizer }));
vi.mock("@/server/admission/stats", () => ({ queueCountFields: {}, getOwnedQueueStats: ownedStats }));
vi.mock("@/server/db/client", () => ({ getDatabase: database }));
vi.mock("@/server/admission/processing", () => ({ processForVisitor: vi.fn() }));
vi.mock("@/server/admission/queue", async (original) => ({
  ...(await original<typeof import("@/server/admission/queue")>()),
  joinQueueTransaction: join, getVisitorQueueSnapshot: snapshot, getPublishedQueueStats: stats,
}));
import { GET, POST } from "@/app/api/queue/[slug]/route";
import { GET as GET_STATS } from "@/app/api/queue/[slug]/stats/route";
import { GET as GET_OWNER_STATS } from "@/app/api/drops/[id]/queue/route";
import { QueueError } from "@/server/admission/queue";
import { joinQueue, getMyQueueStatus } from "@/server/admission/service";

const context = { params: Promise.resolve({ slug: "test-launch" }) };
const queue = { drop: { slug: "test-launch", status: "live" }, entry: { id: "own-entry", entryNumber: 4, status: "waiting" }, waitingAhead: 3, canJoin: true };
function request(body = "{}", origin: string | null = "http://localhost:3000", path = "/api/queue/test-launch") {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}) }, body,
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "http://localhost:3000");
  visitor.mockResolvedValue({ id: "server-verified-visitor" });
  organizer.mockResolvedValue({ id: "server-verified-owner" });
  ownedStats.mockResolvedValue({ total: 4, waiting: 1, activeOffers: 1, confirmedClaims: 1, expiredOffers: 1, availableCapacity: 2, canJoin: true, status: "live" });
  join.mockResolvedValue({ created: true, entry: queue.entry });
  snapshot.mockResolvedValue(queue);
  stats.mockResolvedValue({ slug: "test-launch", total: 4, waiting: 4, canJoin: true, status: "live" });
});
it("requires a verified session before reading or joining, including direct domain calls", async () => {
  visitor.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost:3000/api/queue/test-launch"), context)).status).toBe(401);
  expect((await POST(request(), context)).status).toBe(401);
  await expect(joinQueue("test-launch", {})).rejects.toMatchObject({ status: 401 });
  await expect(getMyQueueStatus("test-launch")).rejects.toMatchObject({ status: 401 });
  expect(database).not.toHaveBeenCalled();
});
it.each(["https://attacker.test", null])("rejects wrong/missing mutation Origin %s", async (origin) => {
  expect((await POST(request("{}", origin), context)).status).toBe(403);
  expect(join).not.toHaveBeenCalled();
});
it.each(['{"visitorId":"someone-else"}', '{"entryNumber":1}', '{"status":"admitted"}', "[]", "null", "bad-json", " ".repeat(1025)])("rejects invalid/injected joining payload %s", async (body) => {
  expect((await POST(request(body), context)).status).toBe(400);
  expect(join).not.toHaveBeenCalled();
});
it("only passes the server's verified identity and returns a private real snapshot", async () => {
  const response = await POST(request(), context);
  expect(response.status).toBe(201);
  expect(join).toHaveBeenCalledWith({ fixture: true }, "test-launch", "server-verified-visitor");
  expect(snapshot).toHaveBeenCalledWith({ fixture: true }, "test-launch", "server-verified-visitor");
  expect(await response.json()).toEqual({ queue, created: true });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("vary")).toBe("Cookie");
  join.mockResolvedValue({ created: false, entry: queue.entry });
  const retry = await POST(request(), context);
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ queue, created: false });
});
it("rejects status identity injection and returns the verified visitor's snapshot", async () => {
  const injected = await GET(new Request("http://localhost:3000/api/queue/test-launch?visitorId=other"), context);
  expect(injected.status).toBe(400);
  expect(snapshot).not.toHaveBeenCalled();
  const response = await GET(new Request("http://localhost:3000/api/queue/test-launch"), context);
  expect(await response.json()).toEqual({ queue });
  expect(response.headers.get("cache-control")).toContain("no-store");
});
it("returns null for a visitor who has not joined", async () => {
  snapshot.mockResolvedValue({ ...queue, entry: null, waitingAhead: null });
  const response = await GET(new Request("http://localhost:3000/api/queue/test-launch"), context);
  expect((await response.json()).queue.entry).toBeNull();
});
it("preserves domain status codes while sanitizing unexpected database errors", async () => {
  for (const status of [404, 409]) {
    join.mockRejectedValue(new QueueError(status, "queue_not_open", "Launch unavailable."));
    expect((await POST(request(), context)).status).toBe(status);
  }
  join.mockRejectedValue({ cause: { code: "23505", detail: "private database diagnostic" } });
  const response = await POST(request(), context);
  expect(response.status).toBe(503);
  expect(JSON.stringify(await response.json())).not.toContain("private database diagnostic");
});
it("public statistics require no session and expose aggregates rather than participants", async () => {
  visitor.mockResolvedValue(null);
  const response = await GET_STATS(new Request("http://localhost:3000/api/queue/test-launch/stats"), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ stats: { slug: "test-launch", total: 4, waiting: 4, canJoin: true, status: "live" } });
  expect(visitor).not.toHaveBeenCalled();
  stats.mockRejectedValue(new QueueError(404, "launch_not_found", "Launch not found."));
  expect((await GET_STATS(new Request("http://localhost:3000/api/queue/test-launch/stats"), context)).status).toBe(404);
});
it("owner statistics bind the server's identity and protect access and cache headers", async () => {
  const params = { params: Promise.resolve({ id: "a0000000-0000-4000-8000-000000000001" }) };
  const url = "http://localhost:3000/api/drops/a0000000-0000-4000-8000-000000000001/queue";
  organizer.mockResolvedValue(null);
  expect((await GET_OWNER_STATS(new Request(url), params)).status).toBe(401);
  expect(ownedStats).not.toHaveBeenCalled();
  organizer.mockResolvedValue({ id: "server-verified-owner" });
  const response = await GET_OWNER_STATS(new Request(url), params);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ stats: { total: 4, waiting: 1, activeOffers: 1, confirmedClaims: 1, expiredOffers: 1, availableCapacity: 2, canJoin: true, status: "live" } });
  expect(ownedStats).toHaveBeenCalledWith({ fixture: true }, "a0000000-0000-4000-8000-000000000001", "server-verified-owner");
  ownedStats.mockRejectedValue(new QueueError(404, "launch_not_found", "Launch not found."));
  expect((await GET_OWNER_STATS(new Request(url), params)).status).toBe(404);
  expect((await GET_OWNER_STATS(new Request(`${url}?ownerId=another-owner`), params)).status).toBe(400);
});
