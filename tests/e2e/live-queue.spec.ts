import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import AxeBuilder from "@axe-core/playwright";
import { connectDatabase } from "../../scripts/database.mjs";
import { safeTestDiagnostic } from "../helpers/diagnostics";

// Credentials must never enter traces, videos, or failure screenshots.
test.use({ trace: "off", screenshot: "off", video: "off", actionTimeout: 15000 });
test("verified visitor joins once, keeps their place, and reconnects securely", async ({ page, context }, testInfo) => {
  test.skip(!process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD,
    "An explicitly authorized confirmed account is required; CI database fixtures do not simulate Supabase sessions.");
  test.setTimeout(90000);
  const slug = `nextin-visitor-test-${randomUUID()}`;
  const database = connectDatabase();
  const viewport = page.viewportSize()!;
  let owner = "";
  let dropId = "";
  let created = false;
  let stage = "verified fixture identity";
  try {
    const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await auth.auth.signInWithPassword({ email: process.env.E2E_TEST_EMAIL!, password: process.env.E2E_TEST_PASSWORD! });
    if (result.error || !result.data.user?.email_confirmed_at) throw new Error("Test identity unavailable.");
    owner = result.data.user.id;
    await auth.auth.signOut({ scope: "local" });
    const [drop] = await database`insert into public.drops (owner_id,slug,title,description,capacity,starts_at,status,visual_theme) values (${owner},${slug},'Nextin visitor queue test','Temporary launch for the authorized visitor journey.',1,'2000-01-01T12:00:00Z','live','minimal') returning id`;
    dropId = drop.id;
    created = true;
    stage = "visitor authentication return";
    await page.goto(`/d/${slug}`);
    await page.getByRole("link", { name: "Enter waiting room" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/d/${slug}/status`);
    await page.getByLabel("Email address").fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_TEST_PASSWORD!);
    const initialStatus = page.waitForResponse(response =>
      response.url().endsWith(`/api/queue/${slug}`) && response.request().method() === "GET");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/d/${slug}/status$`), { timeout: 30000 });
    const initialResponse = await initialStatus;
    expect(initialResponse.status()).toBe(200);
    expect((await initialResponse.json()).queue.entry).toBeNull();
    await expect(page.getByRole("button", { name: "Join the queue" })).toBeEnabled();
    stage = "committed join with a lost browser response";
    let joinRequests = 0;
    let committedStatus = 0;
    await page.route(`**/api/queue/${slug}`, async route => {
      if (route.request().method() !== "POST") { await route.continue(); return; }
      joinRequests++;
      // Execute the real authenticated request, then lose only its browser response.
      // Recovery must read the persisted entry, not fabricate state or send another POST.
      const saved = await route.fetch();
      committedStatus = saved.status();
      await route.abort("failed");
    });
    const recovered = page.waitForResponse(response => response.url().endsWith(`/api/queue/${slug}`)
      && response.request().method() === "GET" && committedStatus === 201);
    await page.getByRole("button", { name: "Join the queue" }).click();
    expect((await recovered).status()).toBe(200);
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    expect(committedStatus).toBe(201);
    expect(joinRequests).toBe(1);
    await page.unroute(`**/api/queue/${slug}`);
    const snapshot = await (await page.request.get(`/api/queue/${slug}`)).json();
    expect(snapshot.queue.entry.entryNumber).toBe(1);
    expect(snapshot.queue.waitingAhead).toBe(0);
    expect(JSON.stringify(snapshot)).not.toContain(owner);
    stage = "concurrent authenticated retries";
    const retries = await Promise.all(Array.from({ length: 6 }, () => page.request.post(`/api/queue/${slug}`, {
      headers: { origin: new URL(page.url()).origin }, data: {},
    })));
    for (const retry of retries) {
      expect(retry.status()).toBe(200);
      expect((await retry.json()).queue.entry.id).toBe(snapshot.queue.entry.id);
    }
    const counts = await (await page.request.get(`/api/queue/${slug}/stats`)).json();
    expect(counts.stats.total).toBe(1);
    expect(counts.stats.waiting).toBe(0);
    const [offers] = await database`select count(*)::int as active from public.admission_offers where drop_id = ${dropId} and status = 'active'`;
    expect(offers.active).toBe(1);
    expect(snapshot.queue.entry.status).toBe("offered");
    stage = "persistent responsive waiting room";
    await page.reload();
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    await expect(page.getByRole("button", { name: "Refresh status" })).toBeEnabled();
    const savedCookies = await context.cookies();
    expect((await new AxeBuilder({ page }).analyze()).violations.map(v => v.id)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("waiting-room.png"), fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("waiting-room-narrow.png"), fullPage: true });
    stage = "saved launch themes";
    await page.setViewportSize(viewport);
    for (const theme of ["editorial", "poster"] as const) {
      await database`update public.drops set visual_theme = ${theme} where id = ${dropId} and owner_id = ${owner} and slug = ${slug}`;
      await page.reload();
      await expect(page.locator(`.public-launch--${theme}`)).toBeVisible();
      await expect(page.getByTestId("queue-number")).toHaveText("#1");
      expect((await new AxeBuilder({ page }).analyze()).violations.map(v => v.id)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`waiting-room-${theme}.png`), fullPage: true });
    }
    stage = "organizer pause and visitor polling";
    const mutationHeaders = { origin: new URL(page.url()).origin };
    expect((await page.request.post(`/api/drops/${dropId}/pause`, { headers: mutationHeaders })).status()).toBe(200);
    await expect(page.getByRole("button", { name: "Refresh status" })).toBeEnabled();
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByText("This launch is paused. Your existing queue number is retained.")).toBeVisible();
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    const pausedRetry = await page.request.post(`/api/queue/${slug}`, { headers: mutationHeaders, data: {} });
    expect(pausedRetry.status()).toBe(200);
    expect((await pausedRetry.json()).queue.entry.id).toBe(snapshot.queue.entry.id);
    expect((await page.request.post(`/api/drops/${dropId}/publish`, { headers: mutationHeaders })).status()).toBe(200);
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByText("This launch is paused. Your existing queue number is retained.")).toHaveCount(0);
    stage = "offline and reconnect";
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: "offline" })).toBeVisible();
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    await expect(page.getByRole("button", { name: "Refresh status" })).toBeDisabled();
    await context.setOffline(false);
    await expect(page.getByRole("status").filter({ hasText: "offline" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Refresh status" })).toBeEnabled();
    stage = "expired-session privacy";
    await context.clearCookies();
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByRole("link", { name: "Sign in again" })).toBeVisible();
    await expect(page.getByTestId("queue-number")).toHaveCount(0);
    await page.goto(`/d/${slug}/status`);
    await expect(page).toHaveURL(/\/login\?next=/);
    stage = "real organizer queue counts";
    await context.addCookies(savedCookies);
    await page.goto("/dashboard");
    const row = page.locator(".launch-row").filter({ hasText: slug });
    await expect(row).toContainText("1 in line · 0 waiting");
    await row.click();
    await expect(page.getByTestId("organizer-queue-total")).toHaveText("1");
    await expect(page.getByTestId("organizer-queue-waiting")).toHaveText("0");
    const ownerStats = await page.request.get(`/api/drops/${dropId}/queue`);
    expect(ownerStats.status()).toBe(200);
    expect(await ownerStats.json()).toEqual({ stats: { total: 1, waiting: 0, activeOffers: 1, confirmedClaims: 0, expiredOffers: 0, availableCapacity: 0, status: "live", canJoin: true } });
    await expect(page.getByTestId("organizer-active-offers")).toHaveText("1");
    await expect(page.getByTestId("organizer-confirmed-claims")).toHaveText("0");
    await expect(page.getByTestId("organizer-available-capacity")).toHaveText("0");
    expect(ownerStats.headers()["cache-control"]).toContain("no-store");
    await page.getByRole("button", { name: "Refresh queue counts" }).click();
    await expect(page.getByTestId("organizer-queue-total")).toHaveText("1");
    expect((await new AxeBuilder({ page }).analyze()).violations.map(v => v.id)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("organizer-queue-counts.png"), fullPage: true,
      mask: [page.locator(".organizer-email")], maskColor: "#FAFAF9" });
    stage = "test session logout";
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?message=signed-out$/);
    expect((await page.request.get(`/api/drops/${dropId}/queue`)).status()).toBe(401);
  } catch (error) {
    await context.setOffline(false).catch(() => {});
    await page.goto("about:blank", { timeout: 2000 }).catch(() => {});
    throw new Error(`Visitor browser journey failed at ${stage}: ${safeTestDiagnostic(error)}`);
  } finally {
    try {
      if (created) {
        const removed = await database`delete from public.drops where owner_id = ${owner} and slug = ${slug} returning id`;
        if (removed.length !== 1) throw new Error("Scoped cleanup count mismatch.");
      }
    } catch { throw new Error("Scoped visitor fixture cleanup failed; database details omitted."); }
    finally { await database.end({ timeout: 1 }); }
  }
});
