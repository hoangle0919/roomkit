import { expect, test } from "@playwright/test";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

const PASSWORD = "beta-tester-pass-1";

test.describe("homepage", () => {
  test("renders the landing page", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /your room, transformed/i }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
    await expect(
      page.getByText(/AI visualizations — not an exact guarantee/i),
    ).toBeVisible();
  });
});

test.describe("authentication", () => {
  test("sign-up → dashboard → sign-out → sign-in", async ({ page }) => {
    const email = uniqueEmail("signup");

    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();

    await page.waitForURL("**/dashboard");
    await expect(
      page.getByRole("heading", { name: /your projects/i }),
    ).toBeVisible();

    // Session persists across a reload.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /your projects/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL(/\/$/);

    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await page.waitForURL("**/dashboard");
  });

  test("rejects wrong credentials with a uniform error", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(uniqueEmail("nouser"));
    await page.getByLabel("Password").fill("definitely-wrong-1");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /incorrect email or password/i }),
    ).toBeVisible();
    expect(page.url()).toContain("/sign-in");
  });

  test("rejects duplicate sign-up", async ({ page }) => {
    const email = uniqueEmail("dupe");
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await page.waitForURL("**/dashboard");
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL(/\/$/);

    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /already exists/i }),
    ).toBeVisible();
  });
});

test.describe("authorization", () => {
  test("unauthenticated /dashboard redirects to sign-in", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL("**/sign-in");
  });

  test("unauthenticated /admin redirects to sign-in", async ({ page }) => {
    await page.goto("/admin");
    await page.waitForURL("**/sign-in");
  });

  // Adversarial test 5: a normal user visiting the admin route gets a 404 —
  // the admin surface is not discoverable.
  test("normal user gets 404 on /admin", async ({ page }) => {
    const email = uniqueEmail("nonadmin");
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await page.waitForURL("**/dashboard");

    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /doesn't exist/i }),
    ).toBeVisible();
  });
});
