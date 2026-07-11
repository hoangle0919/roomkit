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
