import { expect, test } from "@playwright/test";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

const PASSWORD = "beta-tester-pass-1";

test.describe("security headers", () => {
  test("every page response carries CSP + hardening headers", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toMatch(/nonce-[A-Za-z0-9+/=]+/);
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["strict-transport-security"]).toContain("max-age=");
  });

  test("no CSP violations while signing up and using the dashboard", async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on("console", (msg) => {
      if (msg.text().toLowerCase().includes("content security policy")) {
        violations.push(msg.text());
      }
    });

    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(uniqueEmail("csp"));
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await page.waitForURL("**/dashboard");

    expect(violations).toEqual([]);
  });
});

test.describe("rate limiting", () => {
  test("share-link views are throttled with 429 + Retry-After", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // A nonexistent token still runs the proxy rate-limit check before the
    // page 404s, so this doesn't need a real published plan.
    const token = `rl-probe-${Date.now()}`;
    let retryAfterSeconds = 0;
    for (let i = 0; i < 70; i++) {
      const response = await page.request.get(`/share/${token}`);
      if (response.status() === 429) {
        retryAfterSeconds = Number(response.headers()["retry-after"]);
        break;
      }
      expect(response.status()).toBe(404);
    }
    expect(retryAfterSeconds).toBeGreaterThan(0);

    // The limiter is keyed by IP, not by token, so this test's burst would
    // otherwise starve any /share/ request from a different spec file that
    // happens to run within the same window. Wait it out before finishing.
    await page.waitForTimeout((retryAfterSeconds + 1) * 1000);
  });

  test("repeated wrong-password sign-ins against one account are throttled", async ({
    page,
  }) => {
    const email = uniqueEmail("lockout");
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /create account/i }).click();
    await page.waitForURL("**/dashboard");
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL(/\/$/);

    let sawLockout = false;
    for (let i = 0; i < 12; i++) {
      await page.goto("/sign-in");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill("definitely-wrong-password");
      await page.getByRole("button", { name: /^sign in$/i }).click();
      const lockedAlert = page
        .getByRole("alert")
        .filter({ hasText: /too many attempts/i });
      const wrongAlert = page
        .getByRole("alert")
        .filter({ hasText: /incorrect email or password/i });
      await expect(lockedAlert.or(wrongAlert)).toBeVisible();
      if (await lockedAlert.isVisible()) {
        sawLockout = true;
        break;
      }
    }
    expect(sawLockout).toBe(true);

    // The legitimate password is blocked too while the window is active —
    // that's the point of throttling by target account.
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /too many attempts/i }),
    ).toBeVisible();
  });
});
