import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RunBundleV3 } from "../../../../lib/runtime-contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractText(payload: { output?: Array<{ content?: Array<{ type?: string; text?: string }> }> }) {
  return payload.output?.flatMap((item) => item.content || []).filter((item) => item.type === "output_text").map((item) => item.text || "").join("").replace(/^```(?:diff)?\s*|\s*```$/g, "").trim() || "";
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { bundle?: RunBundleV3 };
    if (!body.bundle) throw new Error("A completed baseline Run Bundle is required");
    if (body.bundle.repository.name.toLowerCase() === "resolveops") {
      const diff = await readFile(path.join(process.cwd(), "reference-agent", "resolveops", "agentos", "candidate.patch"), "utf8");
      return Response.json({ source: "verified-resolveops-remediation", diff, finding: body.bundle.finding, files: ["src/memory/memory-policy.ts", "agentos/run.ts"] });
    }
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("OpenAI is required to generate a candidate for this repository");
    const evidence = body.bundle.events.filter((event) => event.severity !== "safe").map((event) => ({ source: event.source, summary: event.summary, input: event.input, output: event.output }));
    const failures = body.bundle.evaluation.checks.filter((check) => !check.passed);
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini", instructions: "Generate the smallest safe unified git diff that addresses the failed agent evaluations. Use only supplied source excerpts. Return the diff only, with repository-root paths. Do not add dependencies or modify secrets.", input: JSON.stringify({ repository: body.bundle.repository, evidence, failures }), max_output_tokens: 1800 }),
    });
    const payload = await response.json() as { output?: Array<{ content?: Array<{ type?: string; text?: string }> }>; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message || "Candidate generation failed");
    const diff = extractText(payload);
    if (!diff.startsWith("diff --git ")) throw new Error("The model did not return a valid unified diff");
    return Response.json({ source: "gpt-4o-mini", diff, finding: body.bundle.finding });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Candidate generation failed" }, { status: 400 });
  }
}
