import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch as doesProxyMatch } from "next/experimental/testing/server";
const { createServerClient, setCookie, cookieStore } = vi.hoisted(() => {
  const setCookie = vi.fn();
  return {
    createServerClient: vi.fn(),
    setCookie,
    cookieStore: {
      getAll: vi.fn(() => [{ name: "existing", value: "fixture" }]),
      set: setCookie,
    },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => undefined),
}));
import { createAuthClient } from "@/lib/auth/server";
import { refreshAuthSession } from "@/lib/auth/proxy";
import { config, proxy } from "@/proxy";

beforeEach(() => {
  vi.clearAllMocks();
  setCookie.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_test-fixture-only",
  );
  vi.stubEnv("APP_URL", "http://localhost:3000");
});

it("persists PKCE/session cookies in writable server contexts", async () => {
  await createAuthClient({ writable: true });
  const options = createServerClient.mock.calls[0][2];
  expect(options.cookies.getAll()).toEqual([
    { name: "existing", value: "fixture" },
  ]);
  options.cookies.setAll(
    [
      {
        name: "code-verifier",
        value: "fixture-verifier",
        options: { path: "/" },
      },
    ],
    {},
  );
  expect(setCookie).toHaveBeenCalledWith("code-verifier", "fixture-verifier", {
    path: "/",
  });
  expect(options.cookieOptions.sameSite).toBe("lax");
  expect(options.cookieOptions.secure).toBe(false);
});

it("never hides cookie write failures in actions or callbacks", async () => {
  setCookie.mockImplementation(() => {
    throw new Error("write unavailable");
  });
  await createAuthClient({ writable: true });
  const options = createServerClient.mock.calls[0][2];
  expect(() =>
    options.cookies.setAll(
      [{ name: "session", value: "fixture", options: {} }],
      {},
    ),
  ).toThrow("write unavailable");
});

it("preserves refreshed request cookies, response cookies, and cache headers", async () => {
  const getClaims = vi.fn(async () => {
    const options = createServerClient.mock.calls[0][2];
    options.cookies.setAll(
      [
        {
          name: "refreshed-session",
          value: "fixture-token",
          options: { path: "/" },
        },
      ],
      {
        "Cache-Control":
          "private, no-cache, no-store, must-revalidate, max-age=0",
        Expires: "0",
        Pragma: "no-cache",
      },
    );
    options.cookies.setAll(
      [{ name: "second-cookie", value: "fixture", options: { path: "/" } }],
      {},
    );
  });
  createServerClient.mockReturnValue({ auth: { getClaims } });
  const request = new NextRequest("http://localhost:3000/dashboard");
  const response = await refreshAuthSession(request);
  expect(getClaims).toHaveBeenCalledOnce();
  expect(request.cookies.get("refreshed-session")?.value).toBe("fixture-token");
  expect(response.cookies.get("refreshed-session")?.value).toBe(
    "fixture-token",
  );
  expect(response.cookies.get("second-cookie")?.value).toBe("fixture");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("expires")).toBe("0");
  expect(response.headers.get("pragma")).toBe("no-cache");
});

it.each([
  "/dashboard", "/login", "/signup", "/forgot-password", "/reset-password", "/auth/callback?code=fixture",
  "/api/drops", "/api/drops/fixture/publish",
  "/d/test-launch/status", "/d/test-launch/status?return=fixture",
  "/api/queue/test-launch", "/api/offers/fixture", "/api/offers/fixture/claim",
])("refreshes session cookies before private/auth route %s", path => {
  expect(doesProxyMatch({ config, url: `http://localhost:3000${path}` })).toBe(true);
});

it.each([
  "/", "/d/test-launch", "/d/test-launch/opengraph-image",
  "/api/queue/test-launch/stats", "/_next/static/fixture.js", "/icon.svg",
])("keeps public launch/aggregate/assets outside session refresh: %s", path => {
  expect(doesProxyMatch({ config, url: `http://localhost:3000${path}` })).toBe(false);
});

it.each(["/d/test-launch/status", "/api/queue/test-launch", "/api/offers/fixture/claim"])(
  "persists visitor refresh cookies and private headers on %s", async path => {
    const getClaims = vi.fn(async () => {
      createServerClient.mock.calls[0][2].cookies.setAll([
        { name: "visitor-session", value: "refreshed-fixture", options: { path: "/", sameSite: "lax" } },
      ], { "Cache-Control": "private, no-store", Pragma: "no-cache", Expires: "0" });
    });
    createServerClient.mockReturnValue({ auth: { getClaims } });
    const request = new NextRequest(`http://localhost:3000${path}`);
    const response = await proxy(request);
    expect(getClaims).toHaveBeenCalledOnce();
    expect(request.cookies.get("visitor-session")?.value).toBe("refreshed-fixture");
    expect(response.cookies.get("visitor-session")?.value).toBe("refreshed-fixture");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
  },
);
