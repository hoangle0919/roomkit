import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "beta-tester-pass-1";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function signUpAdmin(page: Page): Promise<void> {
  const email = uniqueEmail("catalog-admin");
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  execSync(`npx tsx scripts/make-admin.ts ${email}`, { stdio: "pipe" });
}

test.describe("product catalog admin", () => {
  test("lists the seeded catalog with data health", async ({ page }) => {
    await signUpAdmin(page);
    await page.goto("/admin/products");
    await expect(page.getByText(/40 products|4[1-9] products/)).toBeVisible();
    // Known availability fixtures surface as issues.
    await expect(
      page.getByRole("link", { name: /bouclé accent chair/i }),
    ).toBeVisible();
    // Category filter narrows the table.
    await page.getByRole("link", { name: /^lighting$/i }).click();
    await expect(
      page.getByRole("link", { name: /warm brass desk lamp/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /washable area rug/i }),
    ).not.toBeVisible();
  });

  test("creates, edits, and deactivates a product", async ({ page }) => {
    await signUpAdmin(page);
    const name = `Test Lamp ${Date.now()}`;

    await page.goto("/admin/products/new");
    await page.getByLabel(/^name$/i).fill(name);
    await page.getByLabel(/price/i).fill("29.99");
    await page.getByLabel(/merchant/i).fill("Testing Merchant");
    await page
      .getByLabel(/product url/i)
      .fill("https://www.testing-merchant.example/test-lamp");
    await page.getByLabel(/outlets required/i).fill("1");
    await page.getByRole("checkbox", { name: /warm minimal/i }).check();
    await page.getByRole("checkbox", { name: /better lighting/i }).check();
    await page.getByRole("button", { name: /create product/i }).click();
    await page.waitForURL("**/admin/products");
    await expect(page.getByRole("link", { name })).toBeVisible();

    // Edit: change the price.
    await page.getByRole("link", { name }).click();
    await page.waitForURL("**/edit");
    await page.getByLabel(/price/i).fill("34.50");
    await page.getByRole("button", { name: /save changes/i }).click();
    await page.waitForURL("**/admin/products");
    const row = page.locator("tr", { hasText: name });
    await expect(row.getByText("$34.50")).toBeVisible();

    // Deactivate.
    await row.getByRole("button", { name: /deactivate/i }).click();
    await expect(row.getByRole("button", { name: /^activate$/i })).toBeVisible();
  });

  test("rejects invalid product data server-side", async ({ page }) => {
    await signUpAdmin(page);
    await page.goto("/admin/products/new");
    await page.getByLabel(/^name$/i).fill("Broken Product");
    await page.getByLabel(/price/i).fill("19.99");
    await page.getByLabel(/merchant/i).fill("Bad Merchant");
    // http (not https) must be rejected by the server schema.
    await page
      .getByLabel(/product url/i)
      .fill("http://insecure-merchant.example/thing");
    await page.getByRole("button", { name: /create product/i }).click();
    await expect(page.getByText(/invalid url/i)).toBeVisible();
    expect(page.url()).toContain("/admin/products/new");
  });

  test("flags dimension-less footprint products for repair", async ({
    page,
  }) => {
    await signUpAdmin(page);
    const name = `Dimensionless Rug ${Date.now()}`;
    await page.goto("/admin/products/new");
    await page.getByLabel(/^name$/i).fill(name);
    await page.getByLabel(/category/i).selectOption("RUG");
    await page.getByLabel(/installation/i).selectOption("LAY_FLAT");
    await page.getByLabel(/price/i).fill("49.99");
    await page.getByLabel(/shipping estimate/i).fill("4");
    await page.getByLabel(/merchant/i).fill("Rug Merchant");
    await page
      .getByLabel(/product url/i)
      .fill("https://www.rug-merchant.example/mystery-rug");
    await page.getByRole("checkbox", { name: /japandi/i }).check();
    await page.getByRole("checkbox", { name: /visual warmth/i }).check();
    await page.getByRole("button", { name: /create product/i }).click();
    await page.waitForURL("**/admin/products");

    // The needs-repair filter finds it, with the missing-dimensions issue.
    await page.goto("/admin/products?issues=1");
    const row = page.locator("tr", { hasText: name });
    await expect(row.getByText(/1 issue/)).toBeVisible();

    // Repair it via the edit form; the flag clears.
    await page.getByRole("link", { name }).click();
    await page.waitForURL("**/edit");
    await expect(page.getByText(/eligibility rejects this record/i)).toBeVisible();
    await page.getByLabel(/width/i).fill("160");
    await page.getByLabel(/depth/i).fill("90");
    await page.getByRole("button", { name: /save changes/i }).click();
    await page.waitForURL("**/admin/products");
    await page.goto("/admin/products?issues=1");
    await expect(page.locator("tr", { hasText: name })).not.toBeVisible();
  });

  test("catalog admin is invisible to normal users", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(uniqueEmail("catalog-nosy"));
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await page.waitForURL("**/dashboard");
    const response = await page.goto("/admin/products");
    expect(response?.status()).toBe(404);
  });
});
