// Runs in each worker before test files are imported (vitest setupFiles).
// Must set env before any import of @/lib/db, which validates env eagerly.

import "dotenv/config";

const url =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL?.replace(/roomkit_dev/, "roomkit_test");
if (!url || !/roomkit_test/.test(url)) {
  throw new Error("Integration tests refused: no roomkit_test database URL");
}
process.env.DATABASE_URL = url;
process.env.AUTH_PROVIDER = "local";
process.env.AUTH_SECRET ??= "integration-test-secret-0123456789abcdef";
process.env.AI_PROVIDER = "mock";
process.env.IMAGE_PROVIDER = "mock";
process.env.STORAGE_PROVIDER = "local";
process.env.STORAGE_LOCAL_ROOT = "./storage/.integration";
process.env.JOB_RUNNER = "inline";
