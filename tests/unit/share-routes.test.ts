// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const { own, published } = vi.hoisted(() => ({
  own: vi.fn(),
  published: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  getAppOrigin: () => "http://localhost:3000",
}));
vi.mock("@/server/drops/service", async (original) => ({
  ...(await original<typeof import("@/server/drops/service")>()),
  getOwnDrop: own,
  getPublicDrop: published,
}));
import { LaunchError } from "@/server/drops/service";
import { GET } from "@/app/api/drops/[id]/share/route";
import { GET as OpenGraphImage } from "@/app/d/[slug]/opengraph-image/route";
const drop = {
  id: "test",
  title: "A real launch",
  slug: "real-launch",
  capacity: 25,
  startsAt: "2030-01-01T12:00:00Z",
  status: "draft",
  visualTheme: "minimal",
  description: "",
};
beforeEach(() => {
  vi.clearAllMocks();
  own.mockResolvedValue(drop);
  published.mockResolvedValue(null);
});
it("downloads an owner's real draft PNG with private cache headers", async () => {
  const response = await GET(
    new Request("http://localhost:3000/api/drops/test/share?download=1"),
    { params: Promise.resolve({ id: "test" }) },
  );
  expect(own).toHaveBeenCalledWith("test");
  expect(response.status).toBe(200);
  expect(response.headers.get("vary")).toBe("Cookie");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toBe(
    'attachment; filename="nextin-real-launch-minimal.png"',
  );
  const png = Buffer.from(await response.arrayBuffer());
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});
it.each([401, 404])(
  "rejects a private preview with authorization result %s",
  async (status) => {
    own.mockRejectedValue(new LaunchError(status, "Unavailable"));
    const response = await GET(
      new Request("http://localhost:3000/api/drops/test/share"),
      { params: Promise.resolve({ id: "test" }) },
    );
    expect(response.status).toBe(status);
    expect(response.headers.get("content-type")).toContain("application/json");
  },
);
it("never renders a public image for missing or draft launches", async () => {
  const response = await OpenGraphImage(
    new Request("http://localhost:3000/d/real-launch/opengraph-image"),
    {
      params: Promise.resolve({ slug: "real-launch" }),
    },
  );
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("");
});
it("rejects unsupported card themes", async () => {
  const response = await GET(
    new Request("http://localhost:3000/api/drops/test/share?theme=unapproved"),
    { params: Promise.resolve({ id: "test" }) },
  );
  expect(response.status).toBe(400);
});
it("renders a published launch image without a session", async () => {
  published.mockResolvedValue({ ...drop, status: "scheduled" });
  const response = await OpenGraphImage(
    new Request("http://localhost:3000/d/real-launch/opengraph-image"),
    {
      params: Promise.resolve({ slug: "real-launch" }),
    },
  );
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(
    Buffer.from(await response.arrayBuffer())
      .subarray(0, 8)
      .toString("hex"),
  ).toBe("89504e470d0a1a0a");
  expect(own).not.toHaveBeenCalled();
});
