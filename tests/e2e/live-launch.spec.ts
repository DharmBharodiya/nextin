import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { connectDatabase } from "../../scripts/database.mjs";

test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  actionTimeout: 10000,
});
test("live organizer creates a private draft and sees it in their launch list", async ({
  page,
}) => {
  test.skip(
    !process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD,
    "Confirmed live test organizer required.",
  );
  test.setTimeout(60000);
  const slug = `nextin-e2e-${randomUUID()}`;
  let created = false;
  try {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
    await page.getByRole("link", { name: "Create a launch" }).click();
    await page.getByLabel("Launch title").fill("Nextin E2E test launch");
    await page
      .getByLabel("Description", { exact: true })
      .fill("Temporary launch created by the authorized automated test.");
    await page.getByLabel("Public URL slug").fill(slug);
    await page.getByLabel("Invitation capacity").fill("25");
    await page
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
  } catch {
    await page.goto("about:blank", { timeout: 2000 }).catch(() => {});
    throw new Error(
      "Live draft creation/list/unique-slug check failed; credentials and page data omitted.",
    );
  } finally {
    if (created) {
      const database = connectDatabase();
      try {
        // Scope cleanup to this unpredictable test slug and the configured test owner.
        await database`delete from public.drops using auth.users where drops.owner_id = users.id and users.email = ${process.env.E2E_TEST_EMAIL!} and drops.slug = ${slug}`;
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
