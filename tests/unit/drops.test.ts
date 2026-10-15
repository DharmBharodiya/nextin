import { beforeEach, expect, it, vi } from "vitest";
import { launchSchema } from "@/lib/drops";
const { identity, db, values, returning } = vi.hoisted(() => {
  const returning = vi.fn();
  const values = vi.fn(() => ({ returning }));
  const insert = vi.fn(() => ({ values }));
  return {
    identity: vi.fn(),
    db: vi.fn(() => ({ insert })),
    insert,
    values,
    returning,
  };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/identity", () => ({ getVerifiedOrganizer: identity }));
vi.mock("@/server/db/client", () => ({ getDatabase: db }));
import { createDrop } from "@/server/drops/service";
import { POST } from "@/app/api/drops/route";
import { handleLaunchRequest } from "@/server/http";
const draft = {
  title: "Nextin test",
  description: "A test launch",
  slug: "nextin-test",
  capacity: 25,
  startsAt: "2030-01-01T09:00:00+05:30",
  visualTheme: "minimal",
};
beforeEach(() => {
  vi.clearAllMocks();
  identity.mockResolvedValue({ id: "verified-test-owner" });
  vi.stubEnv("APP_URL", "http://localhost:3000");
});
it.each([0, -1, 1.5, 2147483648, "25"])(
  "rejects invalid capacity %s",
  (capacity) => {
    expect(launchSchema.safeParse({ ...draft, capacity }).success).toBe(false);
  },
);
it.each(["Bad Slug", "next--in", "../private", "", "a".repeat(81)])(
  "rejects invalid slug %s",
  (slug) => {
    expect(launchSchema.safeParse({ ...draft, slug }).success).toBe(false);
  },
);
it("rejects owner/status injection and timezone-free dates", () => {
  expect(
    launchSchema.safeParse({ ...draft, ownerId: "untrusted" }).success,
  ).toBe(false);
  expect(launchSchema.safeParse({ ...draft, status: "live" }).success).toBe(
    false,
  );
  expect(
    launchSchema.safeParse({ ...draft, startsAt: "2030-01-01T12:00:00" })
      .success,
  ).toBe(false);
  expect(launchSchema.parse(draft).startsAt.toISOString()).toBe(
    "2030-01-01T03:30:00.000Z",
  );
});
it("requires verified identity before touching the database", async () => {
  identity.mockResolvedValue(null);
  await expect(createDrop(draft)).rejects.toMatchObject({ status: 401 });
  expect(db).not.toHaveBeenCalled();
});
it("derives draft ownership server-side and excludes owner data", async () => {
  returning.mockResolvedValue([
    {
      ...draft,
      id: "test-drop",
      startsAt: new Date(draft.startsAt),
      status: "draft",
    },
  ]);
  const result = await createDrop(draft);
  expect(values).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerId: "verified-test-owner",
      status: "draft",
    }),
  );
  expect(result).not.toHaveProperty("ownerId");
});
it("rejects cross-origin mutation and reports unique slugs safely", async () => {
  const request = (origin: string) =>
    new Request("http://localhost:3000/api/drops", {
      method: "POST",
      headers: { origin },
      body: JSON.stringify(draft),
    });
  expect((await POST(request("https://attacker.example.test"))).status).toBe(
    403,
  );
  expect(db).not.toHaveBeenCalled();
  returning.mockRejectedValue({
    cause: { code: "23505", detail: "private database diagnostic" },
  });
  const response = await POST(request("http://localhost:3000"));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    error: "That public URL is already in use.",
    fieldErrors: { slug: "Choose another URL." },
  });
  expect(response.headers.get("cache-control")).toContain("no-store");
});

it("maps the database capacity guard to a safe actionable conflict", async () => {
  const response = await handleLaunchRequest(async () => {
    throw { cause: { code: "23514", constraint_name: "admission_capacity", detail: "private SQL diagnostic" } };
  });
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body.fieldErrors.capacity).toContain("occupied invitations");
  expect(JSON.stringify(body)).not.toContain("private SQL diagnostic");
});
