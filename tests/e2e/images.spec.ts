import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "beta-tester-pass-1";

function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function signUp(page: Page, tag: string): Promise<void> {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(uniqueEmail(tag));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard");
}

async function createProjectToPhotos(page: Page, name: string): Promise<string> {
  await page.goto("/projects/new");
  await page.getByLabel(/project name/i).fill(name);
  await page.getByRole("radio", { name: /dorm room/i }).check();
  await page.getByRole("button", { name: /create project/i }).click();
  await page.waitForURL("**/edit/budget");
  const projectId = page.url().match(/projects\/([^/]+)\/edit/)?.[1] ?? "";
  await page.goto(`/projects/${projectId}/edit/photos`);
  return projectId;
}

async function roomPhoto(width = 900, height = 700): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 214, g: 200, b: 182 },
    },
  })
    .jpeg()
    .toBuffer();
}

test.describe("room-image upload", () => {
  test("upload, persist, review count, and delete", async ({ page }) => {
    await signUp(page, "upload");
    const projectId = await createProjectToPhotos(page, "Photo project");

    await page.getByLabel(/choose room photos/i).setInputFiles([
      { name: "room-1.jpg", mimeType: "image/jpeg", buffer: await roomPhoto() },
      {
        name: "room-2.jpg",
        mimeType: "image/jpeg",
        buffer: await roomPhoto(1200, 800),
      },
    ]);

    // Both thumbnails render through signed URLs.
    await expect(page.getByText("room-1.jpg")).toBeVisible();
    await expect(page.getByText("room-2.jpg")).toBeVisible();
    await expect(page.locator("img")).toHaveCount(2, { timeout: 15_000 });

    // Reload: images persist from the database.
    await page.reload();
    await expect(page.locator("img")).toHaveCount(2);

    // Review reflects the count.
    await page.goto(`/projects/${projectId}/edit/review`);
    await expect(page.getByText(/2 photos uploaded/i)).toBeVisible();

    // Delete one.
    await page.goto(`/projects/${projectId}/edit/photos`);
    await page.getByRole("button", { name: /remove room-1\.jpg/i }).click();
    await expect(page.locator("img")).toHaveCount(1);
    await page.reload();
    await expect(page.locator("img")).toHaveCount(1);
  });

  test("rejects a renamed non-image with a visible error (adversarial 3)", async ({
    page,
  }) => {
    await signUp(page, "fakefile");
    await createProjectToPhotos(page, "Fake file project");

    await page.getByLabel(/choose room photos/i).setInputFiles([
      {
        name: "totally-a-photo.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from("#!/bin/sh\necho not an image\n".repeat(50)),
      },
    ]);

    await expect(
      page.getByText(/only jpeg, png, and webp photos are supported/i),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /retry/i }),
    ).toBeVisible();
  });

  test("server rejects oversized and out-of-range uploads (adversarial 4)", async ({
    page,
  }) => {
    await signUp(page, "oversize");
    const projectId = await createProjectToPhotos(page, "Oversize project");

    // Bypass the client-side pre-check entirely: raw API call, >10 MB.
    const hugeResponse = await page.request.post(
      `/api/projects/${projectId}/images`,
      {
        multipart: {
          file: {
            name: "huge.jpg",
            mimeType: "image/jpeg",
            buffer: Buffer.concat([
              Buffer.from([0xff, 0xd8, 0xff]),
              Buffer.alloc(11 * 1024 * 1024),
            ]),
          },
        },
      },
    );
    expect(hugeResponse.status()).toBe(413);

    // Extreme pixel dimensions but small file size.
    const skinny = await sharp({
      create: { width: 8500, height: 300, channels: 3, background: "#fff" },
    })
      .jpeg()
      .toBuffer();
    const skinnyResponse = await page.request.post(
      `/api/projects/${projectId}/images`,
      {
        multipart: {
          file: { name: "skinny.jpg", mimeType: "image/jpeg", buffer: skinny },
        },
      },
    );
    expect(skinnyResponse.status()).toBe(422);
  });

  test("image access is ownership-gated and signature-gated (adversarial 2)", async ({
    page,
    browser,
  }) => {
    await signUp(page, "victim-img");
    await createProjectToPhotos(page, "Victim photos");
    await page.getByLabel(/choose room photos/i).setInputFiles([
      { name: "private.jpg", mimeType: "image/jpeg", buffer: await roomPhoto() },
    ]);
    const thumb = page.locator("img").first();
    await expect(thumb).toBeVisible();
    const signedUrl = await thumb.getAttribute("src");
    expect(signedUrl).toContain("sig=");
    const imageId = signedUrl!.match(/\/api\/images\/([^/]+)\//)?.[1] ?? "";

    // A valid signed URL works — even without a session cookie.
    const anonContext = await browser.newContext();
    const anonPage = await anonContext.newPage();
    const okResponse = await anonPage.request.get(signedUrl!);
    expect(okResponse.status()).toBe(200);

    // Without a signature: forbidden.
    const bare = await anonPage.request.get(`/api/images/${imageId}/thumbnail`);
    expect(bare.status()).toBe(403);

    // With a tampered signature: forbidden.
    const tampered = await anonPage.request.get(
      signedUrl!.replace(/sig=.{6}/, "sig=XXXXXX"),
    );
    expect(tampered.status()).toBe(403);
    await anonContext.close();

    // Another signed-in user cannot delete or re-sign the victim's image.
    const attackerContext = await browser.newContext();
    const attackerPage = await attackerContext.newPage();
    await signUp(attackerPage, "attacker-img");
    const deleteAttempt = await attackerPage.request.delete(
      `/api/images/${imageId}`,
    );
    expect(deleteAttempt.status()).toBe(404);
    await attackerContext.close();

    // After the owner deletes it, even a valid signed URL stops working.
    await page.getByRole("button", { name: /remove private\.jpg/i }).click();
    await expect(page.locator("img")).toHaveCount(0);
    const afterDelete = await page.request.get(signedUrl!);
    expect(afterDelete.status()).toBe(404);
  });

  test("enforces the five-photo limit server-side", async ({ page }) => {
    await signUp(page, "limit");
    const projectId = await createProjectToPhotos(page, "Limit project");
    const photo = await roomPhoto(600, 500);

    for (let i = 0; i < 5; i++) {
      const response = await page.request.post(
        `/api/projects/${projectId}/images`,
        {
          multipart: {
            file: { name: `p${i}.jpg`, mimeType: "image/jpeg", buffer: photo },
          },
        },
      );
      expect(response.status()).toBe(200);
    }
    const sixth = await page.request.post(
      `/api/projects/${projectId}/images`,
      {
        multipart: {
          file: { name: "p6.jpg", mimeType: "image/jpeg", buffer: photo },
        },
      },
    );
    expect(sixth.status()).toBe(422);

    await page.reload();
    await expect(page.getByText(/maximum of 5 photos reached/i)).toBeVisible();
  });
});
