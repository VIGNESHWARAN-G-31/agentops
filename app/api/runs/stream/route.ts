import { executeRepository } from "../../../../lib/execution-engine";
import type { StreamEnvelope } from "../../../../lib/runtime-contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const encoder = new TextEncoder();
function encode(envelope: StreamEnvelope) {
  return encoder.encode(`event: ${envelope.type}\ndata: ${JSON.stringify(envelope.data)}\n\n`);
}

export async function POST(request: Request) {
  const body = await request.json() as { url?: string; ref?: string; subdirectory?: string; message?: string; scenarioId?: string };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (envelope: StreamEnvelope) => controller.enqueue(encode(envelope));
      try {
        await executeRepository({ url: String(body.url || ""), ref: body.ref, subdirectory: body.subdirectory, message: String(body.message || "My delivery is late. Can I get a refund?"), scenarioId: body.scenarioId, publicBaseUrl: new URL(request.url).origin }, emit);
      } catch (error) {
        emit({ type: "run.error", data: { message: error instanceof Error ? error.message : "Repository execution failed" } });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "cache-control": "no-cache, no-transform", connection: "keep-alive", "content-type": "text/event-stream" } });
}
