// @vitest-environment node
import { mkdir, writeFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { renderLaunchCard } from "@/server/share/image";
import { themes } from "@/lib/drops";

describe.each(themes)("real %s launch PNG rendering", (theme) => {
  it.each([
    ["normal", "A little room for the next big thing"],
    [
      "long",
      "A carefully considered invitation to build something extraordinary together, with a little room for every new possibility.".slice(
        0,
        120,
      ),
    ],
    ["unbroken", "W".repeat(120)],
  ])(
    "renders a 1200 × 630 %s title card with bundled fonts",
    async (name, title) => {
      const response = await renderLaunchCard({
        title,
        capacity: 250,
        startsAt: "2030-01-01T17:00:00.000Z",
      }, theme);
      expect(response.headers.get("content-type")).toBe("image/png");
      const png = Buffer.from(await response.arrayBuffer());
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(png.readUInt32BE(16)).toBe(1200);
      expect(png.readUInt32BE(20)).toBe(630);
      await mkdir("test-results/share", { recursive: true });
      await writeFile(`test-results/share/${theme}-${name}.png`, png);
    },
    20000,
  );
});
