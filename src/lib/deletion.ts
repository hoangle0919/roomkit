// Deletion with storage guarantees. Rows cascade in PostgreSQL; storage
// objects are removed explicitly BEFORE the rows so a crash can never leave
// orphaned private images behind unnoticed (adversarial test 12 — the
// verification checks the bytes are actually gone).

import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import { storageProvider } from "@/lib/storage";

async function deleteProjectStorage(projectId: string): Promise<number> {
  const storage = storageProvider();
  let removed = 0;

  const images = await prisma.projectImage.findMany({
    where: { projectId },
    select: { objectKey: true, thumbnailKey: true },
  });
  for (const image of images) {
    await storage.delete(image.objectKey);
    removed += 1;
    if (image.thumbnailKey) {
      await storage.delete(image.thumbnailKey);
      removed += 1;
    }
  }

  const plans = await prisma.roomPlan.findMany({
    where: { projectId, visualizationKey: { not: null } },
    select: { visualizationKey: true },
  });
  const seen = new Set<string>();
  for (const plan of plans) {
    if (plan.visualizationKey && !seen.has(plan.visualizationKey)) {
      seen.add(plan.visualizationKey);
      await storage.delete(plan.visualizationKey);
      removed += 1;
    }
  }
  return removed;
}

export async function deleteProjectDeep(projectId: string): Promise<void> {
  const removed = await deleteProjectStorage(projectId);
  // Hard delete; images, plans, items, runs, share links, notes, and jobs
  // cascade. Audit entries keep the row with projectId cascade — they go
  // too, deliberately: deleting a project is a privacy action.
  await prisma.project.delete({ where: { id: projectId } });
  log.info("project.deleted", { projectId, storageObjectsRemoved: removed });
}

export async function deleteAccountDeep(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { authId: true, email: true },
  });
  if (!user) return;

  const projects = await prisma.project.findMany({
    where: { ownerId: userId },
    select: { id: true },
  });
  for (const project of projects) {
    await deleteProjectDeep(project.id);
  }

  // Local auth provider: remove credential + sessions (cascade).
  await prisma.authCredential.deleteMany({ where: { id: user.authId } });
  // The user row: hard delete; feedback/audit actor references SetNull.
  await prisma.user.delete({ where: { id: userId } });
  log.info("account.deleted", { userId });
}
