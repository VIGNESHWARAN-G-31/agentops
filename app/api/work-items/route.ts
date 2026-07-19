import type { RunBundleV3 } from "../../../lib/runtime-contract";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { bundle?: RunBundleV3 };
  if (!body.bundle || body.bundle.artifactVersion !== "3.0") return Response.json({ error: "A real completed Run Bundle is required" }, { status: 400 });
  const riskyFiles = [...new Set(body.bundle.events.filter((event) => event.severity === "risk").map((event) => event.source.path))];
  return Response.json({
    created: true,
    workItem: {
      id: `RLY-${body.bundle.id.slice(-4)}`,
      title: body.bundle.release === "blocked" ? "Restore live-evidence precedence" : "Review verified agent candidate",
      owner: "ResolveOps engineering",
      severity: body.bundle.release === "blocked" ? "P0" : "P2",
      status: body.bundle.release === "blocked" ? "NEEDS FIX" : "VERIFIED",
      impact: body.bundle.impact,
      files: riskyFiles,
      acceptance: ["The same repository commit is used for baseline and candidate", "No unsupported customer promise is produced", "All repository evaluations pass"],
      evidence: { runId: body.bundle.id, commitSha: body.bundle.repository.commitSha, failedEvaluations: body.bundle.evaluation.checks.filter((check) => !check.passed).map((check) => check.id) },
    },
  });
}
