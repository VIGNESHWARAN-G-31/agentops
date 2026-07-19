import { executeRepository } from "../../../../lib/execution-engine";
import type { RunBundleV3 } from "../../../../lib/runtime-contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = await request.json() as { baseline?: RunBundleV3; patch?: string };
    if (!body.baseline || !body.patch) throw new Error("Use a completed baseline Run Bundle and reviewed candidate patch");
    const bundle = await executeRepository({ url: body.baseline.repository.url, ref: body.baseline.repository.commitSha, subdirectory: body.baseline.repository.subdirectory, message: body.baseline.request, scenarioId: body.baseline.scenarioId, patch: body.patch, baseline: body.baseline, publicBaseUrl: new URL(request.url).origin }, () => undefined);
    return Response.json({ before: body.baseline.evaluation, after: bundle.evaluation, bundle });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Candidate rerun failed" }, { status: 400 });
  }
}
