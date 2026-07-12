import Link from "next/link";
import type { Project } from "@/generated/prisma/client";
import { PhotoUploader } from "@/components/wizard/photo-uploader";
import { MAX_IMAGES_PER_PROJECT } from "@/lib/images/processing";
import {
  WIZARD_STEP_TITLES,
  WIZARD_STEPS,
} from "@/lib/schemas/wizard";

export function PhotosStep({
  project,
  images,
}: {
  project: Project;
  images: { imageId: string; name: string; thumbnailUrl: string }[];
}) {
  const index = WIZARD_STEPS.indexOf("photos");

  return (
    <div>
      <nav aria-label="Wizard progress" className="mb-8">
        <ol className="flex flex-wrap items-center gap-2 text-xs">
          {WIZARD_STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              {i > 0 ? <span className="text-border">—</span> : null}
              <Link
                href={`/projects/${project.id}/edit/${s}`}
                aria-current={s === "photos" ? "step" : undefined}
                className={`rounded-full px-3 py-1 transition-colors ${
                  s === "photos"
                    ? "bg-foreground text-background"
                    : i < index
                      ? "text-foreground hover:bg-surface-strong"
                      : "text-muted hover:text-foreground"
                }`}
              >
                {WIZARD_STEP_TITLES[s]}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Room photos
      </h1>
      <p className="mt-2 text-sm text-muted">
        One to five photos of your room as it is today. They stay private —
        only you (and the ROOMKIT reviewer preparing your plan) can see them,
        always through expiring links, never public URLs.
      </p>

      <div className="mt-8">
        <PhotoUploader
          projectId={project.id}
          initialImages={images}
          max={MAX_IMAGES_PER_PROJECT}
        />
      </div>

      <div className="mt-8 flex items-center justify-between gap-4 border-t border-border pt-6">
        <Link
          href={`/projects/${project.id}/edit/details`}
          className="rounded-full border border-border px-5 py-2.5 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
        >
          Back
        </Link>
        <Link
          href={`/projects/${project.id}/edit/review`}
          className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
        >
          Continue to review
        </Link>
      </div>
    </div>
  );
}
