import { expect, test } from "@playwright/test";

// Never record credentials or the organizer's email in browser artifacts.
test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  actionTimeout: 10000,
});
test("live organizer can sign in, persist a verified session, and sign out", async ({
  page,
}) => {
  test.skip(
    !process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD,
    "An explicitly configured confirmed test organizer is required.",
  );
  try {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Email address").fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Sign out", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?message=signed-out$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
  } catch {
    await page.goto("about:blank", { timeout: 2000 }).catch(() => {});
    throw new Error(
      "Live organizer sign-in/session/logout failed; credentials and page details are intentionally omitted.",
    );
  }
});
