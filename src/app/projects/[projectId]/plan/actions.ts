"use server";

// Plan-editor server actions. Authorization is checked on every call:
// owners may edit once the project is APPROVED or DELIVERED; admins may
// edit during review as well. Every swap re-runs the deterministic engine.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { setAlreadyOwned, swapProductInPlan } from "@/lib/plans/edit";

export interface PlanEditState {
  error: string | null;
}

async function authorizePlanEdit(
  planId: string,
): Promise<{ projectId: string } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not signed in." };

  const plan = await prisma.roomPlan.findUnique({
    where: { id: planId },
    select: {
      projectId: true,
      project: { select: { ownerId: true, status: true, deletedAt: true } },
    },
  });
  if (!plan || plan.project.deletedAt) return { error: "Plan not found." };

  const isOwner = plan.project.ownerId === user.id;
  const isAdmin = user.role === "ADMIN";
  const status = plan.project.status;

  const ownerMayEdit =
    isOwner && (status === "APPROVED" || status === "DELIVERED");
  const adminMayEdit =
    isAdmin && (status === "NEEDS_REVIEW" || status === "APPROVED" || status === "DELIVERED");

  if (!ownerMayEdit && !adminMayEdit) {
    return { error: "This plan can't be edited right now." };
  }
  return { projectId: plan.projectId };
}

export async function swapAction(
  planId: string,
  outProductId: string,
  _prev: PlanEditState,
  formData: FormData,
): Promise<PlanEditState> {
  const authz = await authorizePlanEdit(planId);
  if ("error" in authz) return { error: authz.error };

  const inProductId = String(formData.get("inProductId") ?? "");
  if (!inProductId) return { error: "Choose a replacement first." };

  const result = await swapProductInPlan({ planId, outProductId, inProductId });
  if (!result.ok) return { error: result.error };

  await prisma.auditLog.create({
    data: {
      projectId: authz.projectId,
      action: "plan.swapped",
      detail: { planId, outProductId, inProductId, newPlanId: result.planId },
    },
  });
  revalidatePath(`/projects/${authz.projectId}/plan`);
  redirect(`/projects/${authz.projectId}/plan`);
}

export async function toggleOwnedAction(
  planId: string,
  productId: string,
  alreadyOwned: boolean,
): Promise<PlanEditState> {
  const authz = await authorizePlanEdit(planId);
  if ("error" in authz) return { error: authz.error };

  const result = await setAlreadyOwned({ planId, productId, alreadyOwned });
  if (!result.ok) return { error: result.error };

  revalidatePath(`/projects/${authz.projectId}/plan`);
  return { error: null };
}
