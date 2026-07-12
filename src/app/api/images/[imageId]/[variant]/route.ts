// Signed image delivery. Access requires a valid, unexpired HMAC signature
// minted server-side after an ownership/admin check — no session is needed
// here, and no permanent public URL ever exists. Guessing image IDs is
// useless without a signature (adversarial test 2).

import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { storageProvider } from "@/lib/storage";
import {
  verifySignedImageRequest,
  type ImageVariant,
} from "@/lib/storage/signed-url";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ imageId: string; variant: string }> },
) {
  const { imageId, variant } = await params;
  if (variant !== "original" && variant !== "thumbnail") {
    return new NextResponse("Not found", { status: 404 });
  }

  const exp = Number(request.nextUrl.searchParams.get("exp"));
  const sig = request.nextUrl.searchParams.get("sig") ?? "";
  if (!verifySignedImageRequest(imageId, variant as ImageVariant, exp, sig)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const image = await prisma.projectImage.findFirst({
    where: { id: imageId, deletedAt: null, status: "READY" },
    select: { objectKey: true, thumbnailKey: true },
  });
  if (!image) {
    return new NextResponse("Not found", { status: 404 });
  }

  const key = variant === "original" ? image.objectKey : image.thumbnailKey;
  if (!key) {
    return new NextResponse("Not found", { status: 404 });
  }

  const object = await storageProvider().get(key);
  if (!object) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(object.data), {
    headers: {
      "Content-Type": object.contentType,
      // Private: intermediaries must not cache; short client cache is fine
      // relative to the signature TTL.
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
