import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("signup form is responsive, accessible, and requires valid input", async ({
  page,
}, testInfo) => {
  await page.goto("/signup");
  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveAttribute(
    "type",
    "email",
  );
  await expect(page.getByLabel("Password")).toHaveAttribute("minlength", "8");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("signup.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("bad confirmation links fail securely with a useful recovery path", async ({
  page,
}) => {
  await page.goto("/auth/callback?next=https://attacker.example.test");
  await expect(page).toHaveURL(/\/login\?message=confirmation-error$/);
  await expect(
    page.getByRole("alert").filter({ hasText: "another browser" }),
  ).toBeVisible();
});

test("visitor authentication preserves a safe waiting-room destination", async ({ page }) => {
  const destination = "/d/first-launch/status";
  await page.goto(`/login?next=${encodeURIComponent(destination)}`);
  await expect(page.getByText("Verify your email to join this launch.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Create an account" }).click();
  expect(new URL(page.url()).searchParams.get("next")).toBe(destination);
  await page.goto(`/auth/callback?next=${encodeURIComponent(destination)}`);
  await expect(page.getByRole("alert").filter({ hasText: "automatic sign-in" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("next")).toBe(destination);
  await page.getByRole("link", { name: "Create an account" }).click();
  expect(new URL(page.url()).searchParams.get("next")).toBe(destination);
});
