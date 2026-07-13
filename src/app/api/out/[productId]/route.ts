// Merchant click-through: records the outbound click (product id only —
// no user identifiers) and redirects to the merchant URL.

import { NextResponse, type NextRequest } from "next/server";
import { trackEvent } from "@/lib/analytics";
import { prisma } from "@/lib/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ productId: string }> },
) {
  const { productId } = await params;
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { productUrl: true },
  });
  if (!product) {
    return new NextResponse("Not found", { status: 404 });
  }
  trackEvent("merchant.click", { productId });
  return NextResponse.redirect(product.productUrl, 302);
}
