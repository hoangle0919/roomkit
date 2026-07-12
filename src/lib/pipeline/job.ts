// Job-system binding for the generation pipeline. Importing this module
// registers the handler; enqueueGeneration is the only public entry point.

import { registerJobHandler, enqueueJob } from "@/lib/jobs";
import { runGenerationPipeline } from "./run";

export const GENERATE_PLAN_JOB = "generate_plan";

registerJobHandler(GENERATE_PLAN_JOB, async (job) => {
  const payload = job.payload as { projectId?: string };
  if (!payload.projectId) throw new Error("generate_plan needs a projectId");
  const { planIds } = await runGenerationPipeline(payload.projectId);
  return { planIds };
});

export async function enqueueGeneration(
  projectId: string,
  version: number,
): Promise<{ duplicate: boolean }> {
  const { duplicate } = await enqueueJob({
    type: GENERATE_PLAN_JOB,
    idempotencyKey: `${GENERATE_PLAN_JOB}:${projectId}:v${version}`,
    projectId,
    payload: { projectId, version },
    retryTerminal: true,
  });
  return { duplicate };
}
