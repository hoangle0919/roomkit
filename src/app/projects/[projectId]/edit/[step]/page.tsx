import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { saveStepAction } from "@/app/projects/actions";
import { AppShell } from "@/components/app-shell";
import { WizardForm } from "@/components/wizard/wizard-form";
import { requireUser } from "@/lib/auth/session";
import { getOwnedProject } from "@/lib/projects/queries";
import { projectCompleteness } from "@/lib/schemas/project";
import { isWizardStep, type WizardStep } from "@/lib/schemas/wizard";
import { prisma } from "@/lib/db";
import { mintSignedImagePath } from "@/lib/storage/signed-url";
import { PhotosStep } from "./photos-step";
import { ReviewStep } from "./review-step";

export const metadata: Metadata = { title: "Edit project" };

export default async function WizardStepPage({
  params,
}: {
  params: Promise<{ projectId: string; step: string }>;
}) {
  const { projectId, step } = await params;
  if (!isWizardStep(step)) notFound();

  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  // Not found covers both nonexistent and not-owned (adversarial test 1).
  if (!project) notFound();
  if (project.status !== "DRAFT" && project.status !== "NEEDS_INFO") {
    // Submitted projects are read-only; their home is the status page.
    redirect(`/projects/${project.id}`);
  }

  const wizardStep = step as WizardStep;

  if (wizardStep === "photos") {
    const images = await prisma.projectImage.findMany({
      where: { projectId: project.id, deletedAt: null, status: "READY" },
      orderBy: { createdAt: "asc" },
      select: { id: true, originalFilename: true },
    });
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-2xl">
          <PhotosStep
            project={project}
            images={images.map((img) => ({
              imageId: img.id,
              name: img.originalFilename ?? "Room photo",
              thumbnailUrl: mintSignedImagePath(img.id, "thumbnail"),
            }))}
          />
        </div>
      </AppShell>
    );
  }

  if (wizardStep === "review") {
    const completeness = projectCompleteness({
      name: project.name,
      roomType: project.roomType,
      budgetCents: project.budgetCents,
      roomWidthCm: project.roomWidthCm,
      roomLengthCm: project.roomLengthCm,
      roomHeightCm: project.roomHeightCm,
      styles: project.styles,
      priorities: project.priorities,
    });
    const photoCount = await prisma.projectImage.count({
      where: { projectId: project.id, deletedAt: null, status: "READY" },
    });
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-2xl">
          <ReviewStep
            project={project}
            completeness={completeness}
            photoCount={photoCount}
          />
        </div>
      </AppShell>
    );
  }

  const boundAction = saveStepAction.bind(null, project.id, wizardStep, true);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-2xl">
        <WizardForm
          projectId={project.id}
          step={wizardStep}
          action={boundAction}
          project={project}
        />
      </div>
    </AppShell>
  );
}
