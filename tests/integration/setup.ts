// Global setup for integration tests: point at the disposable test
// database, apply migrations, and start each run from clean tables.

import "dotenv/config";
import { execSync } from "node:child_process";

export default function setup() {
  const url =
    process.env.TEST_DATABASE_URL ??
    process.env.DATABASE_URL?.replace(/roomkit_dev/, "roomkit_test");
  if (!url || !/roomkit_test/.test(url)) {
    throw new Error(
      "Integration tests need TEST_DATABASE_URL (or DATABASE_URL for roomkit_dev, " +
        "which is rewritten to roomkit_test). Refusing to run against a non-test database.",
    );
  }
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
