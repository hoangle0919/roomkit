// Idempotent database seed: validates every seed product against the Zod
// boundary schema, then upserts by slug. Run via `npm run db:seed`
// (or automatically after `prisma migrate dev` / `prisma migrate reset`).

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { SEED_PRODUCTS } from "../src/lib/catalog/seed-products";
import { productInputSchema } from "../src/lib/schemas/product";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to seed");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });

  let created = 0;
  let updated = 0;
  for (const raw of SEED_PRODUCTS) {
    const product = productInputSchema.parse(raw);
    const existing = await prisma.product.findUnique({
      where: { slug: product.slug },
      select: { id: true },
    });
    await prisma.product.upsert({
      where: { slug: product.slug },
      create: product,
      update: product,
    });
    if (existing) updated += 1;
    else created += 1;
  }

  console.log(
    `Seeded products: ${created} created, ${updated} updated, ${SEED_PRODUCTS.length} total`,
  );
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
