import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("homepage is responsive, accessible, and honestly describes the planned product", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveTitle(/Nextin/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Everybody wants in. We keep it fair.",
  );
  await expect(page.getByText("Currently in development")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator("body")
      .evaluate((body) => getComputedStyle(body).backgroundColor),
  ).toBe("rgb(13, 13, 14)");
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("homepage.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "Explore the idea" }).click();
  await expect(page).toHaveURL(/#how-it-works$/);
  await expect(
    page.getByRole("heading", { name: "From ready to let’s go." }),
  ).toBeInViewport();
  expect(errors).toEqual([]);
});

test("keyboard navigation reaches the main content and sign-in placeholder", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Sign in" })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/claims are not available yet/)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: "Back to Nextin" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Everybody wants in.",
  );
});

test("every future route is an explicit preview with no broken destination", async ({
  page,
}) => {
  for (const route of [
    "/dashboard",
    "/dashboard/drops/new",
    "/dashboard/drops/preview",
    "/dashboard/drops/preview/share",
    "/d/preview",
    "/d/preview/status",
  ]) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.getByText(/claims are not available yet/)).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  }
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Create a launch preview" }).click();
  await expect(page).toHaveURL(/\/dashboard\/drops\/new$/);
  const missingPage = await page.goto("/this-page-does-not-exist");
  expect(missingPage?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Nothing here. Yet.",
  );
  await page.getByRole("link", { name: "Back to Nextin" }).click();
  await expect(page).toHaveURL("/");
});

test("small screens and reduced motion preserve a usable layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator("html")
      .evaluate((html) => getComputedStyle(html).scrollBehavior),
  ).toBe("auto");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
});
