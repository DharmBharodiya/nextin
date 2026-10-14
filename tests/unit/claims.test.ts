import { beforeEach, expect, it, vi } from "vitest";
const { visitor, database, claim, offer } = vi.hoisted(() => ({
  visitor: vi.fn(), database: vi.fn(() => ({ fixture: true })), claim: vi.fn(), offer: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/identity", () => ({ getVerifiedVisitor: visitor }));
vi.mock("@/server/db/client", () => ({ getDatabase: database }));
vi.mock("@/server/admission/claim", () => ({ claimOfferTransaction: claim, getVisitorOffer: offer }));
import { POST } from "@/app/api/offers/[id]/claim/route";
import { GET } from "@/app/api/offers/[id]/route";
import { QueueError } from "@/server/admission/queue";
const id = "a0000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ id }) };
const url = `http://localhost:3000/api/offers/${id}`;
const result = { claim: { id, offerId: id, referenceCode: id, confirmedAt: "2026-01-01T12:00:00Z" }, created: true };
function request(body = "{}", origin = "http://localhost:3000", query = "") {
  return new Request(`${url}/claim${query}`, { method: "POST", headers: { origin, "content-type": "application/json" }, body });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "http://localhost:3000");
  visitor.mockResolvedValue({ id: "server-verified-recipient" });
  claim.mockResolvedValue(result);
  offer.mockResolvedValue({ id, status: "claimed", claim: result.claim });
});
it("creates once and returns the same persisted confirmation on retry", async () => {
  const response = await POST(request(), context);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual(result);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(claim).toHaveBeenCalledWith({ fixture: true }, id, "server-verified-recipient");
  claim.mockResolvedValue({ ...result, created: false });
  expect((await POST(request(), context)).status).toBe(200);
});
it("verifies identity before database reads or writes", async () => {
  visitor.mockResolvedValue(null);
  expect((await POST(request(), context)).status).toBe(401);
  expect((await GET(new Request(url), context)).status).toBe(401);
  expect(claim).not.toHaveBeenCalled();
  expect(offer).not.toHaveBeenCalled();
});
it("rejects injected identities, query parameters, origins and oversized payloads", async () => {
  expect((await POST(request('{"visitorId":"someone"}'), context)).status).toBe(400);
  expect((await POST(request("{}", "http://localhost:3000", "?visitorId=someone"), context)).status).toBe(400);
  expect((await POST(request("{}", "https://untrusted.example"), context)).status).toBe(403);
  expect((await POST(request(JSON.stringify({ value: "x".repeat(1100) })), context)).status).toBe(400);
  expect(claim).not.toHaveBeenCalled();
});
it("returns expired/closed/missing statuses and conceals dependency details", async () => {
  for (const status of [410, 409, 404]) {
    claim.mockRejectedValue(new QueueError(status, "offer_unavailable", "Offer unavailable."));
    expect((await POST(request(), context)).status).toBe(status);
  }
  claim.mockRejectedValue(new Error("sensitive provider failure"));
  const response = await POST(request(), context);
  expect(response.status).toBe(503);
  expect(JSON.stringify(await response.json())).not.toContain("sensitive");
});
it("private status binds the verified recipient and rejects query injection", async () => {
  const response = await GET(new Request(url), context);
  expect(response.status).toBe(200);
  expect(offer).toHaveBeenCalledWith({ fixture: true }, id, "server-verified-recipient");
  expect(response.headers.get("vary")).toBe("Cookie");
  expect((await GET(new Request(`${url}?visitorId=someone`), context)).status).toBe(400);
  offer.mockRejectedValue(new QueueError(404, "offer_not_found", "Offer not found."));
  expect((await GET(new Request(url), context)).status).toBe(404);
});
