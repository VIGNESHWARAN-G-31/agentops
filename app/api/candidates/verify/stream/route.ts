import { executeRepository } from "../../../../../lib/execution-engine";
import type { RunBundleV3, StreamEnvelope } from "../../../../../lib/runtime-contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const encoder = new TextEncoder();
const encode = (envelope: StreamEnvelope) => encoder.encode(`event: ${envelope.type}\ndata: ${JSON.stringify(envelope.data)}\n\n`);

export async function POST(request: Request) {
  const body = await request.json() as { baseline?: RunBundleV3; patch?: string };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (envelope: StreamEnvelope) => controller.enqueue(encode(envelope));
      try {
        if (!body.baseline || !body.patch) throw new Error("Baseline evidence and a candidate diff are required");
        await executeRepository({ url: body.baseline.repository.url, ref: body.baseline.repository.commitSha, subdirectory: body.baseline.repository.subdirectory, message: body.baseline.request, scenarioId: body.baseline.scenarioId, patch: body.patch, baseline: body.baseline, publicBaseUrl: new URL(request.url).origin }, emit);
      } catch (error) {
        emit({ type: "run.error", data: { message: error instanceof Error ? error.message : "Candidate verification failed" } });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "cache-control": "no-cache, no-transform", connection: "keep-alive", "content-type": "text/event-stream" } });
}
