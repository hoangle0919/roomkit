import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "beta-tester-pass-1";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function signUp(page: Page, tag: string): Promise<string> {
  const email = uniqueEmail(tag);
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
  return email;
}

async function completeWizard(page: Page, name: string): Promise<string> {
  await page.getByRole("link", { name: /new project/i }).first().click();
  await page.waitForURL("**/projects/new");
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
  await page.getByLabel(/colors you love/i).fill("sage, warm white");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/details");

  await page.getByRole("checkbox", { name: /no drilling/i }).check();
  await page.getByRole("checkbox", { name: /better lighting/i }).check();
  await page.getByRole("button", { name: /add furniture/i }).click();
  await page.getByLabel(/kept furniture item 1/i).fill("my desk");
  await page.getByLabel(/type of item 1/i).selectOption("desk");
  await page
    .getByLabel(/anything else/i)
    .fill("Radiator under the window.");
  await page.getByRole("button", { name: /save & continue/i }).click();
  await page.waitForURL("**/edit/photos");
  await page.getByRole("link", { name: /continue to review/i }).click();
  await page.waitForURL("**/edit/review");

  return projectId;
}

test.describe("project wizard", () => {
  test("full wizard run reaches a complete review", async ({ page }) => {
    await signUp(page, "wizard");
    await completeWizard(page, "Dorm refresh");

    await expect(
      page.getByRole("heading", { name: /review your project/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/everything we need is here — add at least one room photo/i),
    ).toBeVisible();
    await expect(page.getByText("$300.00")).toBeVisible();
    await expect(page.getByText(/300 × 400 cm, 250 cm ceiling/i)).toBeVisible();
    await expect(page.getByText(/no drilling/i)).toBeVisible();
    await expect(page.getByText(/my desk/i)).toBeVisible();
    // No photos uploaded in this flow — submission stays gated.
    await expect(
      page.getByRole("button", { name: /submit for review/i }),
    ).toBeDisabled();
  });

  test("draft saves and resumes at the first incomplete step", async ({
    page,
  }) => {
    await signUp(page, "resume");
    await page.getByRole("link", { name: /new project/i }).first().click();
    await page.getByLabel(/project name/i).fill("Half-finished room");
    await page.getByRole("radio", { name: /bedroom/i }).first().check();
    await page.getByRole("button", { name: /create project/i }).click();
    await page.waitForURL("**/edit/budget");
    await page.getByLabel(/total budget/i).fill("150");
    await page.getByRole("button", { name: /save & continue/i }).click();
    await page.waitForURL("**/edit/dimensions");

    // Walk away, come back.
    await page.goto("/dashboard");
    await expect(page.getByText(/half-finished room/i)).toBeVisible();
    await expect(page.getByText(/steps left/i)).toBeVisible();
    await page.getByText(/half-finished room/i).click();
    await page.waitForURL("**/edit/dimensions");
    // Budget survived the round trip.
    await page.goto(page.url().replace("dimensions", "budget"));
    await expect(page.getByLabel(/total budget/i)).toHaveValue("150.00");
  });

  test("server rejects invalid values even when the browser is bypassed", async ({
    page,
  }) => {
    await signUp(page, "invalid");
    await page.getByRole("link", { name: /new project/i }).first().click();
    await page.getByLabel(/project name/i).fill("Validation check");
    await page.getByRole("radio", { name: /study corner/i }).check();
    await page.getByRole("button", { name: /create project/i }).click();
    await page.waitForURL("**/edit/budget");

    // noValidate forms: the browser lets bad input through; the server must
    // reject it and render a field error.
    await page.getByLabel(/total budget/i).fill("3");
    await page.getByRole("button", { name: /save & continue/i }).click();
    await expect(page.getByText(/at least \$20/i)).toBeVisible();
    expect(page.url()).toContain("/edit/budget");
  });

  test("users cannot open or edit someone else's project (adversarial 1)", async ({
    page,
    browser,
  }) => {
    await signUp(page, "victim");
    const projectId = await completeWizard(page, "Victim project");

    const attackerContext = await browser.newContext();
    const attackerPage = await attackerContext.newPage();
    await signUp(attackerPage, "attacker");

    const response = await attackerPage.goto(
      `/projects/${projectId}/edit/basics`,
    );
    expect(response?.status()).toBe(404);
    await attackerContext.close();
  });

  test("archive removes the project from the dashboard", async ({ page }) => {
    await signUp(page, "archive");
    await completeWizard(page, "Short-lived project");
    await page.getByRole("button", { name: /archive project/i }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText(/short-lived project/i)).not.toBeVisible();
  });
});
