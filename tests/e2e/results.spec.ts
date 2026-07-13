import { execSync } from "node:child_process";
import sharp from "sharp";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const PASSWORD = "beta-tester-pass-1";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function signUp(page: Page, email: string): Promise<void> {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
}

async function submitCompleteProject(page: Page, name: string): Promise<string> {
  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill(name);
  await page.getByRole("radio", { name: /dorm room/i }).check();
  await page.getByRole("button", { name: /create project/i }).click();
  await page.waitForURL("**/edit/budget");
  const projectId = page.url().match(/projects\/([^/]+)\/edit/)?.[1] ?? "";
  await page.getByLabel(/total budget/i).fill("300");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/dimensions");
  await page.getByLabel(/width/i).fill("300");
  await page.getByLabel(/length/i).fill("400");
  await page.getByLabel(/ceiling height/i).fill("250");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/style");
  await page.getByRole("checkbox", { name: /japandi/i }).check();
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/details");
  await page.getByRole("checkbox", { name: /no drilling/i }).check();
  await page.getByRole("checkbox", { name: /better lighting/i }).check();
  await page.getByRole("checkbox", { name: /visual warmth/i }).check();
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/photos");
  const photo = await sharp({
    create: { width: 900, height: 700, channels: 3, background: "#d6c8b6" },
  })
    .jpeg()
    .toBuffer();
  await page.getByLabel(/choose room photos/i).setInputFiles([
    { name: "room.jpg", mimeType: "image/jpeg", buffer: photo },
  ]);
  await expect(page.locator("img")).toHaveCount(1);
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.waitForURL("**/edit/review");
  await page.getByRole("button", { name: /submit for review/i }).click();
  await page.waitForURL(`**/projects/${projectId}`);
  return projectId;
}

async function makeAdmin(context: BrowserContext, email: string): Promise<Page> {
  const page = await context.newPage();
  await signUp(page, email);
  execSync(`npx tsx scripts/make-admin.ts ${email}`, { stdio: "pipe" });
  return page;
}

async function generateAndApprove(
  adminPage: Page,
  projectId: string,
): Promise<void> {
  await adminPage.goto(`/admin/projects/${projectId}`);
  await adminPage.getByRole("button", { name: /start processing/i }).click();
  await expect(adminPage.getByText("NEEDS REVIEW")).toBeVisible({
    timeout: 30_000,
  });
  await adminPage.getByRole("button", { name: /^approve$/i }).click();
  await expect(adminPage.getByText("APPROVED", { exact: true })).toBeVisible();
}

test.describe("results and bundle editor", () => {
  test("owner views the approved plan, swaps, marks owned, switches tiers", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);

    await signUp(page, uniqueEmail("results-user"));
    const projectId = await submitCompleteProject(page, "Results run");

    const adminContext = await browser.newContext();
    const adminPage = await makeAdmin(
      adminContext,
      uniqueEmail("results-admin"),
    );
    await generateAndApprove(adminPage, projectId);
    await adminContext.close();

    // Owner sees the plan from the status page.
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("link", { name: /view your room plan/i }).click();
    await page.waitForURL(`**/projects/${projectId}/plan`);

    // Core content renders.
    await expect(page.getByText(/shopping list/i)).toBeVisible();
    await expect(
      page.getByText(/AI concept visualization — not an exact guarantee/i),
    ).toBeVisible();
    await expect(page.getByText(/setup guide/i)).toBeVisible();
    const totalText = await page
      .locator("section[aria-label='Shopping list'] p")
      .first()
      .textContent();
    expect(totalText).toMatch(/\$\d+\.\d{2}/);

    // Swap the first item that offers options; the total must change
    // consistently and a new version must appear in history.
    const swapToggle = page
      .getByRole("button", { name: /swap for something else/i })
      .first();
    await expect(swapToggle).toBeVisible();
    await swapToggle.click();
    const select = page.locator("select[name='inProductId']").first();
    const optionValue = await select
      .locator("option")
      .first()
      .getAttribute("value");
    await select.selectOption(optionValue!);
    await page.getByRole("button", { name: /^swap$/i }).first().click();
    await page.waitForURL(`**/projects/${projectId}/plan`);
    await expect(page.getByText(/swapped in by you/i)).toBeVisible();
    await expect(page.getByText(/version history/i)).toBeVisible();
    await expect(page.getByText(/superseded/i)).toBeVisible();

    // Mark the first item as already owned — its price leaves the total.
    const totalBefore = await page
      .locator("section[aria-label='Shopping list']")
      .getByText(/of \$300\.00 budget/)
      .textContent();
    await page
      .getByRole("button", { name: /i already own this/i })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: /already owned/i }).first(),
    ).toBeVisible();
    const totalAfter = await page
      .locator("section[aria-label='Shopping list']")
      .getByText(/of \$300\.00 budget/)
      .textContent();
    expect(totalAfter).not.toBe(totalBefore);

    // Tier switching.
    await page.getByRole("link", { name: /lower budget/i }).click();
    await expect(page).toHaveURL(/tier=LOWER_BUDGET/);
    await expect(page.getByText(/shopping list/i)).toBeVisible();
  });

  test("plan is private: another user gets 404, owner pre-approval is redirected", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await signUp(page, uniqueEmail("plan-owner"));
    const projectId = await submitCompleteProject(page, "Privacy run");

    // Owner before approval: redirected to the status page.
    await page.goto(`/projects/${projectId}/plan`);
    await page.waitForURL(`**/projects/${projectId}`);

    // Stranger: 404.
    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    await signUp(other, uniqueEmail("plan-stranger"));
    const response = await other.goto(`/projects/${projectId}/plan`);
    expect(response?.status()).toBe(404);
    await otherContext.close();
  });
});
