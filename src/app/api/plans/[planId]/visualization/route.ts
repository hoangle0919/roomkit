// Signed delivery of plan concept visualizations. Same access model as
// room images: HMAC-signed, short-lived, minted server-side only after an
// ownership or admin check. Never a permanent public URL.

import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { storageProvider } from "@/lib/storage";
import { verifySignedVisualizationRequest } from "@/lib/storage/signed-plan-url";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ planId: string }> },
) {
  const { planId } = await params;
  const exp = Number(request.nextUrl.searchParams.get("exp"));
  const sig = request.nextUrl.searchParams.get("sig") ?? "";
  if (!verifySignedVisualizationRequest(planId, exp, sig)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const plan = await prisma.roomPlan.findFirst({
    where: { id: planId, visualizationStatus: "SUCCEEDED" },
    select: { visualizationKey: true },
  });
  if (!plan?.visualizationKey) {
    return new NextResponse("Not found", { status: 404 });
  }

  const object = await storageProvider().get(plan.visualizationKey);
  if (!object) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(object.data), {
    headers: {
      "Content-Type": object.contentType,
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
