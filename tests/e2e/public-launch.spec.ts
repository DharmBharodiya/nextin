import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase } from "../../scripts/database.mjs";
import AxeBuilder from "@axe-core/playwright";
import { safeTestDiagnostic } from "../helpers/diagnostics";

test("published launch and social PNG are public while its draft stays private", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.TEST_DATABASE_URL &&
      (!process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD),
    "Disposable CI database or authorized test organizer required.",
  );
  test.setTimeout(60000);
  const disposable = !!process.env.TEST_DATABASE_URL;
  if (disposable) {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    if (
      !process.env.CI ||
      !["localhost", "127.0.0.1"].includes(url.hostname) ||
      process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL
    )
      throw new Error("Fixtures require the disposable local CI database.");
  }
  let owner: string = randomUUID();
  const slug = `nextin-public-test-${randomUUID()}`;
  const draftSlug = `${slug}-draft`;
  let ownerCreated = false;
  let seeded = false;
  const database = connectDatabase();
  let stage = "scoped fixture setup";
  try {
    if (disposable) {
      await database`insert into auth.users (id) values (${owner})`;
      ownerCreated = true;
    } else {
      const auth = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const result = await auth.auth.signInWithPassword({
        email: process.env.E2E_TEST_EMAIL!,
        password: process.env.E2E_TEST_PASSWORD!,
      });
      if (result.error || !result.data.user?.email_confirmed_at)
        throw new Error("Test organizer authentication failed.");
      owner = result.data.user.id;
      await auth.auth.signOut({ scope: "local" });
    }
    await database.begin(async (tx) => {
      await tx`insert into public.drops (owner_id,slug,title,description,capacity,starts_at,status,visual_theme) values
        (${owner},${slug},'Nextin public launch test','Temporary fixture for public-page verification.',75,'2030-01-01T12:00:00Z','scheduled','editorial'),
        (${owner},${draftSlug},'Nextin private draft test','Private test description.',75,'2030-01-01T12:00:00Z','draft','minimal')`;
    });
    seeded = true;
    stage = "public launch and queue authorization";
    await page.goto(`/d/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Nextin public launch test",
    );
    await expect(page.getByText("75 invitations planned")).toBeVisible();
    await expect(page.locator("time")).toHaveAttribute(
      "datetime",
      "2030-01-01T12:00:00.000Z",
    );
    await expect(page.getByRole("timer")).toBeVisible();
    const publicStats = await request.get(`/api/queue/${slug}/stats`);
    expect(publicStats.status()).toBe(200);
    expect(await publicStats.json()).toEqual({ stats: { slug, total: 0, waiting: 0, canJoin: false, status: "scheduled" } });
    expect((await request.get(`/api/queue/${slug}`)).status()).toBe(401);
    expect((await request.post(`/api/queue/${slug}`, {
      headers: { origin: new URL(page.url()).origin }, data: {},
    })).status()).toBe(401);
    expect((await request.get(`/api/queue/${slug}?visitorId=someone-else`)).status()).toBe(400);
    await expect(
      page.getByRole("link", { name: "Enter waiting room" }),
    ).toHaveAttribute("href", `/d/${slug}/status`);
    await page.getByRole("link", { name: "Enter waiting room" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/d/${slug}/status`);
    await page.goto(`/d/${slug}`);
    stage = "settled public-page accessibility";
    await expect(page.getByRole("heading", { level: 1, name: "Nextin public launch test" })).toBeVisible();
    await expect(page.locator("#main-content")).toHaveCount(1);
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
    stage = "public metadata and actual PNG";
    const html = await (
      await request.get(`/d/${slug}`, {
        headers: { "User-Agent": "Twitterbot" },
      })
    ).text();
    expect(html).toContain(
      'property="og:title" content="Nextin public launch test"',
    );
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).not.toContain(owner);
    expect(html).not.toContain("owner_id");
    const image = await request.get(`/d/${slug}/opengraph-image`);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    const png = await image.body();
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    await page.setViewportSize({ width: 320, height: 700 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    stage = "draft concealment";
    await page.goto(`/d/${draftSlug}`);
    expect((await request.get(`/api/queue/${draftSlug}/stats`)).status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Nothing here. Yet.",
    );
    expect(await page.content()).not.toContain("Private test description.");
    expect(
      (await request.get(`/d/${draftSlug}/opengraph-image`)).status(),
    ).toBe(404);
  } catch (error) {
    throw new Error(
      `Public launch integration failed at ${stage}: ${safeTestDiagnostic(error)}`,
    );
  } finally {
    try {
      if (seeded) {
        const removed =
          await database`delete from public.drops where owner_id = ${owner} and slug in (${slug},${draftSlug}) returning id`;
        if (removed.length !== 2)
          throw new Error("Fixture cleanup count mismatch.");
      }
      // Auth fixtures exist only in the guarded disposable database, never live Supabase.
      if (ownerCreated)
        await database`delete from auth.users where id = ${owner}`;
    } catch {
      throw new Error(
        "Scoped public fixture cleanup failed; database details omitted.",
      );
    } finally {
      await database.end({ timeout: 1 });
    }
  }
});
