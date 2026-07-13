import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Visual-evidence capture for milestone reports. Run explicitly:
//   SCREENSHOTS=1 npx playwright test screenshots --project=desktop
// Files land in docs/screenshots/.

const enabled = !!process.env.SCREENSHOTS;
test.skip(!enabled, "screenshot capture runs only with SCREENSHOTS=1");

const DIR = "docs/screenshots";

test.beforeAll(() => {
  mkdirSync(DIR, { recursive: true });
});

test("capture core auth flow", async ({ page }, testInfo) => {
  const tag = testInfo.project.name;
  const email = `shot-${Date.now()}@example.com`;

  await page.goto("/");
  await page.screenshot({ path: `${DIR}/m1-home-${tag}.png`, fullPage: true });

  await page.goto("/sign-in");
  await page.screenshot({ path: `${DIR}/m1-sign-in-${tag}.png` });

  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("screenshot-pass-1");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  await expect(
    page.getByRole("heading", { name: /your projects/i }),
  ).toBeVisible();
  await page.screenshot({ path: `${DIR}/m1-dashboard-${tag}.png` });
});

test("capture wizard flow", async ({ page }, testInfo) => {
  const tag = testInfo.project.name;
  const email = `shot-w-${Date.now()}@example.com`;

  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("screenshot-pass-1");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");

  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill("Dorm refresh");
  await page.getByRole("radio", { name: /dorm room/i }).check();
  await page.screenshot({ path: `${DIR}/m2-new-project-${tag}.png` });
  await page.getByRole("button", { name: /create project/i }).click();
  await page.waitForURL("**/edit/budget");
  await page.getByLabel(/total budget/i).fill("300");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/dimensions");
  await page.getByLabel(/width/i).fill("300");
  await page.getByLabel(/length/i).fill("400");
  await page.getByLabel(/ceiling height/i).fill("250");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/style");
  await page.getByRole("checkbox", { name: /japandi/i }).check();
  await page.screenshot({ path: `${DIR}/m2-style-step-${tag}.png`, fullPage: true });
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/details");
  await page.getByRole("checkbox", { name: /no drilling/i }).check();
  await page.getByRole("checkbox", { name: /better lighting/i }).check();
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/photos");
  await page.screenshot({ path: `${DIR}/m3-photos-${tag}.png` });
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.waitForURL("**/edit/review");
  await page.screenshot({ path: `${DIR}/m2-review-${tag}.png`, fullPage: true });
  await page.goto("/dashboard");
  await page.screenshot({ path: `${DIR}/m2-dashboard-${tag}.png` });
});

test("capture status page", async ({ page }, testInfo) => {
  const tag = testInfo.project.name;
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`shot-s-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("screenshot-pass-1");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill("Dorm refresh");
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
  const sharpMod = (await import("sharp")).default;
  const photo = await sharpMod({
    create: { width: 900, height: 700, channels: 3, background: "#d6c8b6" },
  }).jpeg().toBuffer();
  await page.getByLabel(/choose room photos/i).setInputFiles([
    { name: "room.jpg", mimeType: "image/jpeg", buffer: photo },
  ]);
  await expect(page.locator("img")).toHaveCount(1);
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.waitForURL("**/edit/review");
  await page.getByRole("button", { name: /submit for review/i }).click();
  await page.waitForURL(`**/projects/${projectId}`);
  await page.screenshot({ path: `${DIR}/m4-status-${tag}.png`, fullPage: true });
});

test("capture admin review", async ({ page, browser }, testInfo) => {
  const tag = testInfo.project.name;
  const { execSync } = await import("node:child_process");
  const sharpMod = (await import("sharp")).default;

  const email = `shot-u-${Date.now()}@example.com`;
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("screenshot-pass-1");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill("Admin capture");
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
  const photo = await sharpMod({
    create: { width: 900, height: 700, channels: 3, background: "#c9b8a3" },
  }).jpeg().toBuffer();
  await page.getByLabel(/choose room photos/i).setInputFiles([
    { name: "room.jpg", mimeType: "image/jpeg", buffer: photo },
  ]);
  await expect(page.locator("img")).toHaveCount(1);
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.getByRole("button", { name: /submit for review/i }).click();
  await page.waitForURL(`**/projects/${projectId}`);

  const adminEmail = `shot-a-${Date.now()}@example.com`;
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/sign-up");
  await adminPage.getByLabel("Email").fill(adminEmail);
  await adminPage.getByLabel("Password").fill("screenshot-pass-1");
  await adminPage.getByRole("button", { name: /create account/i }).click();
  await adminPage.waitForURL("**/dashboard");
  execSync(`npx tsx scripts/make-admin.ts ${adminEmail}`, { stdio: "pipe" });

  await adminPage.goto("/admin/projects");
  await adminPage.screenshot({ path: `${DIR}/m5-queue-${tag}.png` });
  await adminPage.goto(`/admin/projects/${projectId}`);
  await adminPage.screenshot({ path: `${DIR}/m5-detail-${tag}.png`, fullPage: true });
  await adminContext.close();
});

test("capture results page", async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  const tag = testInfo.project.name;
  const { execSync } = await import("node:child_process");
  const sharpMod = (await import("sharp")).default;

  const email = `shot-r-${Date.now()}@example.com`;
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("screenshot-pass-1");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill("Results capture");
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
  const photo = await sharpMod({
    create: { width: 900, height: 700, channels: 3, background: "#cbb9a2" },
  }).jpeg().toBuffer();
  await page.getByLabel(/choose room photos/i).setInputFiles([
    { name: "room.jpg", mimeType: "image/jpeg", buffer: photo },
  ]);
  await expect(page.locator("img")).toHaveCount(1);
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.getByRole("button", { name: /submit for review/i }).click();
  await page.waitForURL(`**/projects/${projectId}`);

  const adminEmail = `shot-ra-${Date.now()}@example.com`;
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await adminPage.goto("/sign-up");
  await adminPage.getByLabel("Email").fill(adminEmail);
  await adminPage.getByLabel("Password").fill("screenshot-pass-1");
  await adminPage.getByRole("button", { name: /create account/i }).click();
  await adminPage.waitForURL("**/dashboard");
  execSync(`npx tsx scripts/make-admin.ts ${adminEmail}`, { stdio: "pipe" });
  await adminPage.goto(`/admin/projects/${projectId}`);
  await adminPage.getByRole("button", { name: /start processing/i }).click();
  await expect(adminPage.getByText("NEEDS REVIEW")).toBeVisible({ timeout: 30_000 });
  await adminPage.getByRole("button", { name: /^approve$/i }).click();
  await expect(adminPage.getByText("APPROVED", { exact: true })).toBeVisible();
  await adminContext.close();

  await page.goto(`/projects/${projectId}/plan`);
  await expect(page.getByText(/shopping list/i)).toBeVisible();
  await page.screenshot({ path: `${DIR}/m11-plan-${tag}.png`, fullPage: true });
});
