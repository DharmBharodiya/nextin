import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connectDatabase } from "../../scripts/database.mjs";
import AxeBuilder from "@axe-core/playwright";
import { safeTestDiagnostic } from "../helpers/diagnostics";

test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  actionTimeout: 10000,
});
test("live organizer creates, edits, publishes, and manages a launch", async ({
  page,
  browser,
  request,
}) => {
  test.skip(
    !process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD,
    "Confirmed live test organizer required.",
  );
  test.setTimeout(90000);
  const slug = `nextin-e2e-${randomUUID()}`;
  let created = false;
  let stage = "authentication";
  const anonymous = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
    isMobile: test.info().project.use.isMobile,
    hasTouch: test.info().project.use.hasTouch,
    deviceScaleFactor: test.info().project.use.deviceScaleFactor,
  });
  const publicPage = await anonymous.newPage();
  try {
    await page.goto("/login");
    await page
      .locator("form:visible")
      .getByLabel("Email address")
      .fill(process.env.E2E_TEST_EMAIL!);
    await page
      .locator("form:visible")
      .getByLabel("Password")
      .fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
    await page.getByRole("link", { name: "Create a launch" }).click();
    stage = "draft form";
    await expect(
      page.locator("form:visible").getByLabel("Launch title"),
    ).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath("builder.png"),
      fullPage: true,
      mask: [page.locator(".organizer-email")],
      maskColor: "#FAFAF9",
    });
    await page
      .locator("form:visible")
      .getByLabel("Launch title")
      .fill("Nextin E2E test launch");
    await page
      .locator("form:visible")
      .getByLabel("Description", { exact: true })
      .fill("Temporary launch created by the authorized automated test.");
    await page.locator("form:visible").getByLabel("Public URL slug").fill(slug);
    await page
      .locator("form:visible")
      .getByLabel("Invitation capacity")
      .fill("25");
    await page
      .locator("form:visible")
      .getByLabel("Launch time", { exact: true })
      .fill("2030-01-01T12:00");
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/drops") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    const response = await saved;
    created = response.status() === 201;
    stage = "draft listing";
    expect(created).toBe(true);
    await expect(page).toHaveURL(/\/dashboard$/);
    const launchRow = page.getByRole("link").filter({ hasText: slug });
    await expect(launchRow).toContainText("Nextin E2E test launch");
    await expect(launchRow).toContainText("draft");
    await expect(launchRow).toContainText("25 invitations planned");
    const duplicate = await page.request.post("/api/drops", {
      headers: { Origin: "http://localhost:3100" },
      data: {
        title: "Duplicate test",
        description: "",
        slug,
        capacity: 25,
        startsAt: "2030-01-01T12:00:00Z",
        visualTheme: "minimal",
      },
    });
    expect(duplicate.status()).toBe(409);
    expect(await duplicate.json()).toHaveProperty("fieldErrors.slug");
    const { drop } = await response.json();
    // Mutations refresh the server-rendered page after their API response. Wait
    // for that real refresh before starting the existing UI assertions.
    const launchRefresh = () => page.waitForResponse(r =>
      r.request().method() === "GET" &&
      new URL(r.url()).pathname === `/dashboard/drops/${drop.id}` &&
      r.request().headers().rsc === "1" &&
      !r.request().headers()["next-router-prefetch"],
    );
    stage = "draft privacy";
    expect((await request.get(`/api/drops/${drop.id}`)).status()).toBe(401);
    expect((await request.get(`/api/drops/${drop.id}/share`)).status()).toBe(
      401,
    );
    expect((await request.get(`/d/${slug}/opengraph-image`)).status()).toBe(
      404,
    );
    await publicPage.goto(`http://localhost:3100/d/${slug}`);
    await expect(publicPage.getByRole("heading", { level: 1 })).toHaveText(
      "Nothing here. Yet.",
    );
    await expect(
      publicPage.getByText("Nextin E2E test launch", { exact: true }),
    ).toHaveCount(0);
    stage = "editing";
    await launchRow.click();
    await expect(
      page.locator("form:visible").getByLabel("Launch title"),
    ).toHaveValue("Nextin E2E test launch");
    await page
      .locator("form:visible")
      .getByLabel("Launch title")
      .fill("Nextin E2E editorial launch");
    await page
      .locator("form:visible")
      .getByLabel("Visual theme")
      .selectOption("editorial");
    stage = "edit mutation";
    const updated = page.waitForResponse(
      (r) =>
        r.request().method() === "PATCH" &&
        r.url().endsWith(`/api/drops/${drop.id}`),
    );
    const editRefresh = launchRefresh();
    await page.getByRole("button", { name: "Save changes" }).click();
    expect((await updated).status()).toBe(200);
    stage = "edit refresh";
    const editedPage = await editRefresh;
    expect(editedPage.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Nextin E2E editorial launch",
    );
    stage = "publication";
    const published = page.waitForResponse(r => r.request().method() === "POST" &&
      r.url().endsWith(`/api/drops/${drop.id}/publish`));
    const publishRefresh = launchRefresh();
    await page.getByRole("button", { name: "Publish launch" }).click();
    expect((await published).status()).toBe(200);
    const publishedPage = await publishRefresh;
    expect(publishedPage.status()).toBe(200);
    await expect(
      page.getByRole("link", { name: "View public page" }),
    ).toBeVisible();
    await expect(
      page.locator("form:visible").getByLabel("Public URL slug"),
    ).toHaveAttribute("readonly", "");
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy public link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `http://localhost:3100/d/${slug}`,
    );
    stage = "public launch";
    await publicPage.reload();
    await expect(publicPage.getByRole("heading", { level: 1 })).toHaveText(
      "Nextin E2E editorial launch",
    );
    await expect(publicPage.getByText("25 invitations planned")).toBeVisible();
    await expect(publicPage.getByRole("timer")).toBeVisible();
    await expect(
      publicPage.getByRole("link", { name: "Enter waiting room" }),
    ).toHaveAttribute("href", `/d/${slug}/status`);
    expect(
      (await new AxeBuilder({ page: publicPage }).analyze()).violations,
    ).toEqual([]);
    expect(
      await publicPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await publicPage.screenshot({
      path: test.info().outputPath("public-launch.png"),
      fullPage: true,
    });
    await publicPage.setViewportSize({ width: 320, height: 700 });
    expect(
      await publicPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const publicHTML = await publicPage.content();
    expect(publicHTML).not.toContain(process.env.E2E_TEST_EMAIL!);
    expect(publicHTML).not.toContain("owner_id");
    stage = "share studio";
    await page.getByRole("link", { name: "Share-card studio" }).click();
    const preview = page.getByRole("img", {
      name: "Share card for Nextin E2E editorial launch",
    });
    await expect(preview).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "1200" }),
    ).toBeVisible();
    expect(
      await preview.evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBe(1200);
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath("share-studio.png"),
      fullPage: true,
      mask: [page.locator(".organizer-email")],
      maskColor: "#FAFAF9",
    });
    const downloaded = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download PNG" }).click();
    const download = await downloaded;
    expect(download.suggestedFilename()).toBe(`nextin-${slug}-editorial.png`);
    const file = test.info().outputPath("share-card.png");
    await download.saveAs(file);
    const png = await readFile(file);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    for (const theme of ["minimal", "poster", "editorial"]) {
      await page.getByLabel("Card theme").selectOption(theme);
      await expect(
        page
          .getByRole("status")
          .filter({
            hasText: `1200 × 630 PNG · ${theme[0].toUpperCase() + theme.slice(1)}`,
          }),
      ).toBeVisible();
      expect(
        await preview.evaluate((img: HTMLImageElement) => img.naturalWidth),
      ).toBe(1200);
    }
    const og = await request.get(`/d/${slug}/opengraph-image`);
    expect(og.status()).toBe(200);
    expect(og.headers()["content-type"]).toBe("image/png");
    await expect(
      publicPage.locator('meta[property="og:title"]'),
    ).toHaveAttribute("content", "Nextin E2E editorial launch");
    await expect(
      publicPage.locator('meta[property="og:image"]').first(),
    ).toHaveAttribute(
      "content",
      new RegExp(`http://localhost:3100/d/${slug}/opengraph-image`),
    );
    await expect(
      publicPage.locator('meta[name="twitter:card"]'),
    ).toHaveAttribute("content", "summary_large_image");
    await page.getByRole("button", { name: "Copy public link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `http://localhost:3100/d/${slug}`,
    );
    await page.getByRole("link", { name: "Back to launch" }).click();
    stage = "pause/resume/end";
    await page.getByRole("button", { name: "Pause launch" }).click();
    await expect(
      page.getByRole("button", { name: "Resume launch" }),
    ).toBeVisible();
    await publicPage.reload();
    await expect(publicPage.getByText("This launch is paused.")).toBeVisible();
    await page.getByRole("button", { name: "Resume launch" }).click();
    await expect(
      page.getByRole("button", { name: "Pause launch" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "End launch" }).click();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();
    await publicPage.reload();
    await expect(publicPage.getByText("This launch has ended.")).toBeVisible();
  } catch (failure) {
    await page.goto("about:blank", { timeout: 2000 }).catch(() => {});
    throw new Error(
      `Live launch check failed at ${stage}: ${safeTestDiagnostic(failure)}`,
    );
  } finally {
    await anonymous.close();
    if (created) {
      const database = connectDatabase();
      try {
        // Scope cleanup to this unpredictable test slug and the configured test owner.
        const removed =
          await database`delete from public.drops using auth.users where drops.owner_id = users.id and lower(users.email) = ${process.env.E2E_TEST_EMAIL!.trim().toLowerCase()} and drops.slug = ${slug} returning drops.id`;
        if (removed.length !== 1)
          throw new Error(
            "Expected exactly one scoped test launch to be removed.",
          );
      } catch {
        throw new Error(
          "Test-launch cleanup failed; configuration and row data omitted.",
        );
      } finally {
        await database.end({ timeout: 1 });
      }
    }
  }
});
