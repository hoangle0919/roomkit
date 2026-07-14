// Room-image upload endpoint. One file per request so the client can show
// real per-file progress and retry independently. Auth + ownership are
// checked here on every call — never trusted from the client.

import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  MAX_FILE_BYTES,
  MAX_IMAGES_PER_PROJECT,
  validateAndProcessImage,
} from "@/lib/images/processing";
import { log } from "@/lib/log";
import { getOwnedProject } from "@/lib/projects/queries";
import { storageProvider } from "@/lib/storage";
import { mintSignedImagePath } from "@/lib/storage/signed-url";
import { isTrustedOrigin } from "@/lib/security/csrf";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json({ error: "Rejected." }, { status: 403 });
  }
  const { projectId } = await params;
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const limited = !rateLimit(`upload:${user.id}`, RATE_LIMITS.imageUpload).allowed;
  if (limited) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a minute and try again." },
      { status: 429 },
    );
  }
  const project = await getOwnedProject(projectId, user.id);
  if (!project) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (project.status !== "DRAFT" && project.status !== "NEEDS_INFO") {
    return NextResponse.json(
      { error: "Photos can only be changed before submission." },
      { status: 409 },
    );
  }

  const existing = await prisma.projectImage.count({
    where: { projectId, deletedAt: null, status: "READY" },
  });
  if (existing >= MAX_IMAGES_PER_PROJECT) {
    return NextResponse.json(
      { error: `At most ${MAX_IMAGES_PER_PROJECT} photos per project.` },
      { status: 422 },
    );
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get("file");
    if (value instanceof File) file = value;
  } catch {
    // fall through to the null check
  }
  if (!file) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: `Images must be under ${MAX_FILE_BYTES / (1024 * 1024)} MB.` },
      { status: 413 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await validateAndProcessImage(buffer, file.type);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: 422 });
  }

  const imageId = randomUUID();
  const baseKey = `projects/${projectId}/images/${imageId}`;
  const objectKey = `${baseKey}/original.${result.image.original.extension}`;
  const thumbnailKey = `${baseKey}/thumb.webp`;

  const storage = storageProvider();
  await storage.put(objectKey, result.image.original.data, result.image.original.mime);
  await storage.put(thumbnailKey, result.image.thumbnail.data, "image/webp");

  const row = await prisma.projectImage.create({
    data: {
      id: imageId,
      projectId,
      status: "READY",
      objectKey,
      thumbnailKey,
      originalFilename: file.name.slice(0, 200) || null,
      mimeType: result.image.original.mime,
      sizeBytes: result.image.original.data.length,
      pixelWidth: result.image.original.width,
      pixelHeight: result.image.original.height,
      checksumSha256: createHash("sha256")
        .update(result.image.original.data)
        .digest("hex"),
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      projectId,
      action: "image.uploaded",
      detail: { imageId, sizeBytes: row.sizeBytes },
    },
  });
  log.info("image.uploaded", { projectId, imageId });

  return NextResponse.json({
    imageId,
    thumbnailUrl: mintSignedImagePath(imageId, "thumbnail"),
  });
}
