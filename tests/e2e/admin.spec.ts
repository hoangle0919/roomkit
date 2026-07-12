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

test.describe("admin review queue", () => {
  test("full review cycle: queue → detail → needs-info → resubmit → processing", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    // User submits a project.
    const userEmail = uniqueEmail("reviewee");
    await signUp(page, userEmail);
    const projectName = `Review target ${Date.now()}`;
    const projectId = await submitCompleteProject(page, projectName);

    // Admin reviews it.
    const adminContext = await browser.newContext();
    const adminPage = await makeAdmin(adminContext, uniqueEmail("admin"));

    await adminPage.goto("/admin/projects");
    await expect(adminPage.getByText(projectName)).toBeVisible();
    await adminPage.getByText(projectName).click();
    await adminPage.waitForURL(`**/admin/projects/${projectId}`);

    // Intake details and signed photo access.
    await expect(adminPage.getByText("300 × 400 × 250 cm")).toBeVisible();
    await expect(adminPage.getByText(/no drilling/i).first()).toBeVisible();
    const thumb = adminPage.locator("img").first();
    await expect(thumb).toBeVisible();
    const src = await thumb.getAttribute("src");
    expect(src).toContain("sig=");

    // Internal note.
    await adminPage
      .getByPlaceholder(/internal note/i)
      .fill("Photos look usable; low light but workable.");
    await adminPage.getByRole("button", { name: /add note/i }).click();
    await expect(
      adminPage.getByText(/photos look usable/i),
    ).toBeVisible();

    // Request more info.
    await adminPage
      .getByRole("button", { name: /request more info/i })
      .click();
    await adminPage
      .getByLabel(/what do you need from the user/i)
      .fill("Please confirm the ceiling height — the photo suggests a slope.");
    await adminPage.getByRole("button", { name: /send request/i }).click();
    await expect(adminPage.getByText("NEEDS INFO")).toBeVisible();

    // User sees the request and resubmits.
    await page.goto(`/projects/${projectId}`);
    await expect(page.getByText(/from your reviewer/i)).toBeVisible();
    await expect(page.getByText(/confirm the ceiling height/i)).toBeVisible();
    await page.getByRole("link", { name: /update & resubmit/i }).click();
    await page.waitForURL("**/edit/review");
    await page.getByRole("button", { name: /resubmit for review/i }).click();
    await page.waitForURL(`**/projects/${projectId}`);
    await expect(page.getByText("SUBMITTED", { exact: true })).toBeVisible();
    await expect(page.getByText("v2")).toBeVisible();
    await expect(page.getByText(/from your reviewer/i)).not.toBeVisible();

    // Admin starts processing v2 — the inline mock pipeline completes
    // synchronously, so the project lands in the review queue.
    await adminPage.goto(`/admin/projects/${projectId}`);
    await expect(adminPage.getByText("v2", { exact: true })).toBeVisible();
    await adminPage
      .getByRole("button", { name: /start processing/i })
      .click();
    await expect(adminPage.getByText("NEEDS REVIEW")).toBeVisible({
      timeout: 30_000,
    });

    await adminContext.close();
  });

  test("admin queue and detail are invisible to normal users", async ({
    page,
  }) => {
    await signUp(page, uniqueEmail("nosy"));
    const queueResponse = await page.goto("/admin/projects");
    expect(queueResponse?.status()).toBe(404);
  });
});

test.describe("generation pipeline (mock providers)", () => {
  test("start processing runs the pipeline and shows plans for review", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    const userEmail = uniqueEmail("gen-user");
    await signUp(page, userEmail);
    const projectName = `Generation run ${Date.now()}`;
    const projectId = await submitCompleteProject(page, projectName);

    const adminContext = await browser.newContext();
    const adminPage = await makeAdmin(adminContext, uniqueEmail("gen-admin"));
    await adminPage.goto(`/admin/projects/${projectId}`);
    await adminPage.getByRole("button", { name: /start processing/i }).click();

    // Inline mock pipeline completes synchronously; page revalidates.
    await expect(adminPage.getByText("NEEDS REVIEW")).toBeVisible({
      timeout: 30_000,
    });
    await adminPage.reload();

    // All nine stages recorded as succeeded.
    for (const stage of [
      "input normalization",
      "room analysis",
      "design strategy",
      "product filtering",
      "product selection",
      "plan generation",
      "constraint validation",
      "visualization prompt",
      "human review",
    ]) {
      await expect(adminPage.getByText(stage, { exact: true })).toBeVisible();
    }

    // Concept visualization renders through a signed URL with the honest label.
    await expect(
      adminPage.getByText(/AI concept visualization — not an exact guarantee/i),
    ).toBeVisible();
    const viz = adminPage.locator('img[src*="/api/plans/"]');
    await expect(viz).toBeVisible();

    // Tiered plans with items and totals.
    await expect(adminPage.getByText(/standard plan/i)).toBeVisible();
    await expect(adminPage.getByText(/lower budget plan/i)).toBeVisible();
    await adminPage.getByText(/standard plan/i).click();
    await expect(
      adminPage.locator("details", { hasText: /standard plan/i }).getByText(/\$\d+\.\d{2} · essential/i).first(),
    ).toBeVisible();

    // Approve → user sees APPROVED.
    await adminPage.getByRole("button", { name: /^approve$/i }).click();
    await expect(adminPage.getByText("APPROVED", { exact: true })).toBeVisible();

    await page.goto(`/projects/${projectId}`);
    await expect(page.getByText("APPROVED", { exact: true })).toBeVisible();
    await adminContext.close();
  });
});
