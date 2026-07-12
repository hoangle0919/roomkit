// Durable-job worker (JOB_RUNNER=worker). Polls PostgreSQL for due jobs and
// executes them with the same handlers the inline runner uses.
//
//   JOB_RUNNER=worker npx tsx scripts/worker.ts

import "dotenv/config";
import { runNextJob } from "../src/lib/jobs";
import "../src/lib/pipeline/job"; // registers handlers

const POLL_MS = 2000;

async function main() {
  console.log("ROOMKIT worker started");
  for (;;) {
    try {
      const ran = await runNextJob();
      if (!ran) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    } catch (error) {
      // Job-level failures are recorded on the row; this catch only guards
      // the loop itself.
      console.error("worker loop error", error);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
