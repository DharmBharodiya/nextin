import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import AxeBuilder from "@axe-core/playwright";
import { connectDatabase } from "../../scripts/database.mjs";
import { safeTestDiagnostic } from "../helpers/diagnostics";
test.use({ trace: "off", screenshot: "off", video: "off", actionTimeout: 15000 });

test("visitor sees saved waiting, claims once, retains confirmation and cannot claim an expired offer", async ({ page, context }, testInfo) => {
  test.skip(!process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD,
    "A real authorized confirmed test account is required; CI fixtures do not simulate Supabase sessions.");
  test.setTimeout(120000);
  const database = connectDatabase();
  const created: { id: string; slug: string }[] = [];
  let owner = "";
  let stage = "fixture identity";
  async function checkAccessibility(label: string) {
    await expect(page.locator("#main-content")).toHaveCount(1);
    await expect(page.locator("main#main-content")).toHaveAttribute("aria-busy", "false");
    const result = await new AxeBuilder({ page }).analyze();
    if (result.violations.length) await testInfo.attach(`accessibility-${label}`, {
      body: JSON.stringify(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, reason: n.failureSummary })) }))),
      contentType: "application/json",
    });
    expect(result.violations.map(v => v.id)).toEqual([]);
  }
  try {
    const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await auth.auth.signInWithPassword({ email: process.env.E2E_TEST_EMAIL!, password: process.env.E2E_TEST_PASSWORD! });
    if (result.error || !result.data.user?.email_confirmed_at) throw new Error("Confirmed test identity unavailable.");
    owner = result.data.user.id;
    await auth.auth.signOut({ scope: "local" });
    for (const kind of ["waiting", "claim", "expiry", "close"]) {
      const slug = `nextin-admission-test-${kind}-${randomUUID()}`;
      const [drop] = await database`insert into public.drops (owner_id,slug,title,description,capacity,starts_at,status,visual_theme,offer_ttl_seconds)
        values (${owner},${slug},'Nextin admission test','Temporary scoped browser admission fixture.',1,'2000-01-01',${kind === "waiting" ? "paused" : "live"},'minimal',${kind === "expiry" ? 3 : 300}) returning id`;
      created.push({ id: drop.id, slug });
    }
    // Seed actual persisted membership for the paused waiting scenario; no response
    // or browser identity is fabricated. New live joins below use the real UI/API.
    await database.begin(async tx => {
      await tx`update public.drops set next_entry_number = 2 where id = ${created[0].id} and owner_id = ${owner}`;
      await tx`insert into public.queue_entries (drop_id,visitor_id,entry_number) values (${created[0].id},${owner},1)`;
    });
    stage = "verified visitor sign-in";
    await page.goto(`/d/${created[0].slug}/status`);
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Email address").fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/d/${created[0].slug}/status$`), { timeout: 30000 });
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    await expect(page.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Claim invitation" })).toHaveCount(0);
    stage = "actual offer and claim";
    await page.goto(`/d/${created[1].slug}/status`);
    const joining = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith(`/api/queue/${created[1].slug}`));
    await page.getByRole("button", { name: "Join the queue" }).click();
    const joinResponse = await joining;
    expect(joinResponse.status()).toBe(201);
    const membership = await joinResponse.json();
    expect(membership.created).toBe(true);
    expect(membership.queue.entry.status).toBe("offered");
    await expect(page.getByRole("heading", { name: "An invitation is ready." })).toBeVisible();
    await expect(page.getByTestId("offer-countdown")).toHaveText(/^[0-5]:\d{2}$/);
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    await checkAccessibility("offer");
    await page.screenshot({ path: testInfo.outputPath("admission-offer.png"), fullPage: true });
    const accepted = page.waitForResponse(r => r.url().includes("/api/offers/") && r.url().endsWith("/claim"));
    await page.getByRole("button", { name: "Claim invitation" }).click();
    const response = await accepted;
    expect(response.status()).toBe(201);
    const confirmation = await response.json();
    await expect(page.getByTestId("claim-reference")).toHaveText(confirmation.claim.referenceCode);
    await expect(page.getByText("This launch is sold out. Your confirmation remains saved.")).toBeVisible();
    const retries = await Promise.all(Array.from({ length: 6 }, () => page.request.post(`/api/offers/${confirmation.claim.offerId}/claim`,
      { headers: { origin: new URL(page.url()).origin }, data: {} })));
    for (const retry of retries) {
      expect(retry.status()).toBe(200);
      expect((await retry.json()).claim).toEqual(confirmation.claim);
    }
    await page.reload();
    await expect(page.getByTestId("claim-reference")).toHaveText(confirmation.claim.referenceCode);
    const [stored] = await database`select count(*)::int as confirmed from public.claims where drop_id = ${created[1].id}`;
    expect(stored.confirmed).toBe(1);
    await checkAccessibility("confirmation");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("admission-confirmed.png"), fullPage: true });
    stage = "database deadline expiration";
    await page.goto(`/d/${created[2].slug}/status`);
    await page.getByRole("button", { name: "Join the queue" }).click();
    await expect(page.getByRole("button", { name: "Claim invitation" })).toBeEnabled();
    const snapshot = await (await page.request.get(`/api/queue/${created[2].slug}`)).json();
    await database`select pg_sleep(3.1)`;
    const expiredAttempt = await page.request.post(`/api/offers/${snapshot.queue.admission.offer.id}/claim`,
      { headers: { origin: new URL(page.url()).origin }, data: {} });
    expect(expiredAttempt.status()).toBe(410);
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByRole("heading", { name: "Your offer expired." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Claim invitation" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Your offer expired." })).toBeVisible();
    await expect(page.getByTestId("queue-number")).toHaveText("#1");
    const [unclaimed] = await database`select count(*)::int as confirmed from public.claims where drop_id = ${created[2].id}`;
    expect(unclaimed.confirmed).toBe(0);
    await checkAccessibility("expired");
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("admission-expired-narrow.png"), fullPage: true });
    stage = "authoritative organizer admission metrics";
    for (const [index, confirmed, expired, available] of [[1, "1", "0", "0"], [2, "0", "1", "1"]] as const) {
      await page.goto(`/dashboard/drops/${created[index].id}`);
      await expect(page.getByTestId("organizer-queue-total")).toHaveText("1");
      await expect(page.getByTestId("organizer-queue-waiting")).toHaveText("0");
      await expect(page.getByTestId("organizer-active-offers")).toHaveText("0");
      await expect(page.getByTestId("organizer-confirmed-claims")).toHaveText(confirmed);
      await expect(page.getByTestId("organizer-expired-offers")).toHaveText(expired);
      await expect(page.getByTestId("organizer-available-capacity")).toHaveText(available);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator("#main-content")).toHaveCount(1);
      const accessibility = await new AxeBuilder({ page }).analyze();
      if (accessibility.violations.length) await testInfo.attach("organizer-accessibility", {
        body: JSON.stringify(accessibility.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, reason: n.failureSummary })) }))),
        contentType: "application/json",
      });
      expect(accessibility.violations.map(v => v.id)).toEqual([]);
    }
    await page.screenshot({ path: testInfo.outputPath("organizer-admission-narrow.png"), fullPage: true,
      mask: [page.locator(".organizer-email")], maskColor: "#FAFAF9" });
    stage = "organizer resume, pause and claim preservation";
    await page.goto(`/dashboard/drops/${created[0].id}`);
    await page.getByRole("button", { name: "Resume launch" }).click();
    await expect(page.getByRole("button", { name: "Pause launch" })).toBeVisible();
    await expect(page.getByTestId("organizer-active-offers")).toHaveText("1");
    await page.getByRole("button", { name: "Pause launch" }).click();
    await expect(page.getByRole("button", { name: "Resume launch" })).toBeVisible();
    const paused = await (await page.request.get(`/api/queue/${created[0].slug}`)).json();
    expect(paused.queue.admission.offer.status).toBe("active");
    expect((await page.request.post(`/api/offers/${paused.queue.admission.offer.id}/claim`,
      { headers: { origin: new URL(page.url()).origin }, data: {} })).status()).toBe(201);
    stage = "capacity edits and immediate close cleanup";
    const joined = await page.request.post(`/api/queue/${created[3].slug}`,
      { headers: { origin: new URL(page.url()).origin }, data: {} });
    expect(joined.status()).toBe(201);
    const closing = await joined.json();
    const launch = (await (await page.request.get(`/api/drops/${created[3].id}`)).json()).drop;
    for (const capacity of [2, 1]) {
      const edited = await page.request.patch(`/api/drops/${created[3].id}`, {
        headers: { origin: new URL(page.url()).origin }, data: {
          title: launch.title, description: launch.description, slug: launch.slug,
          startsAt: launch.startsAt, visualTheme: launch.visualTheme, capacity,
        },
      });
      expect(edited.status()).toBe(200);
      expect((await edited.json()).drop.capacity).toBe(capacity);
    }
    await page.goto(`/dashboard/drops/${created[3].id}`);
    await page.getByRole("button", { name: "End launch" }).click();
    await expect(page.getByTestId("organizer-expired-offers")).toHaveText("1");
    await expect(page.getByTestId("organizer-active-offers")).toHaveText("0");
    const [closed] = await database`select status from public.admission_offers where id = ${closing.queue.admission.offer.id}`;
    expect(closed.status).toBe("expired");
    stage = "private offer session protection";
    await context.clearCookies();
    expect((await page.request.get(`/api/offers/${confirmation.claim.offerId}`)).status()).toBe(401);
  } catch (error) {
    await page.goto("about:blank", { timeout: 2000 }).catch(() => {});
    throw new Error(`Admission browser journey failed at ${stage}: ${safeTestDiagnostic(error)}`);
  } finally {
    try {
      for (const drop of created) {
        const rows = await database`delete from public.drops where id = ${drop.id} and owner_id = ${owner} and slug = ${drop.slug} returning id`;
        if (rows.length !== 1) throw new Error("Scoped cleanup mismatch.");
      }
    } catch { throw new Error("Scoped admission browser cleanup failed; connection details omitted."); }
    finally { await database.end({ timeout: 1 }); }
  }
});
