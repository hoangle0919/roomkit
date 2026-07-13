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

async function approvedPlanPage(
  page: Page,
  browser: Parameters<Parameters<typeof test>[2]>[0]["browser"],
  tag: string,
): Promise<string> {
  await signUp(page, uniqueEmail(`${tag}-user`));
  const projectId = await submitCompleteProject(page, `${tag} project`);
  const adminContext = await browser.newContext();
  const adminPage = await makeAdmin(adminContext, uniqueEmail(`${tag}-admin`));
  await adminPage.goto(`/admin/projects/${projectId}`);
  await adminPage.getByRole("button", { name: /start processing/i }).click();
  await expect(adminPage.getByText("NEEDS REVIEW")).toBeVisible({
    timeout: 30_000,
  });
  await adminPage.getByRole("button", { name: /^approve$/i }).click();
  await expect(adminPage.getByText("APPROVED", { exact: true })).toBeVisible();
  await adminContext.close();
  await page.goto(`/projects/${projectId}/plan`);
  await expect(page.getByText(/shopping list/i)).toBeVisible();
  return projectId;
}

test.describe("sharing", () => {
  test("share link lifecycle: create → anonymous view → revoke → 404 (adversarial 11)", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    await approvedPlanPage(page, browser, "share");

    // Create the link; the raw URL is shown once.
    await page.getByRole("button", { name: /create share link/i }).click();
    const code = page.locator("code");
    await expect(code).toBeVisible();
    const shareUrl = (await code.textContent())!.trim();
    expect(shareUrl).toContain("/share/");

    // Anonymous viewer sees the allowlisted plan — and only that.
    const anonContext = await browser.newContext();
    const anon = await anonContext.newPage();
    await anon.goto(shareUrl);
    await expect(anon.getByText(/shared plan/i)).toBeVisible();
    await expect(anon.getByText(/shopping list/i)).toBeVisible();
    await expect(
      anon.getByText(/AI concept visualization — not an exact guarantee/i),
    ).toBeVisible();
    // The concept image loads through a signed URL.
    const vizSrc = await anon.locator("img").first().getAttribute("src");
    expect(vizSrc).toContain("/api/plans/");
    expect(vizSrc).toContain("sig=");
    // No original room photo anywhere on the page.
    const sources = await anon
      .locator("img")
      .evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src")));
    for (const src of sources) {
      expect(src).not.toContain("/api/images/");
    }

    // Revoke → the same link 404s (adversarial 11).
    await page.getByRole("button", { name: /revoke link/i }).click();
    await expect(
      page.getByRole("button", { name: /create share link/i }),
    ).toBeVisible();
    const after = await anon.goto(shareUrl);
    expect(after?.status()).toBe(404);
    await anonContext.close();
  });

  test("merchant links route through click tracking", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    await approvedPlanPage(page, browser, "outbound");
    const link = page.getByRole("link", { name: /view at/i }).first();
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^\/api\/out\//);
    const response = await page.request.get(href!, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toMatch(/^https:\/\//);
  });

  test("feedback is collected once", async ({ page, browser }) => {
    test.setTimeout(180_000);
    await approvedPlanPage(page, browser, "feedback");
    await page.getByRole("radiogroup").getByText("4", { exact: true }).click();
    await page
      .getByPlaceholder(/anything we should know/i)
      .fill("Solid plan, would like more lighting options.");
    await page.getByRole("button", { name: /send feedback/i }).click();
    await expect(page.getByText(/thanks — your feedback/i)).toBeVisible();
  });
});

test.describe("deletion", () => {
  test("project deletion removes access to project and images", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const projectId = await approvedPlanPage(page, browser, "delete");

    // Capture a signed image URL that currently works.
    await page.goto(`/projects/${projectId}`);
    const thumb = await page
      .locator("img[src*='/api/images/']")
      .first()
      .getAttribute("src");
    expect(thumb).toBeTruthy();
    const ok = await page.request.get(thumb!);
    expect(ok.status()).toBe(200);

    await page.getByRole("button", { name: /^delete project$/i }).click();
    await page
      .getByRole("button", { name: /delete project permanently/i })
      .click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText(/delete project/i)).not.toBeVisible();

    // Project gone, image gone — even with the previously valid signature.
    const gone = await page.goto(`/projects/${projectId}`);
    expect(gone?.status()).toBe(404);
    const imageGone = await page.request.get(thumb!);
    expect(imageGone.status()).toBe(404);
  });

  test("account deletion wipes everything and signs out", async ({ page }) => {
    const email = uniqueEmail("acct-delete");
    await signUp(page, email);
    await submitCompleteProject(page, "Doomed project");

    await page.goto("/dashboard");
    await page.getByRole("button", { name: /delete my account/i }).click();
    await page
      .getByRole("button", { name: /delete account permanently/i })
      .click();
    await page.waitForURL(/\/$/);

    // Credentials no longer work.
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /incorrect email or password/i }),
    ).toBeVisible();
  });
});
