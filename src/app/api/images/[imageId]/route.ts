// Image deletion. Ownership is enforced through the project join; the
// storage objects are removed immediately, the row is soft-deleted for the
// audit trail (adversarial test 12 verifies storage is actually empty).

import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import { isTrustedOrigin } from "@/lib/security/csrf";
import { storageProvider } from "@/lib/storage";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ imageId: string }> },
) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json({ error: "Rejected." }, { status: 403 });
  }
  const { imageId } = await params;
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const image = await prisma.projectImage.findFirst({
    where: {
      id: imageId,
      deletedAt: null,
      project: { ownerId: user.id, deletedAt: null },
    },
    include: { project: { select: { id: true, status: true } } },
  });
  if (!image) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (
    image.project.status !== "DRAFT" &&
    image.project.status !== "NEEDS_INFO"
  ) {
    return NextResponse.json(
      { error: "Photos can only be changed before submission." },
      { status: 409 },
    );
  }

  const storage = storageProvider();
  await storage.delete(image.objectKey);
  if (image.thumbnailKey) await storage.delete(image.thumbnailKey);

  await prisma.projectImage.update({
    where: { id: image.id },
    data: { status: "DELETED", deletedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      projectId: image.project.id,
      action: "image.deleted",
      detail: { imageId },
    },
  });
  log.info("image.deleted", { imageId });

  return NextResponse.json({ ok: true });
}
