import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchangeCodeForSession, signOut, client, redirect } =
  vi.hoisted(() => {
    const getUser = vi.fn();
    const exchangeCodeForSession = vi.fn();
    const signOut = vi.fn();
    return {
      getUser,
      exchangeCodeForSession,
      signOut,
      client: { auth: { getUser, exchangeCodeForSession, signOut } },
      redirect: vi.fn((path: string) => {
        throw new Error(`Redirect:${path}`);
      }),
    };
  });
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  createAuthClient: vi.fn(async () => client),
}));
vi.mock("next/navigation", () => ({ redirect }));
import { getAuthConfig } from "@/lib/auth/config";
import { safeReturnPath } from "@/lib/auth/redirects";
import { getAppOrigin } from "@/server/config";
import { getVerifiedOrganizer, requireOrganizer, getVerifiedVisitor, requireVisitor } from "@/lib/auth/identity";
import { GET } from "@/app/auth/callback/route";

const verifiedUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "organizer@example.test",
  email_confirmed_at: "2026-10-11T12:00:00Z",
  is_anonymous: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_test-fixture-only",
  );
  vi.stubEnv("APP_URL", "http://localhost:3000");
  getUser.mockResolvedValue({ data: { user: verifiedUser }, error: null });
  exchangeCodeForSession.mockResolvedValue({ error: null });
  redirect.mockImplementation((path: string) => {
    throw new Error(`Redirect:${path}`);
  });
});

describe("authentication configuration and redirects", () => {
  it("requires actual configuration and never accepts an elevated key", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "sb_secret_do-not-expose",
    );
    expect(() => getAuthConfig()).toThrow("not configured correctly");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect(() => getAuthConfig()).toThrow("not configured correctly");
  });
  it("accepts only a canonical HTTPS or local HTTP origin", () => {
    expect(getAppOrigin()).toBe("http://localhost:3000");
    vi.stubEnv("APP_URL", "http://production.example.test");
    expect(() => getAppOrigin()).toThrow("APP_URL");
    vi.stubEnv("APP_URL", "https://user:secret@example.test");
    expect(() => getAppOrigin()).toThrow("APP_URL");
  });
  it.each([
    "https://attacker.test",
    "//attacker.test",
    "/\\attacker.test",
    "/dashboard/../../outside",
    "/dashboard/%2f%2fattacker.test",
    "/dashboard\n/unsafe",
    "/login",
  ])("rejects unsafe return path %s", (path) => {
    expect(safeReturnPath(path)).toBe("/dashboard");
  });
  it("preserves an internal dashboard destination", () => {
    expect(safeReturnPath("/dashboard/drops/new?from=login")).toBe(
      "/dashboard/drops/new?from=login",
    );
  });
  it("permits only valid public launch and waiting-room return paths", () => {
    expect(safeReturnPath("/d/first-launch/status")).toBe("/d/first-launch/status");
    expect(safeReturnPath("/d/first-launch")).toBe("/d/first-launch");
    for (const path of ["/d/Bad-Slug/status", "/d/slug/private", "/d/slug/status/extra", `/d/${"a".repeat(81)}`, "/d/%2e%2e/login", "/d/slug/%5cattacker"])
      expect(safeReturnPath(path)).toBe("/dashboard");
  });
});

describe("verified organizer access", () => {
  it("uses an Auth-verified user and returns only identity fields", async () => {
    expect(await getVerifiedOrganizer()).toEqual({
      id: verifiedUser.id,
      email: verifiedUser.email,
    });
    expect(getUser).toHaveBeenCalledOnce();
  });
  it("rejects unconfirmed accounts", async () => {
    getUser.mockResolvedValue({
      data: { user: { ...verifiedUser, email_confirmed_at: null } },
      error: null,
    });
    expect(await getVerifiedOrganizer()).toBeNull();
  });
  it("rejects invalid sessions and requires authentication", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "invalid session" },
    });
    await expect(requireOrganizer("/dashboard/drops/new")).rejects.toThrow(
      "Redirect:/login?next=%2Fdashboard%2Fdrops%2Fnew",
    );
  });
});

describe("verified visitor access", () => {
  it("derives visitor identity from a verified Auth lookup without exposing email", async () => {
    expect(await getVerifiedVisitor()).toEqual({ id: verifiedUser.id });
    expect(getUser).toHaveBeenCalledOnce();
  });
  it.each([null, { ...verifiedUser, email_confirmed_at: null }, { ...verifiedUser, is_anonymous: true }])("rejects missing, unconfirmed, or anonymous visitors", async (user) => {
    getUser.mockResolvedValue({ data: { user }, error: null });
    expect(await getVerifiedVisitor()).toBeNull();
    await expect(requireVisitor("/d/first-launch/status")).rejects.toThrow("Redirect:/login?next=%2Fd%2Ffirst-launch%2Fstatus");
  });
});

describe("default confirmation PKCE callback", () => {
  it("returns a confirmed visitor to the intended waiting room", async () => {
    const response = await GET(new NextRequest("http://localhost:3000/auth/callback?code=fixture&next=/d/first-launch/status"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/d/first-launch/status");
    exchangeCodeForSession.mockResolvedValue({ error: { message: "expired" } });
    const failed = await GET(new NextRequest("http://localhost:3000/auth/callback?code=expired&next=/d/first-launch/status"));
    expect(new URL(failed.headers.get("location")!).searchParams.get("next")).toBe("/d/first-launch/status");
  });
  it("exchanges the code before verifying identity and redirects to the canonical origin", async () => {
    const response = await GET(
      new NextRequest(
        "https://untrusted-host.test/auth/callback?code=fixture-code&next=/dashboard/drops/new",
      ),
    );
    expect(exchangeCodeForSession).toHaveBeenCalledWith("fixture-code");
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/dashboard/drops/new",
    );
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("rejects expired, replayed, or missing-verifier codes", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { message: "invalid verifier" },
    });
    const response = await GET(
      new NextRequest("http://localhost:3000/auth/callback?code=expired"),
    );
    expect(response.headers.get("location")).toContain(
      "message=confirmation-error",
    );
    expect(getUser).not.toHaveBeenCalled();
  });
  it("does not authenticate a missing code or unconfirmed identity", async () => {
    const missing = await GET(
      new NextRequest("http://localhost:3000/auth/callback"),
    );
    expect(missing.headers.get("location")).toContain("confirmation-error");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    getUser.mockResolvedValue({
      data: { user: { ...verifiedUser, email_confirmed_at: null } },
      error: null,
    });
    await GET(
      new NextRequest("http://localhost:3000/auth/callback?code=fixture-code"),
    );
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
